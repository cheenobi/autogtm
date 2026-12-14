// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Honor prior opt-outs before importing contacts"
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { addPriorStop, priorStopDecision, priorStopsValid } from "../gen/engine.ts";
import { day, senderKeys } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, label, type Tables } from "./records.ts";

const route = S.Struct({ channel: S.Literals(["email", "sms", "whatsapp", "linkedin", "x", "instagram"]), target: label });
const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const decode = S.decodeUnknownOption(S.Struct({
  productId: id, simulated: S.Boolean, ownerMapped: S.Boolean, sourceSha256: digest,
  expectedRows: amount, routes: S.Array(route).check(S.isMaxLength(500)),
  reviewer: S.optionalKey(label), preview: S.optionalKey(digest),
}), { onExcessProperty: "error" });
const receipt = S.Struct({ batch: digest, reviewerHash: digest, routes: amount, added: amount, retained: amount });

function privateBatch(file: string) {
  try {
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      requireThat(stat.isFile() && stat.nlink === 1 && !(stat.mode & 0o077) && stat.size <= 1_000_000 &&
        (!process.getuid || stat.uid === process.getuid()), "Private file required");
      const decoded = decode(JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(readFileSync(fd))));
      if (decoded._tag === "Some") return decoded.value;
    } finally { closeSync(fd); }
  } catch {
    throw new Error("Use a private owner-only UTF-8 file of at most 1 MB for prior opt-outs");
  }
  throw new Error("Check the source digest, workspace mode, owner confirmation and up to 500 mapped opt-out routes");
}

function supported({ channel, target }: typeof route.Type) {
  if (/^[a-f0-9]{64}$/iu.test(target)) return false;
  switch (channel) {
    case "sms": case "whatsapp": return /^\+[1-9][0-9]{6,14}$/u.test(target);
    case "x": return /^@[a-z0-9_]{1,15}$/iu.test(target);
    case "instagram": return /^@[a-z0-9_][a-z0-9._]{0,29}$/iu.test(target) && !target.endsWith(".") && !target.includes("..");
    case "linkedin": return /^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$/iu.test(target);
    case "email": {
      const [local, domain] = target.split("@");
      if (!domain || local.length > 64 || local.includes("..") || local.startsWith(".") || local.endsWith(".")) return false;
      if (/^(?:googlemail|gmail)\.com$/iu.test(domain) && !local.split("+")[0].replaceAll(".", "")) return false;
      return /^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/iu.test(target) &&
        domain.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(part));
    }
  }
}

function selection(tables: Tables, routes: readonly (typeof route.Type)[]) {
  const requested = new Set<string>();
  const keys = new Set<string>();
  for (const { channel, target } of routes) {
    const candidates = senderKeys(channel, target).map(fingerprint);
    requested.add(candidates[0]);
    keys.add(candidates[0]);
    for (const key of candidates) if (tables.aliases.find(key) || tables.suppressed.find(key)) keys.add(key);
  }
  for (const key of keys) {
    const entry = tables.aliases.find(key);
    if (entry) for (const alias of entry.keys) keys.add(alias);
  }
  const writes = [...keys].filter(key => addPriorStop(true, !!tables.suppressed.find(key)));
  return { writes, counts: { routes:requested.size, added:writes.length, retained:keys.size - writes.length } };
}

export function suppressionImport(w: Workspace, productId: string, file: string) {
  const { reviewer, preview: submitted, ...request } = privateBatch(file);
  const { simulated, ownerMapped, expectedRows, routes } = request;
  const accepted = routes.filter(supported).length;
  const valid = priorStopsValid(ownerMapped, productId === request.productId, simulated === w.simulated,
    expectedRows, routes.length, accepted);
  requireThat(valid, accepted !== routes.length ? "Invalid prior opt-out route at row " + (routes.findIndex(row => !supported(row)) + 1) +
    ". Map a single supported route, never a source phone hash" : "Confirm owner mapping, product, mode and source row count");
  const batch = fingerprint(request);
  const reviewerHash = fingerprint(reviewer ?? "");
  const named = !!reviewer?.trim();
  return w.store.transaction(() => {
    const tables = w.tables(productId);
    tables.products.get(productId);
    const store = w.store.collection("workspace", "prior-stops", receipt);
    const at = w.now();
    const preview = fingerprint(["prior-stops", batch, w.store.verify().head, Math.floor(at / day)]);
    const previous = submitted && store.find(submitted);
    const replay = !!previous && previous.batch === batch && previous.reviewerHash === reviewerHash;
    const decision = priorStopDecision(valid, !!submitted, named, submitted === preview, replay);
    requireThat(decision !== "hold" && (reviewer === undefined || named),
      "Confirm owner mapping, product, mode and source row count. Supply a fresh exact preview and reviewer together");
    const base = { productId, simulated, workspaceWide:true, rows:routes.length };
    if (decision === "replay" && previous) {
      const { routes: unique, added, retained } = previous;
      return { ...base, routes:unique, added, retained, committed:true, replayed:true };
    }
    const { writes, counts } = selection(tables, routes);
    if (decision === "preview") return { ...base, ...counts, committed:false, preview };
    requireThat(decision === "commit", "Review the private source again");
    for (const key of writes) tables.suppressed.put(key, { at, reason:"imported" }, at, "prior opt-out");
    if (writes.length) {
      store.put(preview, { batch, reviewerHash, ...counts }, at, "prior opt-out receipt");
      w.purge(at);
    }
    return { ...base, ...counts, committed:true, replayed:false };
  });
}
