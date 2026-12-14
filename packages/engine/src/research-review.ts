// spec/engine/index.md, "Story: Research markets and search visibility"
import { Schema as S } from "effect";
import { researchClaimChange, researchDraftAffected, researchReviewBlocked } from "../gen/engine.ts";
import { campaignDraftId, currentResearch, queue, usableRead } from "./agents.ts";
import { active } from "./authority.ts";
import { links } from "./contacts.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { id, researchUrl, text, type Tables } from "./records.ts";
import { publicUrl } from "./research.ts";

type Capture = ReturnType<Tables["captures"]["get"]>;
const selection = S.decodeUnknownOption(S.Struct({ url: S.optionalKey(researchUrl) }), { onExcessProperty: "error" });
const citation = S.decodeUnknownOption(S.fromJsonString(S.Struct({
  taskId: id, revision: id, sources: S.NonEmptyArray(S.Struct({ url: text, claimDigest: id })),
})));
const sensitive = /(?:\?|%3f)(?=\S)|[@<>]|\p{Cc}|\p{Cf}|%40|(?:\d[\s().+-]*){8}|password|bearer\s|(?:secret|token|api[ _-]?key|credential|authorization)\b|(?:sk-|gh[pousr]_|xox[baprs]-)[\w-]{12,}/iu;

function claim(value: string) {
  const withheld = sensitive.test(value.normalize("NFKC")) || links(value).length > 0;
  return { digest: fingerprint(value), text: withheld ? null : value };
}

function display(raw?: string | null) {
  const url = raw && publicUrl(raw);
  if (!url || sensitive.test(decodeURIComponent(url.pathname).normalize("NFKC"))) return null;
  url.search = "";
  return url.href;
}

function capture(row: Capture) {
  return {
    origin: row.origin ?? "unknown", at: row.at, digest: row.supersededBy ?? fingerprint(row),
    requestedUrl: display(row.requestedUrl), finalUrl: display(row.finalUrl),
    requestedDigest: row.requestedUrl ? fingerprint(row.requestedUrl) : null,
    finalDigest: row.finalUrl ? fingerprint(row.finalUrl) : null,
  };
}

function changes(url: string, history: Capture[]) {
  const preceding = new Map<Capture["origin"], string[]>();
  return history.map(row => {
    const before = preceding.get(row.origin) ?? [];
    const redirected = row.url !== url;
    const available = !redirected && usableRead(row);
    const after = available ? row.facts : [];
    const facts = [...new Set([...before, ...after])];
    const change = (kind: string) => facts.filter(fact =>
      researchClaimChange(before.includes(fact), after.includes(fact), available, redirected) === kind).map(claim);
    preceding.set(row.origin, after);
    return {
      ...capture(row), redirected, available,
      addedClaims: change("added"), removedClaims: change("removed"), unverifiedClaims: change("unverified"),
    };
  });
}

// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
function campaignImpact(tables: Tables, productId: string, at: number, selected: Set<string>) {
  const { tasks } = queue(tables, productId, at);
  const revisions = new Map(tasks.map(task => [task.id, task.revision]));
  const missing = new Map<string, Set<string>>();
  const provenance = tasks.flatMap(task => {
    const unsupported = new Set(task.dependsOn.flatMap(key => [...(missing.get(key) ?? [])]));
    missing.set(task.id, unsupported);
    return task.provenance.flatMap(source => {
      const url = publicUrl(source.url)?.href;
      if (!url || !selected.has(url)) return [];
      if (!source.supported) unsupported.add(url);
      return [{ url, proof: {
        taskId: task.id, observedOn: source.observedOn, claimDigest: fingerprint(source.claim),
        origin: source.origin, supported: source.supported,
        capture: "capture" in source ? source.capture ?? null : null, digest: "digest" in source ? source.digest ?? null : null,
      } }];
    });
  });
  const counts = new Map<string, number>();
  let affectedDraftCount = 0;
  for (const { packet, state, erased } of tables.actions.list()) {
    if (erased || !packet.contactId || packet.id !== campaignDraftId(productId, packet.campaign, packet.contactId, packet.replaces)) continue;
    const parsed = citation(packet.source);
    if (parsed._tag !== "Some") continue;
    const { taskId, revision, sources } = parsed.value;
    const related = new Set(missing.get(taskId));
    for (const source of sources) {
      const url = publicUrl(source.url)?.href;
      if (url && selected.has(url)) related.add(url);
    }
    if (!researchDraftAffected(state.phase, related.size > 0, revisions.get(taskId) === revision)) continue;
    affectedDraftCount++;
    for (const url of related) counts.set(url, (counts.get(url) ?? 0) + 1);
  }
  return { counts, affectedDraftCount, provenance };
}

export function researchReview(tables: Tables, productId: string, value: unknown, at: number) {
  const parsed = selection(value);
  requireThat(parsed._tag === "Some", "Supply only an optional research URL");
  const url = parsed.value.url;
  const selected = url && publicUrl(url)?.href;
  requireThat(url === undefined || selected, "Expected a public HTTPS source");
  const history = tables.captures.list();
  const { pages, simulated, unverified } = currentResearch(tables, history);
  const rows = [...pages, ...unverified].filter(row => !selected || row.url === selected);
  requireThat(!selected || rows.length, "Unknown research source for this product");
  const scope = new Set(rows.map(row => row.url));
  const byUrl = new Map<string, Capture[]>();
  for (const entry of history) {
    for (const key of new Set([entry.url, ...(entry.redirectedFrom ?? [])])) {
      if (!scope.has(key)) continue;
      const captures = byUrl.get(key) ?? [];
      captures.push(entry);
      byUrl.set(key, captures);
    }
  }
  const impact = campaignImpact(tables, productId, at, scope);
  const sources = rows.map(row => {
    const verified = pages.includes(row) && usableRead(row);
    const affectedDraftCount = impact.counts.get(row.url) ?? 0;
    const provenance = impact.provenance.filter(item => item.url === row.url).map(item => item.proof);
    return {
      url: display(row.url), sourceDigest: fingerprint(row.url), ...capture(row),
      status: row.supersededBy ? "redirected" : verified ? "current" : row.usable ? "unverified" : "unavailable",
      activeClaims: verified ? row.facts.map(claim) : [], history: changes(row.url, byUrl.get(row.url) ?? []),
      provenance, affectedDraftCount,
      blocked: researchReviewBlocked(verified, provenance.some(item => !item.supported), affectedDraftCount),
    };
  });
  return {
    productId, simulated, operationsPaused: !active(tables, productId), sources,
    affectedDraftCount: impact.affectedDraftCount, blocked: sources.some(source => source.blocked),
  };
}
