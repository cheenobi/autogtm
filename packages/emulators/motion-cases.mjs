// spec/engine/index.md, "Story: Rehearse the plan offline"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = path => JSON.parse(readFileSync(new URL("../../" + path + ".json", import.meta.url), "utf8"));
const example = name => json("packages/engine/fixtures/motions/" + name);
export const day = 86400000;
export const date = at => new Date(at).toISOString().slice(0, 10);
export const record = name => "record:fixture-" + name;
export const reviewer = "demo-owner";

const cases = {
  gpu: { purpose: "capacity", email: "dara@indexing.example", hold: "insufficient capacity", key: "count",
    message: "You requested two accelerators for a three-day inference evaluation. Could we review the benchmark and service target together?" },
  recruit: { purpose: "application", email: "riley@team.example", hold: "missing mandate", key: "mandate",
    audience: "Test infrastructure candidates", role: "candidate", company: "Example Engineering",
    goal: "Track one authorized introduction through a reviewed hiring decision.",
    permission: "The fictional candidate separately requested an email on this opening.", subject: "Test Infrastructure Engineer",
    message: "You asked about the Test Infrastructure Engineer role. Would you like a conversation about the interview format before deciding on an introduction?" },
  job: { purpose: "job", email: "lea@careers.example", company: "Example Studio", hold: "changed materials", key: "materials" },
  fundraise: { purpose: "funding", email: "ari@fund.example", hold: "unverified introduction", key: "introduction" },
};

export function scenario(motion) {
  assert.ok(Object.hasOwn(cases, motion));
  const template = example(motion);
  const scripts = example("rehearsal");
  assert.ok(template.motion === motion && scripts.scope === "fixture-only");
  const story = { ...scripts[motion], ...cases[motion] };
  const hiring = motion === "recruit" || motion === "job";
  const raising = motion === "fundraise";
  const funding = raising ? json("packages/engine/data/acquisition/investor-map") : null;
  const application = motion === "job" ? json("packages/engine/data/operations/application").rehearsal : null;
  const price = motion === "gpu" ? 28800 : null;
  const commitment = raising ? example("investor-map").round.checkUsd * 100 : null;
  const milestones = Object.fromEntries(story.milestones.map(row => [row.stage, row.proof]));
  if (hiring) {
    milestones.offer = "The employer supplied an approved written offer to the fictional candidate.";
    milestones.accepted = "The fictional candidate signed the offer. The employer acknowledged receipt.";
  } else if (raising) {
    milestones.committed = "The fictional investor signed the USD 125,000 commitment. Await a separate settlement record.";
    assert.equal(commitment, 12500000);
  } else milestones.won = "The buyer signed the fictional evaluation order for two accelerators for three days.";
  const productId = funding?.launch.brief.id ?? "practice-" + motion;
  const origin = "https://" + productId + ".example";
  const refs = new Set([origin + "/", record("fit"), ...Object.keys(milestones).map(record),
    ...(application?.create.brief.evidence ?? [])]);
  for (const item of Object.values(template)) if (item?.source) {
    assert.match(item.source, /^(?:record:[a-z0-9-]+|https:\/\/fund\.example\/(?:thesis|stages))$/u);
    refs.add(item.source);
  }
  const brief = { id: productId, motion, name: story.title, url: origin + "/", description: story.description,
    audience: story.audience, markets: funding?.launch.brief.markets ?? [story.market], goals: [story.goal],
    channels: ["email"], evidence: [...refs] };
  return { motion, template, story, hiring, raising, funding, application, price, commitment, milestones,
    productId, origin, refs, brief, campaign: motion + "-pilot" };
}

// spec/engine/index.md, "Story: Find open roles"
function opening({ motion, template, application, refs }, run, attest, observedOn) {
  const seeking = motion === "job";
  const sample = example("watch");
  const watch = seeking ? sample : { ...sample, boards: [{ ...sample.boards.find(row => row.provider === "lever"), region: "eu" }],
    roles: [template.role.title] };
  assert.ok(watch.boards.every(board => board.board === "example"));
  const scan = run("job-watch", watch);
  assert.ok(scan.simulated && scan.summary.current === watch.boards.length);
  const openings = scan.employers.flatMap(group => group.sources.flatMap(source => source.openings));
  const matches = openings.filter(row => row.title === template.role.title);
  assert.equal(matches.length, 1);
  const [job] = matches;
  const selection = job.select;
  run("job-watch", { ...selection, digest: "0".repeat(64) }, /current exact opening/u, "stale listing");
  const picked = run("job-watch", selection);
  assert.ok(picked.simulated && !picked.review.ready && !picked.existingId);
  const { id: opportunityId, details: { role } } = picked.opportunity;
  assert.equal(role.observedOn, observedOn);
  const summary = { watchedOpenings: scan.summary.openings };
  if (!seeking) {
    assert.ok(job.id === "role-27" && role.provider === "lever" && summary.watchedOpenings === 1);
    assert.match(role.url, /^https:\/\/jobs\.eu\.lever\.co\/example\/role-27\/?$/u);
    refs.add(role.url);
    return { opportunityId, selection, summary, details: { ...template, role, observedOn,
      mandate: { ...template.mandate, observedOn, through: date(Date.parse(observedOn) + 7 * day) } } };
  }
  assert.equal(role.url, "https://careers.example/jobs/301");
  refs.add(role.url);
  const preferences = example("role-review");
  const list = run("role-review", preferences);
  assert.ok(list.application === null && list.suggestions.length === 1 && list.suggestions[0].digest === job.digest);
  const chosen = run("role-review", { ...preferences, choose: job.digest });
  const form = example("application");
  assert.deepEqual(chosen.application, { watch: form.watch, posting: form.posting });
  const matrix = form.matrix.map(item => ({ ...item, experience: { ...item.experience, observedOn } }));
  const request = { ...chosen.application, applicant: form.applicant, matrix };
  run("application", request, /applicant's dated attestation/u, "unsupported experience");
  for (const proof of application.attest) attest({ ...proof, observedOn }, form.applicant);
  const initial = run("application", request);
  assert.ok(initial.op === "preview" && !initial.acknowledged && initial.packet.role.digest === job.digest);
  assert.deepEqual(initial.packet.draft.experienceLines, matrix.map(item => item.experience.fact));
  const approved = { ...request, reviewer: form.applicant, preview: initial.preview };
  run("application", { ...approved, reviewer }, /exact current preview/u, "wrong applicant");
  const reviewed = run("application", approved);
  assert.ok(reviewed.acknowledged && reviewed.opportunity.id === opportunityId && !reviewed.opportunity.details.application);
  assert.equal(run("opportunities").length, 0);
  return { opportunityId, selection, details: reviewed.opportunity.details, summary: { ...summary,
    suggestedRoles: list.suggestions.length, applicantExamples: reviewed.packet.draft.experienceLines.length,
    interviewPrompts: reviewed.packet.interview.length, applicationGaps: reviewed.packet.gaps.length } };
}

// spec/engine/index.md, "Review public fund pages before proposing investor research"
function funds({ funding, template, story, commitment }, run, observedOn) {
  const discover = run("investor-scout", example("investor-scout"));
  const batch = { ...discover.next.input, results: funding.discoveryResults };
  const preview = run("investor-scout", batch);
  const approved = { ...preview.next.input, reviewer };
  const plan = run("investor-scout", approved);
  assert.equal(plan.op, "propose");
  assert.deepEqual(plan.research.input.urls, funding.research.map(row => row.url));
  for (const { url, html } of funding.research) {
    assert.ok(new URL(url).hostname.endsWith(".example") && typeof html === "string");
    const [page] = run("research", { url, html });
    assert.ok(page.usable && page.origin === "document");
  }
  run("investor-scout", approved, /exact preview/u, "stale fund evidence");
  const pages = run("investor-evidence", plan.map);
  assert.ok(pages.funds[0].review.some(row => row.topic === "check" && row.excerpts.length));
  assert.equal(run("investor-map", plan.map.input).rollup.candidates, 0);
  const reviewed = example("investor-map");
  const mapped = run("investor-map", reviewed);
  const target = mapped.funds.find(row => row.name === story.company);
  assert.ok(target.decision === "candidate" && target.introduction === "missing" && mapped.rollup.candidates === 1);
  assert.equal(mapped.round.checkUsd * 100, commitment);
  const details = { ...target.qualification.details, observedOn, introduction: template.introduction };
  for (const key of ["thesisFit", "stageFit", "checkFit"]) {
    assert.ok(!details[key].confirmed && details[key].observedOn === observedOn);
    details[key].confirmed = true;
  }
  const link = contactId => {
    const funds = reviewed.funds.map(row => row.name === target.name ? { ...row, contactId } : row);
    const investor = run("investor-map", { ...reviewed, funds }).funds.find(row => row.name === target.name);
    assert.ok(investor.decision === "candidate" && investor.introduction === "documented");
  };
  return { opportunityId: "allocation", details, link, summary: { researchedFunds: mapped.rollup.funds,
    candidateFunds: mapped.rollup.candidates, fundPages: funding.research.length } };
}

export function prepare(data, run, attest, at) {
  const { template, hiring, raising, price } = data;
  const observedOn = date(at);
  if (hiring) return opening(data, run, attest, observedOn);
  if (raising) return funds(data, run, observedOn);
  const shift = at + 3 * day - Date.parse(template.request.from);
  const move = item => ({ ...item, observedOn, from: date(Date.parse(item.from) + shift), through: date(Date.parse(item.through) + shift) });
  const details = { ...template, observedOn, request: move(template.request), availability: move(template.availability),
    terms: { ...template.terms, fact: "The simulated buyer reviewed the three-day term, USD 2 per accelerator-hour and cancellation policy." } };
  const { request, availability } = details;
  assert.ok(request.count === 2 && availability.count === 4);
  assert.equal(price, request.count * 200 * 24 * (1 + (Date.parse(request.through) - Date.parse(request.from)) / day));
  return { opportunityId: "trial", details, summary: { requestedUnits: request.count, availableUnits: availability.count } };
}

export function change(details) {
  switch (details.motion) {
    case "job": return { ...details, materials: { ...details.materials, fact: "I submitted another tutorial without a dated review." } };
    case "recruit": return { ...details, mandate: { ...details.mandate, confirmed: false } };
    case "gpu": return { ...details, availability: { ...details.availability, count: 1 } };
    case "fundraise": return { ...details, introduction: { ...details.introduction, confirmed: false } };
  }
}
