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
import { marketMap } from "../src/market-map.ts";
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

const pilot = { id:"pilot", campaign:campaign.id, channels:["email"], audience:"Venue operators",
  hypothesis:"Invite a pilot", successMetric:"activation" };
const correction = (id:string) => ({ operation:"audience", id, segment:pilot.id, campaign:pilot.campaign, adultConfirmed:true });

function configure(w: Workspace, exclusions: string[] = []) {
  const { brief } = w.tables(productId).products.get(productId);
  const change = { brief:{ ...brief, audiences:[pilot], exclusions:[...(brief.exclusions ?? []), ...exclusions] },
    reason:"Review the selected pilot segment and exclusions" };
  const preview = previewOf(w.run(productId,"brief-review",change));
  w.run(productId,"brief-review",{...change,...preview,reviewer});
}

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Test several audience hypotheses for the same product"
test("checks a scoped roster and the selected CSV rows against exact IDs while leaving other segments filtered", () => {
  const { w, run, tables, csvFile } = setup();
  configure(w);
  const filters = { roles:["buyer"] };
  const refused = run({filters});
  expect(refused.canCommit).toBe(false);
  expect(refused.rows[0].status).toBe("invalid");
  expect(refused.rows[0].reason).toContain("audience ID");
  expect(() => run({filters,preview:refused.preview,reviewer})).toThrow("holds");
  expect(roster(w, productId, [JSON.parse(example("prospect.json"))])).toMatchObject({canCommit:false,rows:[{status:"invalid"}]});
  expect(tables.contacts.list()).toEqual([]);
  writeFileSync(csvFile,sample.replaceAll("Independent venues","Pilot"));
  expect(run({filters}).canCommit).toBe(false);
  writeFileSync(csvFile,sample.replaceAll("Independent venues",pilot.id));
  const result = run({filters});
  expect(result.rows.map(item => item.status)).toEqual(["new","filtered","filtered","duplicate"]);
  expect(run({filters,preview:result.preview,reviewer})).toMatchObject({committed:true,added:1});
  const [row] = tables.contacts.list();
  expect(row).toMatchObject({segment:pilot.id,basis:"research",fit:{audience:false}});
  expect(() => w.run(productId,"contact-review",correction(row.id))).toThrow("unmapped");
  expect(tables.permissions.list()).toEqual([]);
  expect(tables.actions.list()).toEqual([]);
});

// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Review an action before release"
// spec/engine/index.md, "Story: Coordinate parallel agents"
test("repairs only an unused, unmapped CSV contact after a separate exact review and rechecks fit before any message", () => {
  const { w, tables, command, person, review, decide, consent, message, approve } = buyer();
  configure(w);
  const value = correction(person.id);
  const privateQueue = () => agenda(w,productId,{group:"contacts"}).items;
  expect(privateQueue()).toMatchObject([{reason:"audience-review",next:{command:"contacts",detail:{command:"contact-review"}}}]);
  expect(JSON.stringify(privateQueue())).not.toMatch(/cornerarts|Independent venues|demo-lia/u);
  const before = w.store.verify();
  const first = previewOf(review(value));
  expect(() => review({...value,segment:"Pilot"})).toThrow("unmapped");
  expect(() => review({...value,campaign:"another"})).toThrow("unmapped");
  expect(() => review({...value,adultConfirmed:false})).toThrow();
  expect(() => review({...value,...first})).toThrow("reviewer");
  expect(w.store.verify()).toEqual(before);
  configure(w, ["Closed theatres"]);
  expect(() => review({...value,...first,reviewer})).toThrow("Stale");
  const second = previewOf(review(value));
  consent();
  expect(() => review({...value,...second,reviewer})).toThrow("Stale");
  const previous = tables.permissions.get(person.id);
  const exact = { ...value, ...previewOf(review(value)), reviewer };
  expect(review(exact)).toMatchObject({ committed:true, previous:{segment:person.segment},
    proposed:{segment:pilot.id,campaign:campaign.id,fit:{audience:false}}, permissionChanged:false, needsFitReview:true });
  expect(tables.permissions.get(person.id)).toEqual(previous);
  const repaired = tables.contacts.get(person.id);
  expect(repaired).toMatchObject({id:person.id,segment:pilot.id,csvOrigin:person.csvOrigin,profiles:person.profiles,
    sources:person.sources,scope:{campaign:campaign.id},audienceRepair:{preview:exact.preview}});
  expect(() => review(exact)).toThrow("unmapped");
  expect(privateQueue().map(item => item.reason)).toEqual(["fit-review"]);
  expect(() => command("draft", message)).toThrow("Contact fit");
  const proof = decide();
  review(proof);
  command("draft", message);
  const reserved = approve(message.id)();
  expect(reserved.packet.fitHash).toBe(proof.preview);
  expect(reserved.state.phase).toBe("Reserved");
  expect(reserved.packet.amountCents).toBeUndefined();
});

// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Story: Freeze and isolate products"
test("never treats existing manual fit or broad consent as evidence for a repaired audience and keeps prior exclusions", () => {
  const { w, tables } = setup();
  configure(w);
  const command = (name:string, value:unknown) => w.run(productId,name,value);
  const person = S.decodeUnknownSync(prospect)(JSON.parse(example("prospect.json")));
  const forged = { ...person, audienceRepair:{ priorSegmentHash:"fake", preview:"forged", reviewerHash:"operator", at:w.now() } };
  expect(() => command("contact", forged)).toThrow("audienceRepair");
  expect(roster(w,productId,[forged]).canCommit).toBe(false);
  command("contact",person);
  command("account", JSON.parse(example("account.json")));
  const review = (value:unknown) => command("contact-review",value);
  const exact = (value:object) => ({ ...value, ...previewOf(review(value)), reviewer });
  const selection = correction(person.id);
  review(exact(selection));
  expect(tables.contacts.get(person.id)).toMatchObject({basis:person.basis, permission:person.permission, sources:person.sources,
    profiles:person.profiles, fit:{...person.fit,audience:false}});
  const message = { id:"invite", contactId:person.id, kind:"message", channel:"email", accountId:campaign.accountId,
    campaign:pilot.campaign, source:person.sources[0], subject:"A venue pilot", body:"Please review this outline." };
  expect(() => command("draft",message)).toThrow("corrected campaign");
  const permission = {id:person.id,adultConfirmed:true,basis:"consent",source:person.sources[0],permission:"Requested this pilot"};
  expect(() => review(permission)).toThrow("corrected campaign");
  review(exact({...permission,scope:{channel:"email",campaign:pilot.campaign}}));
  expect(() => command("draft",message)).toThrow("Contact fit");
  configure(w, [person.segment.toUpperCase()]);
  expect(agenda(w,productId).restricted).toBe(1);
  expect(() => command("draft", message)).toThrow("Excluded by brief");
  expect(tables.actions.list()).toEqual([]);
});

// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Story: Freeze and isolate products"
// spec/engine/index.md, "Story: Coordinate parallel agents"
test("preserves history and holds incompatible, suppressed and paused corrections", () => {
  const { w, tables } = setup();
  const person = S.decodeUnknownSync(prospect)(JSON.parse(example("prospect.json")));
  const command = (name:string, value:unknown) => w.run(productId,name,value);
  command("account", JSON.parse(example("account.json")));
  command("contact",person);
  command("draft",{id:"legacy",accountId:campaign.accountId,contactId:person.id,kind:"message",channel:"email",campaign:"before",
    source:person.sources[0],subject:"Visit",body:"Would a walk work?"});
  configure(w);
  const review = (value:unknown) => command("contact-review",value);
  expect(() => review(correction(person.id))).toThrow("prior activity");
  expect(agenda(w,productId).items.some(item => item.reason === "audience-held")).toBe(true);
  const add = (id:string, fields = {}) => command("contact",{...person,id,profiles:{email:id+"@market.example"},...fields});
  add("conflict",{scope:{channel:"email",campaign:"unrelated"}});
  expect(() => review(correction("conflict"))).toThrow("conflicting scope");
  add("blocked");
  add("held");
  const commit = (id:string) => ({...correction(id),...previewOf(review(correction(id))),reviewer});
  const blocked = commit("blocked");
  command("stop",{contactId:"blocked",reason:"Withdrawn"});
  expect(() => review(blocked)).toThrow("unrestricted");
  const held = commit("held");
  command("lockdown",{reviewer,reason:"Investigate consent"});
  expect(() => review(held)).toThrow("unrestricted");
  expect(tables.contacts.list().every(row => row.segment === person.segment && !row.audienceRepair)).toBe(true);
  expect(agenda(w,productId).items.some(item => item.reason.startsWith("audience-"))).toBe(false);
});

const employerSample = S.decodeUnknownSync(S.Struct({
  employerReview:S.Struct({
    rehearsalCsv:S.String, rehearsal:S.Struct({url:S.String,html:S.String}),
    example:S.Struct({operation:S.Literal("employer"),id:S.String,adultConfirmed:S.Literal(true),employerDomain:S.String,
      source:S.Struct({url:S.String,observedOn:S.String,claim:S.String})}),
  }),
}))(JSON.parse(readFileSync(new URL("../../../resources/prospect-import.json",import.meta.url),"utf8"))).employerReview;
const linkedCsv = employerSample.rehearsalCsv;
const recruiterOnly = {roles:["recruiter"]};
const verifyNote = "Verified the fictional organization and checked professional affiliation independently.";

function employerCase(csv = linkedCsv) {
  const context = setup(csv);
  const {w,run,tables} = context;
  const execute = (name:string, value:unknown) => w.run(productId,name,value);
  execute("advance",{milliseconds:0});
  const preview = run({filters:recruiterOnly}).preview;
  const approval = {filters:recruiterOnly,preview,reviewer};
  expect(run(approval).added).toBe(1);
  const [row] = tables.contacts.list();
  expect(row.csvOrigin).toEqual({receipt:preview});
  const observedOn = new Date(w.now()).toISOString().slice(0,10);
  const request = {...employerSample.example,id:row.id,source:{...employerSample.example.source,observedOn}};
  const review = (value:unknown) => execute("contact-review",value);
  const attest = () => execute("attest",{...citation(review(request)).required,reviewer,note:verifyNote});
  const approve = () => {
    attest();
    return {...request,...previewOf(review(request)),reviewer};
  };
  const exclude = (term:string) => {
    const {brief} = tables.products.get(productId);
    const change = {brief:{...brief,exclusions:[...(brief.exclusions ?? []),term]},reason:"Respect an additional restriction"};
    execute("brief-review",{...change,...previewOf(execute("brief-review",change)),reviewer});
  };
  return {...context,execute,row,request,review,approve,attest,approval,exclude};
}

// spec/engine/index.md, "Shortlist companies from current first-party observations"
// spec/engine/index.md, "Import a reviewed list of professional contacts"
test("counts only the independently reviewed employer for a directory lead, even after adding other routes",
  {timeout:90_000}, async () => {
    const directory = "https://directory.example/speakers";
    const {w,row,review,approve,tables,execute} = employerCase(linkedCsv.replace("https://soundmap.example/careers",directory));
    expect(row.sources).toEqual([directory]);
    const query = { segment:row.segment, goal:"Book a venue pilot", markets:["Brooklyn"], titles:["Recruiting lead"],
      companies:["soundmap.example","directory.example","agency.example","jobs.soundmap.example"].map(domain => ({ name:row.company, domain })) };
    const map = () => marketMap(w,productId,query);
    const empty = { total:0, inSegment:0, byRole:[] };
    const member = { total:1, inSegment:1, byRole:[{ role:"recruiter", count:1 }] };
    expect(map().companies.map(company => company.crm)).toEqual([empty,empty,empty,empty]);
    await w.research(productId,employerSample.rehearsal);
    const approval = approve();
    expect(map().rollup.existingContacts).toBe(0);
    expect(review(approval)).toMatchObject({committed:true,permissionChanged:false});
    const before = w.store.verify();
    const mapped = map();
    expect(mapped.companies.map(company => company.crm)).toEqual([member,empty,empty,empty]);
    expect(mapped.rollup).toMatchObject({existingContacts:1,segmentContacts:1});
    const alias = {name:row.company,domain:"WWW.SOUNDMAP.EXAMPLE"};
    expect(marketMap(w,productId,{...query,companies:[alias]}).companies[0].crm).toEqual(member);
    expect(() => marketMap(w,productId,{...query,companies:[alias,...query.companies]})).toThrow("one company domain");
    expect(marketMap(w,productId,{...query,companies:[{...alias,name:"Unrelated business"}]}).rollup.existingContacts).toBe(0);
    expect(marketMap(w,productId,{...query,segment:"Other teams"}).rollup).toMatchObject({existingContacts:1,segmentContacts:0});
    expect(w.store.verify()).toEqual(before);
    expect(tables.permissions.list()).toEqual([]);
    const consent = {id:row.id,adultConfirmed:true,source:"https://agency.example/profile",basis:"consent",
      permission:"Asked to use an agency address",profiles:{email:"sam@agency.example"},scope:{channel:"email",campaign:"pilot"}};
    expect(review({...consent,...previewOf(review(consent)),reviewer})).toMatchObject({committed:true});
    expect(tables.contacts.get(row.id)).toMatchObject({profiles:consent.profiles,csvOrigin:{employerDomain:"soundmap.example"}});
    expect(map()).toEqual(mapped);
    expect(JSON.stringify(mapped)).not.toMatch(/sam-west-fixture|Sam West|demo-sam|linkedin\.com|csvOrigin|receipt|employerReview|@agency/iu);
    execute("stop",{contactId:row.id,reason:"Do not contact"});
    expect(map().companies.map(company => company.crm)).toEqual([empty,empty,empty,empty]);
    expect(map().rollup).toMatchObject({existingContacts:0,segmentContacts:0});
    expect(tables.actions.list()).toEqual([]);
  },
);

// spec/engine/index.md, "Shortlist companies from current first-party observations"
// spec/engine/index.md, "Import a reviewed list of professional contacts"
test("counts a domain supplied at import and drops that membership after a brief exclusion", () => {
  const { w,run,tables } = setup(sample.replace("https://soundmap.example/careers","https://directory.example/team"));
  const preview = run({filters:recruiterOnly}).preview;
  expect(run({filters:recruiterOnly,preview,reviewer}).added).toBe(1);
  const [row] = tables.contacts.list();
  expect(row.csvOrigin?.employerDomain).toBe("soundmap.example");
  const map = () => marketMap(w,productId,{segment:row.segment,goal:"Book a venue pilot",markets:["Queens"],titles:["Director"],
    companies:["directory.example","soundmap.example"].map(domain => ({name:row.company,domain}))});
  expect(map().companies.map(company => company.crm.total)).toEqual([0,1]);
  const { brief } = tables.products.get(productId);
  const change = {brief:{ ...brief, exclusions:[...(brief.exclusions ?? []),"@www.soundmap.example"] },reason:"Respect a restriction"};
  w.run(productId,"brief-review",{...change,...previewOf(w.run(productId,"brief-review",change)),reviewer});
  expect(map().rollup).toMatchObject({existingContacts:0,segmentContacts:0});
  expect(map().companies[1]).toMatchObject({decision:"excluded",apolloSearch:null,profiles:[]});
  expect(tables.actions.list()).toEqual([]);
});

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test("verifies a missing LinkedIn employer across reopen without importing a new person, sharing the decision or granting permission",
  {timeout:90_000}, async () => {
    const {w,db,csvFile,tables,run,request,review,approval,exclude,row,approve} = employerCase();
    writeFileSync(csvFile,sample);
    const repeated = run({filters:recruiterOnly});
    expect(repeated.rows[1].status).toBe("conflict");
    expect(repeated.rows[1].reason).toContain("contact-review");
    expect(repeated.canCommit).toBe(false);
    const reminders = () => agenda(w,productId,{group:"contacts"});
    expect(reminders().items.some(item => item.reason === "employer-review")).toBe(false);
    exclude("unrelated.example");
    const held = w.store.verify();
    const queue = reminders();
    expect(queue).toMatchObject({ restricted:1, total:1,
      blockers:[{reason:"employer-review",group:"contacts",count:1}],
      items:[{reason:"employer-review",blocked:true,next:{command:"contacts",input:{},pointer:"/0",
        detail:{command:"contact-review",fields:["operation","id","adultConfirmed","employerDomain","source"]}}}] });
    expect(w.run(productId,"contacts",{})).toMatchObject([{id:row.id,basis:"research"}]);
    expect(JSON.stringify(queue)).not.toMatch(/demo-sam|sam-west-fixture|linkedin\.com|Sam West|Sound Map|soundmap\.example|csv-|https:|@/iu);
    expect(w.store.verify()).toEqual(held);
    const consent = {id:row.id,adultConfirmed:true,source:row.sources[0],basis:"consent",permission:"Asked for a pilot",
      scope:{channel:"linkedin",campaign:"recruiter"}};
    expect(() => review(consent)).toThrow("Excluded by brief");
    expect(() => review(request)).toThrow(/observation/u);
    await w.research(productId,employerSample.rehearsal);
    const before = w.store.verify();
    const first = review(request);
    expect(first).toMatchObject({operation:"employer",canCommit:false,committed:false,preview:null,permissionChanged:false,
      needsFitReview:true,proposed:{score:5,employerDomain:"soundmap.example"}});
    expect(JSON.stringify(first)).not.toMatch(/demo-sam|sam-west-fixture|linkedin\.com|Sam West/u);
    expect(() => review({...request,reviewer,preview:approval.preview})).toThrow("attestation");
    expect(w.store.verify()).toEqual(before);
    const approved = approve();
    const second = new Workspace(db);
    try {
      expect(second.run(productId,"contact-review",approved)).toMatchObject({committed:true,preview:approved.preview});
    } finally { second.close(); }
    const verified = tables.contacts.get(row.id);
    expect(verified).toMatchObject({company:row.company,profiles:row.profiles,sources:row.sources,role:row.role,
      csvOrigin:{receipt:approval.preview,employerDomain:"soundmap.example"},employerReview:{preview:approved.preview},
      basis:"research",fit:row.fit,score:row.score});
    expect(reminders().restricted).toBe(0);
    expect(reminders().items.map(item => item.reason).sort()).toEqual(["fit-review","permission"]);
    expect(review(consent)).toMatchObject({committed:false});
    expect(() => review(approved)).toThrow("Only a missing employer");
    expect(run({filters:recruiterOnly}).rows[1].status).toBe("duplicate");
    writeFileSync(csvFile,linkedCsv);
    expect(run(approval)).toMatchObject({replay:true,added:0});
    expect(tables.contacts.list()).toEqual([verified]);
    expect(tables.permissions.list()).toEqual([]);
    expect(tables.actions.list()).toEqual([]);
    exclude("@www.soundmap.example");
    expect(reminders()).toMatchObject({restricted:1,total:0});
    expect(() => review(consent)).toThrow("Excluded by brief");
    const {prompt} = w.claim(productId,{agent:"market-analyst"});
    expect(prompt).not.toContain(citation(first).required.claim);
    expect(prompt).not.toMatch(/Private employer verification|sam-west-fixture|demo-sam/u);
    expect(tables.contacts.get(row.id).csvOrigin).toEqual(verified.csvOrigin);
  },
);

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
// spec/engine/index.md, "Story: Review an action before release"
test("restores an audited early CSV origin, retains consent and requires new fit and new message approval after employer review",
  {timeout:90_000}, async () => {
    const {w,tables,command,review,decide,consent,person,message,approve} = buyer();
    const restored = {...person};
    delete restored.csvOrigin;
    w.store.transaction(() => tables.contacts.put(person.id,restored,w.now(),"prior schema"));
    expect(tables.contacts.get(person.id).csvOrigin).toEqual({receipt:person.csvOrigin?.receipt});
    consent();
    review(decide());
    command("draft",message);
    const prior = approve(message.id);
    const {scope,permission,fitReview,profiles,sources} = tables.contacts.get(person.id);
    const originalPermission = tables.permissions.get(person.id);
    const observedOn = new Date(w.now()).toISOString().slice(0,10);
    const source = {url:"https://cornerarts.example/company",claim:person.company,observedOn};
    const value = {operation:"employer",id:person.id,adultConfirmed:true,employerDomain:"cornerarts.example",source};
    expect(() => review({...value,employerDomain:"another.example",source:{...source,url:"https://another.example/"}}))
      .toThrow("work address");
    await w.research(productId,{url:source.url,html:"<h1>Corner Arts, Inc.</h1><p>A fictional arts venue.</p>"});
    const {required} = citation(review(value));
    command("attest",{...required,reviewer,note:verifyNote});
    const held = {...value,...previewOf(review(value)),reviewer};
    expect(review(held)).toMatchObject({committed:true,heldMessages:1,needsFitReview:true,permissionChanged:false});
    const updated = tables.contacts.get(person.id);
    expect(updated).toMatchObject({permission,scope,sources,profiles,basis:"consent",score:person.score,fit:person.fit,
      csvOrigin:{receipt:person.csvOrigin?.receipt,employerDomain:"cornerarts.example"}});
    expect(updated.fitReview).toBeUndefined();
    expect(tables.permissions.get(person.id)).toEqual(originalPermission);
    expect(() => prior()).toThrow("Contact fit");
    const fresh = decide();
    expect(fresh.preview).not.toBe(fitReview?.preview);
    review(fresh);
    expect(() => prior()).toThrow("Contact fit");
    command("draft",{...message,id:"rechecked"});
    expect(approve("rechecked")().state.phase).toBe("Reserved");
    expect(tables.actions.get(message.id).state.phase).toBe("Approved");
  },
);


// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Story: Research markets"
test("rejects stale, substituted and unverified employer decisions, including a refreshed identical page at the same clock time",
  {timeout:90_000}, async () => {
    const {w,execute,row,tables,request,review,attest,approve,exclude} = employerCase();
    const {url,observedOn} = request.source;
    await w.research(productId,employerSample.rehearsal);
    const first = approve();
    const before = w.store.verify();
    for (const change of [{adultConfirmed:false},{reviewer:"=not-an-operator"},{basis:"consent"},
      {profiles:{email:"other@example.org"}},{source:{...request.source,claim:"About a different business"}},
      {source:{...request.source,observedOn:"2001-01-01"}},{source:{...request.source,url:url+"?user=private"}},
      {employerDomain:"elsewhere.example"},{employerDomain:"www.soundmap.example"}]) {
      expect(() => review({...first,...change})).toThrow();
    }
    for (const host of ["localhost","forms.gle","foo.github.io","gmail.com","www.linkedin.com","apollo.io","craigslist.org"]) {
      expect(() => review({...first,employerDomain:host,source:{...request.source,url:"https://"+host+"/about"}})).toThrow("direct public");
    }
    expect(() => review({...request,preview:first.preview})).toThrow("reviewer");
    expect(w.store.verify()).toEqual(before);
    attest();
    expect(() => review(first)).toThrow("Stale employer");
    const repeated = {...request,...previewOf(review(request)),reviewer};
    await w.research(productId,employerSample.rehearsal);
    expect(review(request)).toMatchObject({canCommit:false,preview:null});
    expect(() => review(repeated)).toThrow("Stale employer");
    const refreshed = approve();
    exclude("unrelated.example");
    expect(() => review(refreshed)).toThrow("Stale employer");
    const eligible = approve();
    execute("advance",{milliseconds:Date.parse(observedOn) + 30 * day - w.now() - 1});
    expect(review(request)).toMatchObject({canCommit:true,preview:eligible.preview});
    execute("advance",{milliseconds:1});
    expect(() => review(eligible)).toThrow("fresh");
    expect(tables.contacts.get(row.id)).toEqual(row);
    expect(tables.permissions.list()).toEqual([]);
    expect(tables.actions.list()).toEqual([]);
  },
);

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Keep professional research separate from permission"
// spec/engine/index.md, "Story: Freeze and isolate products"
// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test("holds suppressed aliases, erased records, paused reviews, excluded domains and previously excluded segments without disclosing a new route",
  {timeout:90_000}, async () => {
    const {w,row,request,review,execute,tables,approve,exclude} = employerCase();
    const checks = (workspace:Workspace) => agenda(workspace,productId,{group:"contacts"}).items;
    exclude("unrelated.example");
    await w.research(productId,employerSample.rehearsal);
    const pending = approve();
    expect(checks(w)).toMatchObject([{reason:"employer-review",blocked:true}]);
    execute("lockdown",{reviewer,reason:"Recheck employer"});
    expect(checks(w)).toEqual([]);
    expect(() => review(pending)).toThrow("pauses");
    execute("unlock",{reviewer,reason:"Resume employer check"});
    execute("pause",{reason:"Pause this launch"});
    expect(checks(w)).toEqual([]);
    expect(() => review(pending)).toThrow("pauses");
    execute("resume",{reason:"Resume this launch"});
    const {brief} = tables.products.get(productId);
    w.create({brief:{...brief,id:"another"}});
    const other = {...S.decodeUnknownSync(prospect)(row),id:"alias",profiles:{linkedin:"https://linkedin.com/in/SAM-WEST-FIXTURE"}};
    w.run("another","contact",other);
    w.run("another","stop",{contactId:"alias",reason:"Opted out on the other launch"});
    expect(checks(w)).toEqual([]);
    expect(() => review(pending)).toThrow("restrictions");
    expect(tables.contacts.get(row.id)).toEqual(row);
    execute("forget",{id:row.id});
    expect(() => review(request)).toThrow();
    expect(tables.contacts.list()).toEqual([]);
    expect(tables.actions.list()).toEqual([]);
    const excluded = employerCase();
    excluded.exclude("@WWW.SOUNDMAP.EXAMPLE");
    expect(() => excluded.review(excluded.request)).toThrow("exclusions");
    const remapped = employerCase();
    configure(remapped.w);
    const value = correction(remapped.row.id);
    remapped.review({...value,reviewer,...previewOf(remapped.review(value))});
    remapped.exclude(remapped.row.segment);
    remapped.exclude("unrelated.example");
    expect(checks(remapped.w)).toEqual([]);
    expect(() => remapped.review(remapped.request)).toThrow("exclusions");
    expect(remapped.tables.contacts.get(remapped.row.id).csvOrigin).toEqual(remapped.row.csvOrigin);
  },
);

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Story: Research markets"
test("refuses conflicting canonical identity, crawler restrictions and operator-supplied HTML in a live ledger", {timeout:90_000}, async () => {
  const {db,w,input,request,review,tables,row} = employerCase();
  const {url,html} = employerSample.rehearsal;
  for (const metadata of ['<link rel="canonical" href="https://different.example/about">','<meta name="robots" content="noindex">']) {
    await w.research(productId,{url,html:metadata+html});
    expect(() => review(request)).toThrow("fresh");
  }
  expect(tables.contacts.get(row.id).employerReview).toBeUndefined();
  const live = new Workspace(db+".live",false);
  try {
    live.create(product);
    const value = {...input,filters:recruiterOnly};
    const {preview} = prospectImport(live,productId,value);
    expect(prospectImport(live,productId,{...value,preview,reviewer}).added).toBe(1);
    const [document] = await live.research(productId,{url,html});
    expect(document).toMatchObject({origin:"document",usable:true});
    const previous = live.store.verify();
    expect(() => live.run(productId,"contact-review",request)).toThrow("fresh");
    expect(live.store.verify()).toEqual(previous);
    expect(live.tables(productId).contacts.get(row.id).employerReview).toBeUndefined();
  } finally { live.close(); }
});

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Story: Review an action before release"
test("a manual contact, a known employer or an unresolved delivery cannot be redirected by an employer correction", () => {
  const {w,tables,review,person,command,consent,decide,message,approve} = buyer();
  const source = {url:"https://cornerarts.example/",claim:person.company,observedOn:new Date(w.now()).toISOString().slice(0,10)};
  const value = {operation:"employer",id:person.id,adultConfirmed:true,employerDomain:"cornerarts.example",source};
  expect(() => review(value)).toThrow("Only a missing employer");
  const manual = {...S.decodeUnknownSync(prospect)(person),id:"manual",profiles:{email:"unrelated@cornerarts.example"}};
  command("contact",manual);
  expect(() => review({...value,id:manual.id})).toThrow("Only a missing employer");
  const forged = {...manual,id:"other",employerReview:{preview:"invented"}};
  expect(() => command("contact",forged)).toThrow("employerReview");
  expect(roster(w,productId,[forged]).canCommit).toBe(false);
  const legacy = {...person};
  delete legacy.csvOrigin;
  w.store.transaction(() => tables.contacts.put(person.id,legacy,w.now(),"prior schema"));
  consent();
  review(decide());
  command("draft",message);
  expect(approve(message.id)().state.phase).toBe("Reserved");
  const before = w.store.verify();
  expect(() => review(value)).toThrow("outstanding delivery");
  expect(w.store.verify()).toEqual(before);
});
