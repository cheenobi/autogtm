// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Qualify companies and introductions"
import { Schema as S } from "effect";
import { audienceMatch, currentEvidence, hiringProcessRecorded, motionStage, postingReconciliation, qualifiedOutreach, recruitingRefresh } from "../gen/engine.ts";
import { evidence } from "./agents.ts";
import { active } from "./authority.ts";
import { day, isSuppressed } from "./contacts.ts";
import { boundPosting, earlierDeadline, exactOpening, postingId, sameOpening, site, watchBinding, watchGate, watchReadings, type Opening } from "./job-history.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { amount, id, label, motion as builtin, text, type Contact, type Opportunity, type Tables, type Target } from "./records.ts";
import { parseSource, type TaskReport } from "./strategy.ts";
import { experimentFor, targetStep, terminal } from "./targets.ts";
import { beforeApplicationDeadline, inspectOpportunity, motionExamples, opportunityDetails } from "./vertical.ts";

const opt = S.optionalKey;
const refresh = S.Struct({ id, refresh: id, evidence: text });
const qualification = S.Union([S.Struct({ id, contactId: opt(id), campaign: opt(id), details: S.Json, evidence: text }), refresh]);
const proof = S.Struct({ url: text, observedOn: label, claim: text });
const progress = S.Struct({
  id, stage: id, cents: opt(amount), details: opt(S.Json), evidence: text,
  source: opt(S.Struct({ ...proof.fields, claim: opt(text) })),
});
const fact = S.Struct({ source: S.String, fact: S.String, observedOn: opt(S.String) });
const references = S.decodeUnknownOption(S.Struct({ sources: S.Array(S.Struct({ id, reference: id })) }));
const personal = new Set(["contact", "application", "interview", "introduction", "milestone"]);
const asOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const dayOf = (value: string) => {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && asOf(timestamp) === value ? timestamp / day : NaN;
};
type Details = ReturnType<typeof opportunityDetails>;
type Source = TaskReport["sources"][number];
type Citation = Source & { origin: string; supported: boolean; current: boolean; validThrough: string | null };
type Intent = { kind: string; campaign: string; channel: string; contactId?: string; opportunityId?: string; parent?: string };

function fixture(tables: Tables, row: Opportunity) {
  return S.is(builtin)(row.motion) && !row.contactId && tables.mode.get("clock").simulated &&
    fingerprint(row.details) === fingerprint(motionExamples[row.motion]);
}

function roleKey(details: Details) {
  if (details.motion !== "job" && details.motion !== "recruit") return;
  const role = details.role;
  return role?.url && role.title ? fingerprint([role.url, role.title, role.provider, role.id, role.board?.toLowerCase(),
    role.region ?? "global", role.board && role.applyUrl, role.board && role.applicationDeadline,
    details.motion === "recruit" && role.board && [role.department, role.location, role.evidence?.source, role.evidence?.fact]]) : undefined;
}

// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
export function watchedId(product: string, role: Opening) {
  return "watch-" + fingerprint([product, role.provider, site(role), postingId(role)]);
}

export function watchedOpportunity(tables: Tables, motion: string, role: Opening, campaign?: string, incoming?: Opportunity) {
  const binding = watchBinding(incoming?.provenance);
  const found = tables.opportunities.list().filter(row => {
    if (row.motion !== motion || row.id === incoming?.id) return false;
    const info = opportunityDetails(row.details);
    if ((info.motion !== "job" && info.motion !== "recruit") || !info.role) return false;
    const saved = watchBinding(row.provenance);
    if (incoming && !role.board && !info.role.board && !binding && !saved) return false;
    return sameOpening(role, info.role) || boundPosting(role, saved) || boundPosting(info.role, binding) ||
      (!!binding && !!saved && binding.board === saved.board && binding.posting === saved.posting);
  });
  requireThat(!campaign || found.every(row => row.campaign === campaign), "This opening already belongs to another campaign");
  requireThat(found.length <= 1, "Review duplicate opportunities before preparing an application");
  return found.at(0);
}

function matches(contact: Contact, details: Details, adapter?: Target) {
  switch (details.motion) {
    case "custom": return adapter?.roles.includes(contact.role);
    case "job": return contact.role === "recruiter" || contact.role === "employer";
    case "recruit": return ["candidate", "employer", "recruiter"].includes(contact.role);
    case "gpu": return ["buyer", "partner", "customer"].includes(contact.role);
    case "fundraise": return contact.role === "investor" && contact.basis === "intro" &&
      !!contact.introduction && contact.introduction === details.introduction?.fact;
    case "product": return ["buyer", "customer", "partner"].includes(contact.role);
  }
}

function subject(product: string, row: Opportunity, details: Details) {
  const target = row.contactId ? " for contact " + row.contactId : "";
  const job = (details.motion === "job" || details.motion === "recruit") && details.role?.url ? " at " + details.role.url : "";
  return row.motion + " opportunity " + row.id + " in " + product + target + job + (row.campaign ? " under campaign " + row.campaign : "");
}

function stageProof(tables: Tables, product: string, row: Opportunity, input: typeof progress.Type, at: number) {
  const { source, stage, cents = 0 } = input;
  requireThat(source, "Provide a dated stage source");
  const details = opportunityDetails(input.details ?? row.details);
  const prior = row.milestone && parse(proof, row.milestone);
  const amount = cents ? " for " + cents + " cents" : "";
  const revision = " under qualification revision " + (row.revision ?? 0);
  const claim = "Recorded " + stage + amount + " on " + source.observedOn + " for " +
    subject(product, row, details) + revision + ". " + input.evidence;
  requireThat(source.claim === undefined || source.claim === claim, "Stage claim must match the exact milestone");
  const parsed = parseSource({ id: "milestone", ...source, claim }, { recordRefs: tables.products.get(product).brief.evidence });
  requireThat(source.observedOn <= asOf(at) && (!prior || prior.observedOn <= source.observedOn),
    "A milestone must follow prior events and cannot be in the future");
  if (details.motion === "job" || details.motion === "recruit") {
    const first = details.motion === "job" ? details.application : details.introduction;
    const event = stage === "applied" || stage === "introduced" ? first : details.interview ?? first;
    requireThat(!event?.on || event.on <= source.observedOn, "Milestone predates its supporting event");
  }
  return { url: parsed.url, observedOn: parsed.observedOn, claim: parsed.claim };
}

export function stageSource(tables: Tables, product: string, value: unknown, at: number) {
  const input = parse(progress, value);
  return stageProof(tables, product, tables.opportunities.get(input.id), input, at);
}

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
type Hiring = Extract<Details, { motion: "job" | "recruit" }>;

function recordedProcess(tables: Tables, row: Opportunity, details: Hiring, at: number,
  assess: ReturnType<typeof evidence>["assess"], outbound: boolean) {
  if (row.stage === "research" || row.stage === "lost") return;
  const stage = details.motion === "job" ? "applied" : "introduced";
  const first = tables.qualifications.list().find(old => old.id === row.id && old.stage === stage && !!old.milestone);
  if (!first?.milestone) return;
  const initial = opportunityDetails(first.details);
  if (initial.motion !== details.motion) return;
  const receipt = (item: Hiring) => item.motion === "job" ? item.application : item.introduction;
  const matches = !!receipt(initial) && row.contactId === first.contactId && row.campaign === first.campaign &&
    fingerprint([details.role, receipt(details)]) === fingerprint([initial.role, receipt(initial)]);
  const watch = watchBinding(first.provenance);
  const deadline = earlierDeadline(initial.role?.applicationDeadline, watch?.deadline);
  const verified = (!!watch || !!deadline) && first.ready && assess({ id: "milestone", ...parse(proof, first.milestone) }).supported;
  if (hiringProcessRecorded(outbound, verified, matches, beforeApplicationDeadline(deadline, first.updated), first.updated, at)) {
    return { recorded: first.updated, watch };
  }
}

function review(tables: Tables, product: string, row: Opportunity, at: number, assess = evidence(tables, product).assess,
  outbound = false, readings?: ReturnType<typeof watchReadings>) {
  const { brief } = tables.products.get(product);
  const details = opportunityDetails(row.details);
  const motion = details.motion === "custom" ? details.target : details.motion;
  requireThat(motion === row.motion && row.motion === (brief.target?.id ?? brief.motion ?? "product") &&
    (details.motion === "custom") === !!brief.target, "Opportunity belongs to a different workflow");
  const today = asOf(at);
  const hiring = details.motion === "job" || details.motion === "recruit" ? details : undefined;
  const sample = fixture(tables, row);
  const submitted = hiring && !sample ? recordedProcess(tables, row, hiring, at, assess, outbound) : undefined;
  const roleAt = submitted?.recorded ?? at;
  const shape = inspectOpportunity(details, today, brief.target, roleAt);
  const required: Citation[] = [];
  const gaps = [...shape.gaps];
  const gate = hiring?.role && !sample ? watchGate(readings ?? watchReadings(tables, product, at),
    hiring.role, watchBinding(row.provenance), at, hiring.motion) : undefined;
  const watch = submitted ? submitted.watch : gate?.watch;
  if (gate && !gate.ready && !submitted) gaps.push(hiring?.motion === "recruit"
    ? "Check the current watch, role and deadline. Use opportunity with the existing ID, a current opening digest as refresh and evidence."
    : "Check the current watch, posting and deadline. Reconcile a changed research opening before requalification.");
  const date = details.observedOn ?? asOf(row.updated);
  const person = row.contactId ? tables.contacts.find(row.contactId) : undefined;

  function cite(key: string, url: string | undefined, claim: string | undefined, observedOn = date, through?: string) {
    if (sample || !url || !claim) return;
    const source = { id: key, url, claim, observedOn };
    const validity = submitted && ["role", "posting", "mandate"].includes(key) ? asOf(roleAt) : today;
    const current = currentEvidence(dayOf(observedOn), dayOf(validity), dayOf(through ?? validity));
    let citation: Citation;
    try {
      citation = { ...assess(parseSource(source, { recordRefs: brief.evidence })), current, validThrough:through ?? null };
    } catch {
      citation = { ...source, current, validThrough:through ?? null, supported: false, origin: "invalid" };
    }
    required.push(citation);
    if (!current) gaps.push("Refresh the date or validity window for " + key + ".");
    if (!citation.supported) gaps.push("Verify the exact source, date and claim for " + key + ".");
  }

  const keys = new Set(shape.checklist.filter(item => item.met).map(item => item.key));
  if (details.motion === "custom") {
    for (const [key, item] of Object.entries(details.facts)) {
      if (keys.has(key)) cite(key, item.source, item.fact, item.observedOn, item.through);
    }
  }
  for (const [key, entry] of Object.entries<unknown>(details)) {
    if (keys.has(key) && S.is(fact)(entry) && !["mandate", "application", "interview"].includes(key) &&
      !(key === "introduction" && details.motion === "recruit")) {
      cite(key, entry.source, entry.fact, entry.observedOn);
    }
  }

  if (row.contactId && !sample) {
    const audience = brief.audiences?.find(item => item.campaign === row.campaign);
    if (!person || !matches(person, details, brief.target) || (audience && person.segment !== audience.id) ||
      person.minor || person.banned || isSuppressed(tables, person.profiles)) {
      gaps.push("Match the opportunity to an eligible contact and the required role or introduction.");
    }
    if (person) {
      const sector = [person.segment, person.industry].filter(Boolean).join(", ");
      cite("contact", person.sources[0], "The " + person.role + " at " + person.company + " (" + sector +
        ") is the reviewed contact for " + subject(product, row, details) + ".", person.verifiedOn);
    }
  }

  if (details.motion === "gpu") {
    for (const key of ["request", "availability"] as const) {
      const item = details[key];
      if (!item || !keys.has(key)) continue;
      const units = item.count + " units of " + item.gpu + " in " + item.region + " from " + item.from + " through " + item.through;
      cite(key, item.source, "The " + details.workload + " " + key + " covers " + units + ".", item.observedOn, item.through);
    }
  }

  if ((details.motion === "job" || details.motion === "recruit") && !sample) {
    const { role, interview } = details;
    const first = details.motion === "job" ? details.application : details.introduction;
    const roleDate = role?.observedOn ?? role?.evidence?.observedOn ?? date;
    const end = role?.through ?? roleDate;
    const posting = [role?.title, role?.location, role?.department, role?.provider, role?.id].filter(Boolean).join(" · ");
    const route = role?.applyUrl && role.applyUrl !== role.url ? " Apply at " + role.applyUrl + "." : "";
    if (keys.has("role")) cite("role", role?.url, posting + " is open through " + end + "." + route, roleDate, end);
    if (role?.evidence) cite("posting", role.evidence.source, role.evidence.fact, role.evidence.observedOn ?? roleDate, end);
    for (const timestamp of [role?.postedAt, role?.updatedAt]) {
      if (timestamp != null && (!Number.isFinite(dayOf(timestamp.slice(0, 10))) ||
        !Number.isFinite(Date.parse(timestamp)) || asOf(Date.parse(timestamp)) > roleDate)) {
        gaps.push("Verify the role after its publication and latest edit.");
      }
    }
    if (details.motion === "recruit" && details.mandate && keys.has("mandate") && role?.url) {
      const mandate = details.mandate;
      const through = mandate.through ?? mandate.observedOn ?? date;
      cite("mandate", mandate.source, "Authorized search for " + posting + " at " + role.url + " through " +
        through + ". " + mandate.fact, mandate.observedOn, through);
    }
    if (row.stage !== "research" && row.stage !== "lost" && !first) gaps.push("Record the application or introduction receipt.");
    if (["interview", "offer", "accepted"].includes(row.stage) && !interview) gaps.push("Record a dated interview receipt.");
    const firstName = details.motion === "job" ? "application" : "introduction";
    for (const [key, item] of [[firstName, first], ["interview", interview]] as const) {
      if (!item || !keys.has(key)) continue;
      const observed = item.observedOn ?? item.on;
      if (item.on && observed && observed < item.on) gaps.push("Verify " + key + " after the event.");
      cite(key, item.source, "Recorded " + key + " on " + item.on + " for " + subject(product, row, details) + "." +
        (item.fact ? " " + item.fact : ""), observed);
    }
  }

  if (row.milestone) {
    const item = parse(proof, row.milestone);
    cite("milestone", item.url, item.claim, item.observedOn);
  } else if (row.stage !== "research" && !sample) gaps.push("Verify the most recent milestone.");

  const provenance = parse(S.Json, {
    sample, person: person ? fingerprint(person) : null, ...(watch ? { watch } : {}),
    sources: required.map(entry => ({ id: entry.id, origin: entry.origin, observedOn: entry.observedOn,
      reference: fingerprint([entry.url, entry.observedOn, entry.claim]),
      digest: fingerprint(entry), supported: entry.supported, current: entry.current })),
  });
  const checks = shape.checklist.map(check => ({
    ...check, met: check.met && required.filter(entry => entry.id === check.key).every(entry => entry.supported && entry.current),
  }));
  const progressionOnly = !!submitted && (required.some(item => item.validThrough !== null && item.validThrough < today) ||
    gate?.ready === false ||
    !beforeApplicationDeadline(hiring?.role?.applicationDeadline ?? null, at));
  const nextStep = progressionOnly ? "Record verified milestones only. Recheck the current opening before any outreach." : shape.nextStep;
  return { ...shape, scope: "workspace", ready: !gaps.length, nextStep: gaps[0] ?? nextStep, gaps, checklist: checks,
    ...(progressionOnly ? { progressionOnly } : {}),
    sources: required, sample, provenance };
}

function historyKey(row: Opportunity) {
  return fingerprint([row.id, row.revision ?? 0]);
}

export function forgetQualifications(tables: Tables, contactId: string, at: number) {
  const current = tables.opportunities.list();
  const history = tables.qualifications.list();
  const affected = new Set(current.filter(row => row.contactId === contactId).map(row => row.id));
  const detach = new Set<string>();
  const keep = new Set<string>();
  for (const row of [...current, ...history]) {
    const sources = references(row.provenance);
    if (sources._tag === "None") continue;
    for (const { id, reference } of sources.value.sources) {
      if (!affected.has(row.id)) keep.add(reference);
      else if (personal.has(id) || !S.is(builtin)(row.motion)) detach.add(reference);
    }
  }
  for (const key of detach) {
    if (!keep.has(key) && tables.attestations.find(key)) tables.attestations.erase(key, at);
  }
  for (const row of history) if (affected.has(row.id)) tables.qualifications.erase(historyKey(row), at);
  for (const key of affected) tables.opportunities.erase(key, at);
}

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
function save(tables: Tables, row: Opportunity, prior: Opportunity | undefined, why: string) {
  if ((row.motion === "job" || row.motion === "recruit") && (!prior || !roleKey(opportunityDetails(prior.details)) ||
    (watchBinding(row.provenance) && !watchBinding(prior.provenance)))) {
    const details = opportunityDetails(row.details);
    if ((details.motion === "job" || details.motion === "recruit") && details.role) {
      requireThat(!watchedOpportunity(tables, row.motion, details.role, row.campaign, row), "Review the existing watched opportunity");
    }
  }
  if (prior && prior.revision === undefined) {
    tables.qualifications.put(historyKey(prior), prior, row.updated, "prior qualification");
  }
  const key = historyKey(row);
  requireThat(!tables.qualifications.find(key), "Qualification revision already exists");
  tables.qualifications.put(key, row, row.updated, why);
  return tables.opportunities.put(row.id, row, row.updated, why);
}

// spec/engine/index.md, "A posting change is recorded on the same opening only after the applicant's review"
const approvalHistory = S.decodeUnknownOption(S.Struct({ sources: S.Array(S.Struct({ id, digest: id })) }));

export function reconcileWatchedRole(tables: Tables, product: string, prior: Opportunity, role: Opening,
  input: { reconcile: string; applicant: string; campaign?: string; acknowledged: boolean; preview: string }, now: () => number) {
  const at = now();
  const details = opportunityDetails(prior.details);
  requireThat(details.motion === "job" && details.role && role.observedOn === asOf(at), "Refresh the saved job and current watch");
  const old = details.role;
  const same = !!old.board && !!postingId(old) && watchedId(product, old) === watchedId(product, role);
  const scoped = prior.id === input.reconcile && prior.campaign === input.campaign;
  const pursued = !!(details.application || details.interview || prior.milestone || prior.cents) ||
    tables.actions.list().some(row => row.packet.opportunityId === prior.id);
  const changed = (["title", "url", "applyUrl", "applicationDeadline"] as const).filter(key => old[key] !== role[key] && (key !== "applyUrl" || old.applyUrl));
  const current = !!old.open && !!role.open && (old.through === undefined || (Number.isFinite(dayOf(old.through)) && old.through >= asOf(at))) &&
    (old.observedOn === undefined || (Number.isFinite(dayOf(old.observedOn)) && old.observedOn <= asOf(at))) &&
    beforeApplicationDeadline(old.applicationDeadline ?? null, at) && beforeApplicationDeadline(role.applicationDeadline ?? null, at);
  const decision = postingReconciliation(same, scoped, prior.stage === "research", pursued, current, !!changed.length, input.acknowledged);
  requireThat(decision !== "refuse", "Reconcile only a changed, unsubmitted research posting with the same board, identity and campaign");
  const next = { ...role, ...(old.through ? { through: old.through } : {}) };
  const candidate = { ...prior, revision: (prior.revision ?? 0) + 1, updated: at,
    details: parse(S.Json, { ...details, observedOn: role.observedOn, role: next }),
    evidence: "Applicant reviewed the revised public posting. Preview " + input.preview };
  const result = review(tables, product, candidate, at);
  if (details.materials) {
    const priorProof = approvalHistory(prior.provenance);
    const item = result.sources.find(source => source.id === "materials");
    requireThat(item?.supported && item.current && item.origin === "attested" && "reviewer" in item && item.reviewer === input.applicant &&
      priorProof._tag === "Some" && priorProof.value.sources.some(row => row.id === "materials" && row.digest === fingerprint(item)),
    "Verify the original applicant's approved materials before reconciling");
  }
  const checked = now();
  requireThat(role.observedOn === asOf(checked) && beforeApplicationDeadline(role.applicationDeadline ?? null, checked),
    "Refresh the watch and deadline before reconciling");
  if (decision === "record") save(tables, { ...candidate, ready: false, provenance: result.provenance }, prior, "watched posting reconciled");
  return { id: prior.id, stage: prior.stage, changed, previousRevision: prior.revision ?? 0, previousDigest: fingerprint(prior),
    revision: candidate.revision, recorded: decision === "record" };
}

function prepare(tables: Tables, row: Opportunity, old?: Opportunity, adapter?: Target) {
  requireThat(!old || !terminal(old.stage, adapter), "Terminal opportunity cannot be changed");
  const details = opportunityDetails(row.details);
  if (old) {
    const prior = opportunityDetails(old.details);
    requireThat(!roleKey(prior) || roleKey(prior) === roleKey(details), "Use a separate opportunity for another role");
    requireThat(!old.contactId || row.contactId === old.contactId, "Opportunity contact cannot change");
    requireThat(old.campaign === row.campaign, "Opportunity campaign cannot change");
  }
  if (details.observedOn === undefined && !fixture(tables, row)) {
    const date = old && old.stage !== "research" && (details.motion === "job" || details.motion === "recruit")
      ? opportunityDetails(old.details).observedOn ?? asOf(old.updated) : asOf(row.updated);
    return { ...row, details: parse(S.Json, { ...details, observedOn: date }) };
  }
  return row;
}

// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
function refreshSearch(tables: Tables, product: string, input: typeof refresh.Type, at: number) {
  const old = tables.opportunities.get(input.id);
  const prior = opportunityDetails(old.details);
  requireThat(active(tables, product) && prior.motion === "recruit" && prior.role, "Refresh only an active watched recruiting search");
  const readings = watchReadings(tables, product, at);
  const selected = exactOpening(readings, input.refresh);
  requireThat(selected, "Choose a current matching opening digest from the latest complete watch");
  const binding = watchBinding(old.provenance);
  const cutoff = earlierDeadline(selected.applicationDeadline, earlierDeadline(prior.role.applicationDeadline, binding?.deadline));
  const role = { ...selected, ...(prior.role.through ? { through: prior.role.through } : {}), ...(cutoff ? { applicationDeadline: cutoff } : {}) };
  const details = { ...prior, role };
  const attempted = !!(prior.introduction || prior.interview || old.milestone) ||
    tables.actions.list().some(action => action.packet.opportunityId === old.id && (action.state.attempts > 0 || action.reservedAt !== undefined)) ||
    tables.qualifications.list().some(row => {
      if (row.id !== old.id) return false;
      const then = opportunityDetails(row.details);
      return row.stage !== "research" || (then.motion === "recruit" && (!!then.introduction || !!then.interview));
    });
  const same = (prior.role.board ? watchedId(product, prior.role) === watchedId(product, role) : !!binding) &&
    (!binding || boundPosting(role, binding)) && watchedOpportunity(tables, "recruit", role, old.campaign)?.id === old.id;
  const open = !!prior.role.open && (!prior.role.through || prior.role.through >= asOf(at)) && beforeApplicationDeadline(cutoff, at);
  const candidate = { ...old, details: parse(S.Json, details), evidence: input.evidence, updated: at,
    revision: (old.revision ?? 0) + 1, ready: false };
  delete candidate.provenance;
  const result = review(tables, product, candidate, at, undefined, false, readings);
  const current = watchBinding(result.provenance);
  const changed = roleKey(prior) !== roleKey(details) || binding?.termsHash !== current?.termsHash;
  requireThat(recruitingRefresh(old.stage === "research", attempted, same, !!current?.termsHash, open, changed),
    "Refresh only the same changed, open recruiting role before an introduction or release attempt");
  const row = save(tables, { ...candidate, provenance: result.provenance }, old, "recruiting posting refreshed " + input.refresh);
  const nextStep = "Requalify this search using the updated role, then draft and approve a new action.";
  return { row, review: { ...result, ready: false, gaps: [nextStep, ...result.gaps], nextStep } };
}

export function qualify(tables: Tables, product: string, value: unknown, at: number) {
  const data = parse(qualification, value);
  if ("refresh" in data) return refreshSearch(tables, product, data, at);
  const old = tables.opportunities.find(data.id);
  const { brief } = tables.products.get(product);
  const details = opportunityDetails(data.details);
  const motion = details.motion === "custom" ? details.target : details.motion;
  experimentFor(brief, data.campaign ?? old?.campaign);
  if (data.contactId) tables.contacts.get(data.contactId);
  const candidate = prepare(tables, {
    ...old, ...data, motion, stage: old?.stage ?? "research", updated: at,
    ready: false, revision: (old?.revision ?? 0) + 1, cents: old?.cents ?? 0,
  }, old, brief.target);
  const result = review(tables, product, candidate, at);
  const row = save(tables, { ...candidate, ready: result.ready, provenance: result.provenance }, old, "qualification reviewed");
  return { row, review: result };
}

function current(tables: Tables, product: string, row: Opportunity, at: number, assess?: ReturnType<typeof evidence>["assess"],
  outbound = false, readings?: ReturnType<typeof watchReadings>) {
  const assessment = review(tables, product, row, at, assess, outbound, readings);
  const unchanged = row.provenance && fingerprint(assessment.provenance) === fingerprint(row.provenance);
  if (assessment.ready && (!unchanged || !row.ready)) {
    const nextStep = "Requalify this opportunity against the current evidence.";
    return { ...assessment, ready: false, gaps: [nextStep, ...assessment.gaps], nextStep };
  }
  return assessment;
}

export function advance(tables: Tables, product: string, value: unknown, at: number) {
  const input = parse(progress, value);
  const { target } = tables.products.get(product).brief;
  const old = tables.opportunities.get(input.id);
  const { stage, cents = 0 } = input;
  let row = prepare(tables, {
    ...old, details: input.details ?? old.details, updated: at, evidence: input.evidence,
    stage, cents, revision: (old.revision ?? 0) + 1,
  }, old, target);
  const sample = fixture(tables, row);
  requireThat(cents === 0 || (!target && (stage === "won" || stage === "committed")), "Only realized amounts belong on closing milestones");
  const { assess } = evidence(tables, product);
  if (!sample || input.source) {
    const source = stageProof(tables, product, old, input, at);
    requireThat(assess({ id: "milestone", ...source }).supported, "Verify the exact milestone source");
    row = { ...row, milestone: source };
  }
  if (stage !== "lost") {
    if (!input.details) requireThat(current(tables, product, old, at, assess).ready, "Requalify before advancing");
    if (old.milestone) requireThat(assess({ id: "prior", ...parse(proof, old.milestone) }).supported, "Verify the prior milestone");
  }
  const result = review(tables, product, row, at, assess);
  requireThat(target ? targetStep(target, old.stage, stage, result.ready) :
    motionStage(old.motion, old.stage, stage, result.ready, cents), "Invalid or unsupported milestone");
  return save(tables, { ...row, ready: result.ready, provenance: result.provenance }, old, "milestone verified");
}

export function listOpportunities(tables: Tables, product: string, at: number) {
  const { assess } = evidence(tables, product);
  const { motion } = tables.products.get(product).brief;
  const readings = motion === "job" || motion === "recruit" ? watchReadings(tables, product, at) : undefined;
  return tables.opportunities.list().map(row => {
    const review = current(tables, product, row, at, assess, false, readings);
    return { ...row, ready: review.ready, review };
  });
}

// spec/engine/index.md, "Outreach needs current evidence and a ready, matched, open opportunity"
export function opportunityBinding(tables: Tables, product: string, input: Intent, at: number) {
  const { brief } = tables.products.get(product);
  const motion = brief.target?.id ?? brief.motion ?? "product";
  const audience = experimentFor(brief, input.campaign, input.channel);
  if (audience && input.contactId) {
    requireThat(tables.contacts.get(input.contactId).segment === audience.id, "Recipient segment does not match the campaign audience");
  }
  const direct = !!input.contactId || input.kind === "message" || input.kind === "reply";
  const row = input.opportunityId ? tables.opportunities.get(input.opportunityId) : undefined;
  const ready = row && current(tables, product, row, at, undefined, true).ready;
  const matched = row && !!input.contactId && row.motion === motion && row.contactId === input.contactId &&
    ((!audience && !row.campaign) || row.campaign === input.campaign);
  requireThat(qualifiedOutreach(motion, direct, !!row, !!ready, !!matched, !!row && terminal(row.stage, brief.target)),
    "Outreach requires a current, qualified opportunity for this contact");
  if (input.kind === "reply" && input.parent) {
    const parent = tables.actions.get(input.parent).packet;
    requireThat(parent.opportunityId === input.opportunityId, "Keep replies tied to the original opportunity");
    // spec/engine/index.md, "Count an owner export only on the confirmed conversation"
    requireThat(audienceMatch(parent.campaign, input.campaign, parent.channel === input.channel),
      "Keep replies tied to the original campaign and channel");
  }
  return row ? fingerprint(row) : undefined;
}
