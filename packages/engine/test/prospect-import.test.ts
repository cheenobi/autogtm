// spec/engine/index.md, "Story: Qualify companies and introductions"
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { agenda } from "../src/agenda.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { prospectImport } from "../src/prospect-import.ts";
import { prospect } from "../src/records.ts";
import { roster } from "../src/roster.ts";
import { planLaunch } from "../src/strategy.ts";

const example = (name: string) => readFileSync(new URL("../../../examples/launch/" + name, import.meta.url), "utf8");
const product: unknown = JSON.parse(example("product.json"));
const config = S.decodeUnknownSync(S.Struct({
  productId: S.String, professionalAdults: S.Literal(true), defaults: S.Struct({ timeZone: S.String }),
  filters: S.Struct({ roles: S.Array(S.String) }),
}))(JSON.parse(example("prospect-import.json")));
const { productId } = config;
const sample = example("prospects.csv");
const reviewer = "Demo reviewer";

function setup(csv = sample) {
  const dir = mkdtempSync(join(tmpdir(), "autogtm-import-"));
  const csvFile = join(dir, "list.csv");
  const db = join(dir, "workspace.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => { w.close(); rmSync(dir, { recursive: true, force: true }); });
  w.create(product);
  writeFileSync(csvFile, csv);
  const input = { ...config, csvFile, observedOn: new Date(w.now()).toISOString().slice(0, 10) };
  const run = (change: object = {}) => prospectImport(w, productId, { ...input, ...change });
  return { w, db, csvFile, input, run, tables: w.tables(productId) };
}

test("reviews Apollo fields, groups exact repeats and imports only sourced research across buyer and hiring roles", () => {
  const { w, db, input, run, tables } = setup();
  const before = w.store.verify();
  const result = run();
  expect(result).toMatchObject({ canCommit: true, committed: false, aliases: [[2, 5]], rows: [
    { row: 2, status: "new", channels: ["email"] }, { row: 3, status: "new", channels: ["linkedin"] },
    { row: 4, status: "new" }, { row: 5, status: "duplicate" },
  ] });
  expect(JSON.stringify(result)).not.toMatch(/lia@|demo-sam|team|linkedin\.com|Director/u);
  expect(run()).toEqual(result);
  expect(w.store.verify()).toEqual(before);
  const review = { preview: result.preview, reviewer };
  expect(run(review)).toMatchObject({ committed: true, replay: false, added: 3 });
  const contacts = tables.contacts.list();
  expect(contacts).toMatchObject([
    { role: "buyer", company: "Corner Arts, Inc.", title: "Director, Partnerships", sources: ["https://cornerarts.example/team"] },
    { role: "recruiter", profiles: { apollo: "demo-sam", linkedin: "https://www.linkedin.com/in/sam-west-fixture/" } },
    { role: "candidate", profiles: { email: "noor@storymile.example" } },
  ]);
  expect(contacts[1].profiles.email).toBeUndefined();
  expect(contacts.every(row => row.basis === "research" && row.score === 5 && !row.verifiedOn && !row.permission && !row.scope)).toBe(true);
  expect(tables.permissions.list()).toEqual([]);
  expect(tables.actions.list()).toEqual([]);
  const receipts = w.store.collection(productId, "prospect-import", S.Json).list();
  expect(receipts).toMatchObject([{ reviewer, digest: result.digest, observedOn: input.observedOn,
    records: [{ rows: [2, 5] }, { rows: [3] }, { rows: [4] }] }]);
  expect(JSON.stringify(receipts)).not.toMatch(/cornerarts|demo-sam|@|linkedin|list\.csv/u);
  const after = w.store.verify();
  const reopened = new Workspace(db);
  try {
    expect(prospectImport(reopened, productId, { ...input, ...review })).toMatchObject({ replay: true, originalAdded: 3, added: 0 });
    expect(() => run({ ...review, reviewer: "Someone else" })).toThrow("Receipt");
    expect(w.store.verify()).toEqual(after);
    w.run(productId, "forget", { id: contacts[0].id });
    expect(run(review)).toMatchObject({ replay: true, rows: [], added: 0 });
    expect(tables.contacts.list()).toHaveLength(2);
    expect(run().rows[0].status).toBe("restricted");
  } finally { reopened.close(); }
});

test("matches full company, segment and role selections, binds the exact bytes and refuses stale reviews", () => {
  const { w, run, tables, csvFile } = setup();
  const filters = { companies: ["CORNER ARTS, INC."], segments: ["independent venues"], roles: ["buyer"] };
  const subset = run({ filters });
  expect(subset.rows.map(row => row.status)).toEqual(["new", "filtered", "filtered", "duplicate"]);
  expect(run({ filters: { ...filters, companies: ["Corner"] } }).canCommit).toBe(false);
  const approval = { filters, preview: subset.preview, reviewer };
  expect(() => run({ ...approval, filters: { roles: ["buyer"] } })).toThrow("changed");
  writeFileSync(csvFile, "\uFEFF" + sample.replaceAll("\n", "\r\n"));
  expect(() => run(approval)).toThrow("changed");
  writeFileSync(csvFile, sample);
  w.run(productId, "pause", { reason: "Review list" });
  expect(() => run(approval)).toThrow("changed");
  w.run(productId, "resume", { reason: "Reviewed" });
  expect(run(approval).added).toBe(1);
  expect(tables.contacts.list()).toMatchObject([{ role: "buyer" }]);
  const rest = run();
  expect(rest.canCommit).toBe(true);
  w.run(productId, "advance", { milliseconds: 30 * 86_400_000 });
  expect(() => run({ preview: rest.preview, reviewer })).toThrow("changed");
  expect(run().canCommit).toBe(false);
  expect(tables.contacts.list()).toHaveLength(1);
});

const defaults = { role: "buyer", segment: "Venues", timeZone: "America/New_York" };
const sourceUrl = "https://venue.example/people";

test("accepts a professional operator file and holds connected aliases even across a filter", () => {
  const header = "Full Name,Company,Company Domain,Work Email,LinkedIn URL,Role,Title,Lists\r\n";
  const one = 'A Brook,Venue,venue.example,a@venue.example,https://www.linkedin.com/in/aa/,buyer,"Lead ""East""","One\r\nTwo"\r\n';
  const two = "B Rowe,Venue,venue.example,b@venue.example,https://linkedin.com/in/bb,recruiter,Hiring lead,Two\r\n";
  const { run, csvFile, tables } = setup("\uFEFF" + header + one + two);
  const options = { defaults, sourceUrl, filters: { roles: ["buyer"] } };
  expect(run(options).canCommit).toBe(true);
  expect(run({ defaults }).rows[0].reason).toContain("Source URL");
  writeFileSync(csvFile, header + one + two + one.replace("/aa/", "/bb/"));
  const held = run(options);
  expect(held.aliases).toEqual([[2, 3, 4]]);
  expect(held.rows.every(row => row.status === "conflict")).toBe(true);
  expect(() => run({ ...options, preview: held.preview, reviewer })).toThrow("holds");
  expect(tables.contacts.list()).toEqual([]);
  writeFileSync(csvFile, header + one + two);
  expect(run({ ...options, preview: run(options).preview, reviewer }).added).toBe(1);
  expect(tables.contacts.list()).toMatchObject([{ title: 'Lead "East"', sources: [sourceUrl] }]);
});

test("never infers missing contacts, accepts permission columns or partially imports a rejected file", () => {
  const { w, csvFile, run, tables } = setup();
  const before = w.store.verify();
  for (const csv of [
    sample.replace("Person Linkedin Url", "Company Linkedin Url"), sample.replace("lia@cornerarts.example", "lia@gmail.com"),
    sample.replace("lia@cornerarts.example", "lia@elsewhere.example"), sample.replace("Verified", "Unavailable"), sample.replace("Verified", ""),
    sample.replace("False,False", "True,False"), sample.replace("False,False", "False,True"),
    sample.replace("Lia", "=FORMULA()"), sample.replace("Independent venues", "School groups"),
    sample.replace("Independent venues", "High school students"), sample.replace("demo-lia", "demo-lia,extra"),
    sample.replace("https://cornerarts.example/team", "https://cornerarts.example/team?token=private"),
    sample.replace("https://cornerarts.example/team", "https://www.craigslist.org/team"),
    sample.replace("Industry", "Home Phone"), sample.replace("https://cornerarts.example/team", ""),
  ]) {
    writeFileSync(csvFile, csv);
    const result = run();
    expect(result.canCommit).toBe(false);
    expect(result.rows.some(row => row.reason)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/@|FORMULA|token=|demo-lia/u);
    expect(() => run({ preview: result.preview, reviewer })).toThrow("holds");
  }
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.aliases.list()).toEqual([]);
  expect(w.store.verify()).toEqual(before);
});

test("requires the operator's exact bounded file and rejects malformed or ambiguous inputs without echoing contents", () => {
  const { run, csvFile, w } = setup();
  const before = w.store.verify();
  for (const change of [
    { productId: "other" }, { reviewer }, { preview: "missing" }, { professionalAdults: false },
    { csv: sample }, { observedOn: "2026-02-30" }, { filters: { companies: [] } },
    { defaults: { ...defaults, basis: "consent" } }, { csvFile: csvFile + ".json" },
  ]) expect(() => run(change)).toThrow();
  expect(run({ observedOn: "2999-01-01" }).canCommit).toBe(false);
  symlinkSync(csvFile, csvFile + ".link.csv");
  expect(() => run({ csvFile: csvFile + ".link.csv" })).toThrow("non-symlink");
  for (const bad of [
    "", "First Name", '"unfinished', 'Name\n"Example"x', "Name,Name\nA,B", "Work Email,Email\na,b",
    "Permission,Company\nconsent,Venue", "Full Name,First Name\nA,B", "Religion,Company\nprivate,Venue",
    "Name\n" + "A\n".repeat(101), "x".repeat(2_000_001), Buffer.of(0xff),
  ]) {
    writeFileSync(csvFile, bad);
    expect(() => run()).toThrow();
  }
  expect(w.store.verify()).toEqual(before);
});

test("revalidates a late cross-product stop without exposing another product's contact", () => {
  const { run, tables, w } = setup();
  const { preview } = run();
  const other = "other";
  w.create({ brief: { ...tables.products.get(productId).brief, id: other } });
  w.run(other, "contact", {
    ...defaults, id: "existing", name: "Prior contact", company: "Corner", sources: [sourceUrl],
    profiles: { email: "LIA@cornerarts.example" }, minor: false, banned: false, basis: "research",
    fit: { audience: false, market: false, stage: false, size: false },
  });
  expect(run().rows[0].status).toBe("alias");
  w.run(other, "stop", { contactId: "existing", reason: "Opt out" });
  const held = run();
  expect(held.rows[0].status).toBe("restricted");
  expect(JSON.stringify(held)).not.toMatch(/existing|Prior contact|@/u);
  expect(() => run({ preview, reviewer })).toThrow("changed");
  expect(tables.contacts.list()).toEqual([]);
});

test("rolls back the roster, routes and audit if the import receipt cannot be written", () => {
  const { w, run, tables } = setup();
  const before = w.store.verify();
  const { preview } = run();
  w.store.db.exec("CREATE TEMP TRIGGER hold_receipt BEFORE INSERT ON documents " +
    "WHEN NEW.collection = 'prospect-import' BEGIN SELECT raise(ABORT, 'Receipt refused'); END");
  expect(() => run({ preview, reviewer })).toThrow("Receipt refused");
  expect(w.store.verify()).toEqual(before);
  expect(w.store.collection(productId, "roster", S.Json).list()).toEqual([]);
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.aliases.list()).toEqual([]);
});

const previewOf = S.decodeUnknownSync(S.Struct({ preview:S.String }));
const citation = S.decodeUnknownSync(S.Struct({ required:S.Struct({ url:S.String, observedOn:S.String, claim:S.String }) }));
const campaign = { id:"walks", accountId:"pilot", taskId:"prepare-email", deliverable:"message-preview",
  segment:"Independent venues", subject:"A trial audio walk", limit:1 };

function buyer(csv = sample) {
  const { w, tables, run, input } = setup(csv);
  const command = (name:string, value:unknown) => w.run(productId, name, value);
  command("advance", { milliseconds:0 });
  const filters = {roles:["buyer"]};
  run({ filters, preview:run({filters}).preview, reviewer });
  const [person] = tables.contacts.list();
  const fit = { audience:true, market:true, stage:false, size:false };
  const request = { operation:"fit", id:person.id, adultConfirmed:true, fit,
    source:{url:person.sources[0],observedOn:input.observedOn} };
  const review = (value:unknown) => command("contact-review",value);
  const attest = (value:unknown) => {
    const {required} = citation(review(value));
    command("attest", { ...required, reviewer, note:"Reviewed the fictional venue directory and current professional remit." });
  };
  const decide = (value = request) => {
    attest(value);
    return { ...value, reviewer, ...previewOf(review(value)) };
  };
  const consent = () => {
    const value = {id:person.id, adultConfirmed:true, source:person.sources[0], basis:"consent",
      permission:"Fictional request for one walk outline", scope:{channel:"email",campaign:campaign.id}};
    review({ ...value, reviewer, ...previewOf(review(value)) });
  };
  command("account", JSON.parse(example("account.json")));
  const message = { id:"private-message", accountId:campaign.accountId, channel:"email", kind:"message",
    campaign:campaign.id, contactId:person.id, source:person.sources[0], subject:campaign.subject,
    body:"Would you review the trial?\n100 Example Plaza, Brooklyn NY 11201\nReply STOP to opt out." };
  const approve = (id:string) => {
    const {fingerprint} = tables.actions.get(id);
    command("approve",{id,reviewer,fingerprint});
    return () => w.store.transaction(() => reserve(tables,productId,id,w.now(),fingerprint));
  };
  return { w, tables, command, person, request, review, attest, decide, consent, message, approve };
}

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Prepare campaign drafts"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Review an action before release"
test("moves a private CSV buyer through separate fit and permission reviews into a sourced campaign and holds an old approval", () => {
  const { w, tables, command, person, request, review, decide, consent, message, approve } = buyer();
  const item = (reason:string) => agenda(w, productId).items.find(entry => entry.reason === reason);
  expect(item("fit-review")?.next.detail).toMatchObject({command:"contact-review",fields:["operation","id","adultConfirmed","fit","source"]});
  const before = w.store.verify();
  expect(review(request)).toMatchObject({ committed:false, preview:null, supported:false, canCommit:false,
    previous:{score:5}, proposed:{score:45}, permissionChanged:false });
  expect(() => review({...request,reviewer,preview:"invented"})).toThrow("attestation");
  expect(w.store.verify()).toEqual(before);
  const decision = decide();
  expect(() => review({...decision,fit:{...decision.fit,size:true}})).toThrow("Stale fit");
  expect(review(decision)).toMatchObject({committed:true, proposed:{fit:request.fit,score:45}});
  expect(command("contacts",{role:"buyer"})).toMatchObject([{ ...person, updated:w.now(), fit:request.fit, score:45,
    fitReview:{preview:decision.preview} }]);
  expect(tables.permissions.list()).toEqual([]);
  expect(item("permission")).toBeDefined();
  expect(item("fit-review")).toBeUndefined();
  expect(() => command("draft",message)).toThrow("permission");
  const { brief,created } = tables.products.get(productId);
  const fact = {id:"product",url:brief.url,claim:brief.description,observedOn:new Date(created).toISOString().slice(0,10)};
  for (const task of planLaunch(brief)) {
    const {taskId,token,prompt,deliverables} = w.claim(productId,{taskId:task.id,agent:"analyst"});
    expect(prompt).not.toMatch(/cornerarts|Private professional fit|demo-lia/u);
    const work = deliverables.map(name => ({name,sourceIds:[fact.id],
      content:name === campaign.deliverable ? "Hello {{name}}, would you review a walk?" : "Review the walk."}));
    command("report",{taskId,token,report:{status:"ready",deliverables:work,sources:[fact],gaps:[],nextStep:"Review privately."}});
    if (task.id === campaign.taskId) break;
  }
  expect(command("campaign-preview",campaign)).toMatchObject({eligible:[],held:[{reason:"Missing contact authorization"}]});
  consent();
  expect(item("campaign-preview")?.channel).toBe("email");
  const preview = command("campaign-preview",campaign);
  expect(preview).toMatchObject({eligible:[{contactId:person.id,score:45}],held:[]});
  command("campaign-draft",{...campaign,...previewOf(preview)});
  const [action] = tables.actions.list();
  expect(action.packet.fitHash).toBe(decision.preview);
  const attempt = approve(action.packet.id);
  command("draft",message);
  const lowered = decide({...request,fit:{...request.fit,market:false}});
  expect(review(lowered)).toMatchObject({committed:true,heldMessages:2,proposed:{score:30}});
  expect(() => approve(message.id)).toThrow("Contact fit");
  expect(() => attempt()).toThrow("Contact fit");
  expect(() => command("draft",{...message,id:"new"})).toThrow("Contact fit");
  expect(item("route-held")).toBeDefined();
  const fresh = decide();
  expect(fresh.preview).not.toBe(decision.preview);
  review(fresh);
  expect(() => attempt()).toThrow("Contact fit");
  expect(() => approve(message.id)).toThrow("Contact fit");
  expect(tables.actions.get(action.packet.id).state).toEqual({phase:"Approved",attempts:0});
  expect(tables.permissions.list()).toHaveLength(1);
});

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Review an action before release"
test("refuses stale testimony, changes during delivery and expiry at the exact UTC boundary", () => {
  const { w,tables,command,request,review,attest,decide,consent,message,approve } = buyer();
  const original = decide();
  consent();
  expect(() => review(original)).toThrow("Stale fit");
  const pending = decide();
  attest(request);
  expect(() => review(pending)).toThrow("Stale fit");
  review({...request,reviewer,...previewOf(review(request))});
  const expires = Date.parse(request.source.observedOn) + 30 * day;
  command("advance",{milliseconds:expires - w.now() - 1});
  command("draft",message);
  const expired = approve(message.id);
  command("advance",{milliseconds:1});
  expect(() => expired()).toThrow("Contact fit");
  expect(() => review(request)).toThrow("30 UTC");
  const update = {...request,source:{...request.source,observedOn:new Date(w.now()).toISOString().slice(0,10)}};
  review(decide(update));
  expect(() => expired()).toThrow("Contact fit");
  command("draft",{...message,id:"updated"});
  const active = approve("updated");
  const prior = decide(update);
  expect(active().state.phase).toBe("Reserved");
  expect(review(update)).toMatchObject({inFlight:true,canCommit:false,preview:null});
  expect(() => review(prior)).toThrow("outstanding delivery");
  expect(tables.actions.get("updated").state.phase).toBe("Reserved");
});

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Freeze and isolate products"
test("neither forged metadata nor a stale review can bypass the source, brief, adult, alias or suppression checks", () => {
  const {w,tables,command,review,decide,request,person,message} = buyer();
  for (const change of [{adultConfirmed:false},{basis:"consent"},{profiles:{email:"alias@cornerarts.example"}},
    {source:{...request.source,url:"https://elsewhere.example/"}},{source:{...request.source,url:"record:invented"}},
    {source:{...request.source,observedOn:"2999-01-01"}}]) expect(() => review({...request,...change})).toThrow();
  const pending = decide();
  command("lockdown",{reviewer,reason:"Pause reviews"});
  expect(() => review(pending)).toThrow(/paused|lock/i);
  command("unlock",{reviewer,reason:"Resume reviews"});
  const {brief} = tables.products.get(productId);
  const revised = {brief:{...brief,goals:["Review pilot demand"]},reason:"New objective"};
  command("brief-review",{...revised,reviewer,...previewOf(command("brief-review",revised))});
  expect(() => review(pending)).toThrow("Stale fit");
  review(decide());
  const receipt = tables.contacts.get(person.id).fitReview;
  const raw = S.decodeUnknownSync(prospect)(person);
  const forged = {...raw,id:"forged",profiles:{email:"forged@cornerarts.example"},fitReview:receipt};
  expect(() => command("contact",forged)).toThrow();
  expect(roster(w,productId,[forged])).toMatchObject({canCommit:false,rows:[{status:"invalid"}]});
  expect(() => command("draft",{...message,fitHash:receipt?.preview})).toThrow(/fitHash/u);
  const held = decide();
  w.create({brief:{...brief,id:"other"}});
  w.run("other","contact",{...raw,id:"other",profiles:{email:"LIA@cornerarts.example"}});
  w.run("other","stop",{contactId:"other",reason:"Opt out"});
  expect(() => review(held)).toThrow("suppressed");
  expect(tables.contacts.get(person.id).fitReview).toEqual(receipt);
  expect(tables.permissions.list()).toEqual([]);
});

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Research markets"
test("a newer capture holds reviewed fit and a failed source cannot be overridden by an attestation", {timeout:40_000}, async () => {
  const {w,command,review,attest,decide,request,consent,message,approve} = buyer();
  const {url} = request.source;
  const [page] = await w.research(productId,{url,html:"<title>Corner</title><p>The venue supports independent walks in Brooklyn.</p>"});
  expect(page.usable).toBe(true);
  consent();
  review(decide());
  command("draft",message);
  const attempt = approve(message.id);
  await w.research(productId,{url,html:"<title>Access denied</title>"});
  expect(() => attempt()).toThrow("Contact fit");
  attest(request);
  expect(review(request)).toMatchObject({supported:false,canCommit:false,preview:null});
});

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Review an action before release"
// spec/engine/index.md, "Story: Freeze and isolate products"
test("requires positive fit for a CSV buyer even after consent and holds both drafts and approvals on a workspace opt-out", () => {
  const {w,tables,command,review,decide,consent,person,message,approve} = buyer();
  consent();
  const permission = tables.permissions.get(person.id);
  expect(tables.contacts.get(person.id).csvOrigin).toMatchObject({employerDomain:"cornerarts.example"});
  expect(() => command("draft",message)).toThrow("Contact fit");
  expect(tables.actions.list()).toEqual([]);
  review(decide());
  expect(tables.permissions.get(person.id)).toEqual(permission);
  command("draft",message);
  const reserveMessage = approve(message.id);
  command("draft",{...message,id:"second"});
  const {brief} = tables.products.get(productId);
  w.create({brief:{...brief,id:"other"}});
  w.run("other","contact",{...S.decodeUnknownSync(prospect)(person),id:"another",profiles:{email:"LIA@cornerarts.example"}});
  w.run("other","stop",{contactId:"another",reason:"Do not contact"});
  expect(() => command("draft",{...message,id:"third"})).toThrow(/suppressed/i);
  expect(() => approve("second")).toThrow(/suppressed/i);
  expect(() => reserveMessage()).toThrow(/suppressed/i);
  expect(tables.actions.get(message.id).state).toEqual({phase:"Approved",attempts:0});
  expect(tables.actions.get("second").state.phase).toBe("Draft");
});

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Keep professional research separate from permission"
test("rechecks the reviewed employer of a LinkedIn-only contact before both fit and permission decisions", () => {
  const {w,tables,run,input,db} = setup();
  const filters = {roles:["recruiter"]};
  const {preview} = run({filters});
  run({filters,preview,reviewer});
  const [row] = tables.contacts.list();
  expect(row.profiles.email).toBeUndefined();
  expect(row.csvOrigin).toEqual({receipt:preview,employerDomain:"soundmap.example"});
  const fit = {operation:"fit",id:row.id,adultConfirmed:true,fit:{...row.fit,audience:true,market:true},
    source:{url:row.sources[0],observedOn:input.observedOn}};
  const permission = {id:row.id,adultConfirmed:true,source:row.sources[0],permission:"Fictional hiring request",
    scope:{channel:"linkedin"},basis:"consent"};
  for (const value of [fit,permission]) expect(w.run(productId,"contact-review",value)).toMatchObject({committed:false});
  const {brief} = tables.products.get(productId);
  const change = {brief:{...brief,exclusions:[...(brief.exclusions ?? []),"@SOUNDMAP.EXAMPLE"]},reason:"Exclude an employer"};
  w.run(productId,"brief-review",{...change,reviewer,...previewOf(w.run(productId,"brief-review",change))});
  const reopened = new Workspace(db);
  try {
    expect(reopened.tables(productId).contacts.get(row.id).csvOrigin).toEqual(row.csvOrigin);
    expect(() => reopened.run(productId,"contact-review",fit)).toThrow("restricted");
    expect(() => reopened.run(productId,"contact-review",permission)).toThrow("Excluded by brief");
    expect(agenda(reopened,productId).restricted).toBe(1);
    expect(reopened.tables(productId).permissions.list()).toEqual([]);
    expect(run({filters}).rows[1].status).toBe("restricted");
  } finally { reopened.close(); }
});

// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "Story: Review an action before release"
test("rejects a permission preview after a campaign gains an audience, then allows a freshly reviewed simulated reservation", () => {
  const {tables,command,person,review,decide,message,approve} = buyer(sample.replaceAll("Independent venues","venues"));
  const value = {id:person.id,adultConfirmed:true,source:person.sources[0],basis:"consent",permission:"One pilot outline",
    scope:{channel:"email",campaign:campaign.id}};
  const old = previewOf(review(value));
  const {brief} = tables.products.get(productId);
  const audience = {id:"venues",campaign:campaign.id,channels:["email"],audience:"Venue operators",
    hypothesis:"Invite a pilot",successMetric:"activation"};
  const change = {brief:{...brief,audiences:[audience]},reason:"Define the pilot audience"};
  command("brief-review",{...change,reviewer,...previewOf(command("brief-review",change))});
  expect(() => review({...value,...old,reviewer})).toThrow("Stale approval");
  expect(tables.permissions.list()).toEqual([]);
  const fresh = previewOf(review(value));
  expect(fresh.preview).not.toBe(old.preview);
  review({...value,...fresh,reviewer});
  expect(() => command("draft",message)).toThrow("Contact fit");
  review(decide());
  command("draft",message);
  const reserved = approve(message.id)();
  expect(reserved.state.phase).toBe("Reserved");
  expect(reserved.packet.amountCents).toBeUndefined();
  expect(tables.mode.get("clock").simulated).toBe(true);
});

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Review an action before release"
test("restores historical CSV origin from the audited insertion without treating duplicate or manually named records as imports", () => {
  const {w,tables,person,command,message,consent,approve} = buyer();
  const restored = {...person};
  delete restored.csvOrigin;
  w.store.transaction(() => tables.contacts.put(person.id,restored,w.now(),"prior schema"));
  const before = w.store.verify();
  expect(tables.contacts.get(person.id).csvOrigin).toEqual({receipt:person.csvOrigin?.receipt});
  expect(w.store.verify()).toEqual(before);
  consent();
  expect(() => command("draft",message)).toThrow("Contact fit");
  const manual = setup();
  const raw = S.decodeUnknownSync(prospect)(person);
  const forged = {...raw,csvOrigin:person.csvOrigin};
  expect(() => manual.w.run(productId,"contact",forged)).toThrow(/csvOrigin/u);
  expect(roster(manual.w,productId,[forged])).toMatchObject({canCommit:false,rows:[{status:"invalid"}]});
  manual.w.run(productId,"contact",raw);
  const preview = manual.run();
  expect(preview.rows[0].status).toBe("duplicate");
  expect(manual.run({preview:preview.preview,reviewer}).added).toBe(2);
  expect(manual.tables.contacts.get(person.id).csvOrigin).toBeUndefined();
  expect(manual.tables.contacts.list().filter(row => row.csvOrigin)).toHaveLength(2);
  manual.w.run(productId,"account",JSON.parse(example("account.json")));
  const consentInput = {id:person.id,adultConfirmed:true,source:person.sources[0],basis:"consent",
    permission:"Fictional request for one walk outline",scope:{channel:"email",campaign:campaign.id}};
  const reviewed = previewOf(manual.w.run(productId,"contact-review",consentInput));
  manual.w.run(productId,"contact-review",{...consentInput,...reviewed,reviewer});
  manual.w.run(productId,"draft",message);
  const prior = manual.tables.actions.get(message.id);
  w.store.transaction(() => tables.actions.put(message.id,prior,w.now(),"prior schema draft"));
  expect(() => approve(message.id)).toThrow("Contact fit");
  manual.w.run(productId,"approve",{id:message.id,fingerprint:prior.fingerprint,reviewer});
  const previous = manual.tables.actions.get(message.id);
  w.store.transaction(() => tables.actions.put(message.id,previous,w.now(),"prior schema approval"));
  expect(() => w.store.transaction(() => reserve(tables,productId,message.id,w.now(),prior.fingerprint))).toThrow("Contact fit");
  const {brief} = tables.products.get(productId);
  const change = {brief:{...brief,exclusions:["unknown.example"]},reason:"Hold unknown employers"};
  command("brief-review",{...change,reviewer,...previewOf(command("brief-review",change))});
  expect(() => consent()).toThrow("Excluded by brief");
});
