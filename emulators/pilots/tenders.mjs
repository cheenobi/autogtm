// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Review current procurement records for a sales opportunity"
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Workspace } from "../../packages/engine/src/engine.vibe";
import { launchKit } from "../../packages/engine/src/launch-kit.vibe";

const execute = promisify(execFile);
const register = import.meta.resolve("vibelang/register");
const main = fileURLToPath(new URL("../../packages/engine/src/main.vibe", import.meta.url));
const offer = JSON.parse(readFileSync(new URL("../../examples/launch/pilots/gpu.json", import.meta.url), "utf8"));
const { create } = launchKit(offer);
const { id } = create.brief;
const home = mkdtempSync(join(tmpdir(),"tender-rehearsal-"));
const file = join(home,"simulation.sqlite");
const recordFile = join(home,"records.json");
const criteria = join(home,"criteria.json");
const env = { HOME:home, TMPDIR:home, TZ:"UTC", PATH:process.env.PATH, LANG:"C.UTF-8", NODE_COMPILE_CACHE:join(home,"modules") };
const inputs = { productId:id, simulated:true, terms:["GPU","H100"], recordFile,
  maxAgeHours:168, maxPackageAgeHours:24, minPreparationHours:48 };

async function inspect(data) {
  writeFileSync(recordFile,JSON.stringify(data),{ mode:0o600 });
  const args = ["--import",register,main,"--db",file,"tender-review",id,"@"+criteria];
  const { stdout } = await execute(process.execPath,args,{ cwd:home, env, timeout:90000 });
  for (const secret of [home,"H100","GPU","ocds-","issuer.example","Fictional Office"]) assert(!stdout.includes(secret));
  const result = JSON.parse(stdout);
  assert.equal(result.simulated,true);
  assert.equal(result.clock,"rehearsal");
  assert.equal(result.authorizesBid,false);
  assert.equal(result.authorizesSpend,false);
  assert.equal(result.grantsPermission,false);
  assert.equal(result.providerReads,0);
  return result;
}

const ledger = new Workspace(file);
try {
  ledger.create(create);
  ledger.run(id,"advance",{ milliseconds:0 });
  const hour = 3600000;
  const start = ledger.now();
  const iso = hours => new Date(start+hours*hour).toISOString();
  const notice = (index, hours = 96, change = {}) => {
    const ocid = "ocds-213czf-render-"+index;
    const tender = { id:"purchase-"+index, status:"active", procurementMethod:"open", title:"GPU rendering capacity",
      items:[{ id:1, description:"H100 evaluation" }], tenderPeriod:{ startDate:iso(-2), endDate:iso(hours) }, ...change };
    const first = { ocid, id:"release-"+index, tag:["tender"], date:iso(-2), initiationType:"tender", tender };
    return { ocid, releases:[first], compiledRelease:{ ...first, id:"current-"+index, tag:["compiled"] } };
  };
  const awarded = notice(3);
  awarded.compiledRelease.awards = [{ id:"already-awarded" }];
  const duplicate = notice(6);
  const data = { version:"1.1", publishedDate:iso(0), publisher:{ name:"Fictional Office" }, uri:"https://issuer.example/notices",
    records:[notice(1), notice(2,47), awarded, notice(4,72,{procurementMethod:"selective"}),
      notice(5,72,{ title:"GPUless workstations", items:[] }), duplicate, duplicate, notice(8,-1)] };
  const before = ledger.store.verify();
  writeFileSync(criteria,JSON.stringify(inputs),{ mode:0o600, flag:"wx" });
  const first = await inspect(data);
  assert.deepEqual([first.review,first.held],[1,7]);
  assert.deepEqual(first.rows[0].matchedTerms,[1,2]);
  const holds = ["short-window","award-or-contract","restricted","unmatched","duplicate","duplicate","expired"];
  holds.forEach((hold, i) => assert(first.rows[i+1].holds.includes(hold)));
  assert.deepEqual(await inspect(data),first);
  await assert.rejects(inspect({ ...data,records:undefined,releases:data.records[0].releases }),
    error => error.code === 1 && error.stdout === "" && error.stderr.includes("OCDS 1.1 record package"));
  assert.deepEqual(ledger.store.verify(),before);

  ledger.run(id,"advance",{milliseconds:25*hour});
  const advanced = ledger.store.verify();
  const stale = await inspect(data);
  assert.equal(stale.review,0);
  assert(stale.rows[0].holds.includes("stale-package"));
  const correction = notice(1);
  const original = correction.releases[0];
  correction.releases.push({ ...original, tag:["tenderCancellation"], id:"withdrawal", date:iso(24),
    tender:{id:original.tender.id,status:"cancelled"} });
  correction.compiledRelease.date = iso(24);
  const updated = await inspect({ ...data, publishedDate:iso(25), records:[correction] });
  assert.equal(updated.review,0);
  assert(updated.rows[0].holds.includes("inactive"));
  assert.notEqual(updated.digest,first.digest);
  assert.deepEqual(ledger.store.verify(),advanced);
  process.stdout.write(JSON.stringify({ simulated:true, motion:create.brief.motion, source:"fictional OCDS 1.1 records",
    records:first.rows.length, review:first.review, held:first.held, reasons:[...new Set(holds)], rawReleasesRejected:true,
    afterPackageExpiry:stale.review, afterCancellation:updated.review, ledgerUnchangedByReviews:true,
    providerReads:0, bids:0, paidCredits:0, messagesSent:0 })+"\n");
} finally {
  ledger.close();
  rmSync(home,{ recursive:true, force:true });
}
