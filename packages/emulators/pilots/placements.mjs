// spec/engine/index.md, "Review owner-declared video placements against independent outcomes"
// spec/engine/index.md, "Compare inquiry and outcome sessions by entry placement"
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "autogtm-placements-"));
const file = name => join(dir, name);
const engine = resolve("packages/engine/src/main.vibe");
const env = { HOME: dir, TMPDIR: dir, NODE_COMPILE_CACHE: file("cache"), NODE_NO_WARNINGS: "1" };
const product = "walks", campaign = "opening", channel = "youtube", reviewer = "synthetic-review";
const source = "https://walks.example/", accountId = "studio";
const day = 86_400_000, date = at => new Date(at).toISOString().slice(0, 10);
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let step = "setup";
function check(condition) {
  if (!condition) throw new Error("Unexpected simulation result");
}
function cli(command, input, refusal) {
  step = command + (refusal ? " refusal" : "");
  const args = ["--import", import.meta.resolve("vibelang/register"), engine, "--db", file("simulation.sqlite"), command];
  if (!["social-examples", "create"].includes(command)) args.push(product);
  if (input !== undefined) {
    writeFileSync(file("input.json"), JSON.stringify(input), { mode: 0o600 });
    args.push("@" + file("input.json"));
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 90_000 });
  if (refusal) {
    check(status === 1 && !stdout.trim() && JSON.parse(stderr.trim().split("\n").at(-1)).error.includes(refusal));
    return true;
  }
  check(status === 0);
  return stdout.trim() ? JSON.parse(stdout) : undefined;
}
function record(events) {
  const offer = cli("outcomes", { events });
  check(offer.simulated && offer.op === "preview" && offer.canCommit);
  const receipt = cli("outcomes", { events, preview: offer.preview, reviewer });
  check(receipt.committed && receipt.added === events.length);
}

function rehearse() {
  const fixture = cli("social-examples").youtube;
  cli("create", { brief: { id: product, name: "Market Walks", description: "Small group walks", audience: "Visitors",
    url: source, markets: ["Queens"], goals: ["Bookings"], channels: [channel] } });
  const clock = cli("advance", { milliseconds: 0 });
  check(clock.simulated);
  cli("account", { id: accountId, channel, sender: "Studio", providerId: fixture.accountId,
    dailyCap: 4, warmupDay: 10, suspended: false, risk: 0, linkFree: false });
  const hooks = ["A morning before the crowds", "Five stops for a weekend walk"];
  const plan = { productId: product, campaign, ownedSite: true, landing: source + "reserve",
    placements: hooks.map((_, i) => ({ id: "slot-" + i, channel })) };
  const tags = cli("campaign-links", plan);
  check(tags.simulated && tags.manualOnly && tags.links.length === 2 && tags.links[0].url !== tags.links[1].url);
  const publications = tags.links.map(({ position, url }, i) => {
    const id = "tour-" + position, asset = "cut-" + position, path = file(asset + ".mp4");
    const bytes = Buffer.from(fixture.videoBase64, "base64");
    if (i) bytes.write("mp42", 8);
    writeFileSync(path, bytes, { mode: 0o600 });
    cli("asset", { id: asset, path, description: hooks[i] });
    for (const review of [{ stage: "VideoScript" }, { stage: "VideoVoiceRender", safetyLintPass: true },
      { stage: "VideoQa", qaApproved: true }]) cli("asset-review", { id: asset, evidence: "Rehearsal fixture", ...review });
    const post = { id, accountId, channel, subject: hooks[i], body: hooks[i] + "\n" + url,
      privacy: "public", madeForKids: false, synthetic: true };
    const release = { asset, path, campaign, source, posts: [post], rights: "Rehearsal only.", review: "Fictional tour simulation." };
    const offer = cli("release-plan", release);
    check(offer.simulated && !offer.created);
    const [{ fingerprint }] = cli("release-plan", { ...release, preview: offer.preview }).posts;
    cli("approve", { id, fingerprint, reviewer });
    check(cli("deliver", { id, fingerprint, path, intent: "rehearse" }).action.state.phase === "Uncertain");
    cli("simulate-publish", { id });
    return { actionId: id, fingerprint };
  });
  const inventory = cli("video-insights", { campaign }).publications;
  check(inventory.length === 2 && new Set(inventory.map(p => p.digest)).size === 2);
  const at = cli("advance", { milliseconds: day - clock.time % day + day / 2 }).time;
  const subject = hash("one fictional repeat buyer");
  const event = (index, source, event, offset, extra = {}) => ({ ...publications[index], source, event,
    occurredAt: at + offset, ref: hash(["record", index, event]), proof: hash(["source", source, index, event]), ...extra });
  const purchase = event(0, "billing", "sale", -60000, { currency: "USD", valueCents: 3600, subject });
  record([event(0, "product", "signup", -120000, { subject }), purchase, event(1, "crm", "meeting", -30000),
    event(1, "billing", "sale", 0, { currency: "USD", valueCents: 2400, subject })]);
  const later = cli("advance", { milliseconds: day }).time, csvFile = file("entries.csv");
  const entries = tags.links.map(({ tags: t }, i) => [t.campaignId, t.campaignName, t.source, t.medium, t.content,
    ...(i ? [58, 5, 4] : [92, 4, 7])].join(","));
  writeFileSync(csvFile, ["campaignId,campaignName,source,medium,content,sessions,leadSessions,outcomeSessions",
    ...entries.reverse(), "unassigned,,,,,10,1,0", ""].join("\n"), { mode: 0o600 });
  const landing = { ...plan, report: { preview: tags.preview, revision: tags.revision, csvFile,
    measurementConsent: true, firstParty: true, singleEntry: true, outcome: "signup", totalSessions: 160,
    minimumSessions: 20, timeZone: "UTC", startsOn: date(at), through: date(at), exportedOn: date(later) } };
  const traffic = cli("landing-review", landing);
  check(traffic.coverage === "complete" && traffic.totals.sessions === 160 && traffic.totals.outcomeSessions === 11);
  const bindings = publications.map(({ actionId }, i) => ({ actionId, position: i + 1 }));
  const input = { landing, bindings };
  const swapped = cli("placement-review", { landing, bindings: bindings.map(b => ({ ...b, position: 3 - b.position })) },
    "verified before the first reporting day");
  function review(round) {
    const offer = cli("placement-review", input);
    check(offer.simulated && offer.op === "preview" && !offer.rows && offer.landingReview === traffic.review);
    check(offer.bindings.every(b => b.inReviewedCopy && inventory.some(p =>
      p.fingerprint === b.packetHash && p.digest === b.digest && p.receiptHash === b.receiptHash)));
    const proof = hash(["synthetic exclusive placement log", round, date(at), bindings, tags.links.map(row => row.url)]);
    const attested = { ...input, attestation: { preview: offer.preview, proof, reviewer, exclusive: true, unchanged: true } };
    const report = cli("placement-review", attested);
    check(report.op === "report" && report.simulated && !report.destinationVerified && !report.grantsPermission &&
      !report.authorizesSpend && !report.publishes && report.evidence === "owner-attested");
    return { report, attested };
  }
  const before = review(1);
  record([event(0, "billing", "refund", later - at, { currency: "USD", valueCents: 3600, originalId: purchase.ref })]);
  const stale = cli("placement-review", before.attested, "fresh preview");
  const after = review(2).report;
  check(after.rows.length === 2 && after.rows[0].recorded.refundedCents === 3600 &&
    after.rows[0].recorded.signupEvents === 1 && after.rows[1].recorded.crmMeetingEvents === 1);
  const rows = after.rows.map(({ position, entry, recorded }, i) => {
    const prior = before.report.rows[i].recorded;
    check(entry.sessions === (i ? 58 : 92) && prior.netCents === (i ? 2400 : 3600) && recorded.netCents === (i ? 2400 : 0));
    check(prior.firstPayingSubjects === (i ? 0 : 1) && recorded.firstPayingSubjects === (i ? 1 : 0));
    return { position, entry: { sessions: entry.sessions, inquirySessions: entry.leadSessions, signupSessions: entry.outcomeSessions },
      recorded: { signups: recorded.signupEvents, crmMeetings: recorded.crmMeetingEvents,
        netUsdCentsBefore: prior.netCents, refundedCents: recorded.refundedCents, netUsdCentsAfter: recorded.netCents,
        firstPayingSubjectsBefore: prior.firstPayingSubjects, firstPayingSubjectsAfter: recorded.firstPayingSubjects } };
  });
  return { simulation: true, channel, unpaidVideos: rows.length, placement: "synthetic owner attestation",
    destinationVerified: after.destinationVerified, held: { swappedLinks: swapped, staleReviewAfterRefund: stale },
    sessions: traffic.totals.sessions, unassigned: traffic.unassigned.sessions, rows,
    interpretation: "One repeat buyer. A later full refund changes the earliest remaining sale. Entry sessions and recorded events are independent. No causal impact is inferred." };
}

try {
  process.stdout.write(JSON.stringify(rehearse()) + "\n");
} catch {
  process.stdout.write(JSON.stringify({ simulation: true, failedAt: step }) + "\n");
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
