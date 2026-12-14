import { Schema as S } from "effect";
import { aliasSuppressed, contactReview, eligiblePermission, employerCheckable, freshObservation, eligibleLead, fitCurrent, fitDecision, fitPoints, humanReply, mayOwn, messageFit, observedOrigin, permittedRoute, researchProvenance, researchRenewed, suppress, touchAllowed } from "../gen/engine.ts";
import { craigslistOutboundAllowed, effectiveGmailDailyCap, canDispatchLocalGmail, shouldSuppressFromGmailPoll } from "../gen/engine__marketingPolicy.ts";
import { classifyReply } from "./inbound.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { id, label, permissionScope, prospect, replyInput, type Action, type Contact, type Tables } from "./records.ts";
import { publicUrl, restrictedResearchHost } from "./research.ts";
import { currentBrief, revisionHash } from "./revisions.ts";
import { parseSource } from "./strategy.ts";

export function links(value:string) {
  return value.normalize("NFKC").replaceAll(/\p{Cf}/gu, "").match(/(?:https?:\/\/|www\.|record:)[^\s<>"']+|(?<![@\w.-])(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,63}(?:\/[^\s<>"']*)?/giu) ?? [];
}

export const day = 86_400_000;
const postal = new Set(["email", "sales", "vc", "press", "partners", "creators", "podcast", "referral"]);
const noSolicitation = new Set(["linkedin", "instagram", "telegram", "whatsapp", "sms", "x", "discord", "slack"]);
const messaging = new Set([...postal, ...noSolicitation, "facebook", "threads", "bluesky", "youtube", "reddit",
  "pinterest", "mastodon", "github", "newsletter", "community", "producthunt", "tiktok"]);
const address = /^[^\s@,;<>]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

// spec/engine/marketingPolicy.md, "Story: Budget agents, models and contacts"
export function restrictedLine(tables: Tables) {
  return tables.accounts.list().some(account => messaging.has(account.channel) && (account.suspended || account.takeover));
}

function priorKey(channel: string, raw: string): string {
  let value = raw.trim().normalize("NFKC").toLowerCase();
  const header = /^[^<>,;]*<([^<>]+)>$/.exec(value);
  if (header && address.test(header[1])) value = header[1];
  if (address.test(value)) {
    value = value.replace(/@googlemail\.com$/, "@gmail.com");
    const [local, domain] = value.split("@");
    return "email:" + (domain === "gmail.com" ? local.split("+")[0].replaceAll(".", "") + "@" + domain : value);
  }
  if (channel === "sms" || channel === "whatsapp") return "phone:" + value.replace(/\D/g, "");
  const link = URL.parse(value);
  if (link) value = link.hostname.replace(/^www\./, "").replace(/^twitter\.com$/, "x.com") + link.pathname.replace(/\/+$/, "");
  return channel + ":" + value.replace(/^@/, "").replace(/^(?:x\.com|instagram\.com|linkedin\.com\/in)\//, "");
}

function linkedinSlug(raw: string) {
  const value = raw.trim().normalize("NFKC").toLowerCase();
  const url = URL.parse(/^(?:[\w-]+\.)?linkedin\.com\.?\//.test(value) ? "https://" + value : value);
  let part = value.replace(/^(?:urn:li:person:|linkedin:)/, "");
  if (url && /^https?:$/.test(url.protocol)) {
    if (url.username || url.password || !/^(?:[\w-]+\.)?linkedin\.com\.?$/.test(url.hostname)) return;
    part = /^\/in\/([^/]+)/.exec(url.pathname)?.[1] ?? "";
  }
  try {
    const slug = decodeURIComponent(part).normalize("NFKC").trim().toLowerCase().replace(/^@+/, "");
    if (/^[\p{L}\p{M}\p{N}._-]+$/u.test(slug)) return slug;
  } catch { return; }
}

// spec/engine/index.md, "Story: Freeze and isolate products"
export function senderKeys(channel: string, sender: string): string[] {
  const prior = priorKey(channel, sender);
  const slug = channel.toLowerCase() === "linkedin" && linkedinSlug(sender);
  if (!slug) return [prior];
  const encoded = encodeURIComponent(slug);
  return [...new Set(["linkedin:" + slug, prior, priorKey("linkedin", "urn:li:person:" + slug),
    "linkedin:" + encoded, "linkedin:" + encoded.toLowerCase()])];
}

export function canonical(channel: string, raw: string): string {
  return senderKeys(channel, raw)[0];
}

// spec/engine/index.md, "Story: Freeze and isolate products"
export function ownsSender(tables: Tables, account: ReturnType<Tables["accounts"]["get"]>) {
  const identities = senderKeys(account.channel, account.sender);
  const original = priorKey(account.channel, account.sender);
  let owned = false;
  for (const route of identities) {
    const owner = tables.senders.find(fingerprint(route));
    if (!owner) continue;
    if (!mayOwn(true, owner.productId === account.productId, owner.accountId === account.id)) return false;
    if (route === identities[0] || route === original) owned = true;
  }
  return owned;
}

export function routes(profiles: Record<string, string>) {
  return Object.entries(profiles).map(([channel, value]) => fingerprint(canonical(channel, value)));
}

function linkedKeys(tables: Tables, profiles: Record<string, string>) {
  const keys = new Set<string>();
  for (const [channel, value] of Object.entries(profiles)) {
    const ids = senderKeys(channel, value).map(fingerprint);
    keys.add(ids[0]);
    for (const key of ids) {
      const prior = tables.aliases.find(key);
      if (prior) for (const linked of prior.keys) keys.add(linked);
      else if (tables.suppressed.find(key)) keys.add(key);
    }
  }
  return keys;
}

export function isSuppressed(tables: Tables, profiles: Record<string, string>) {
  return Object.entries(profiles).some(([channel, value]) =>
    senderKeys(channel, value).some(route => tables.suppressed.find(fingerprint(route))));
}

// spec/engine/index.md, "Story: Freeze and isolate products"
export function linkAliases(tables: Tables, profiles: Record<string, string>, at: number, reason?: string) {
  const keys = [...linkedKeys(tables, profiles)].sort();
  const prior = keys.map(key => tables.suppressed.find(key)).find(Boolean);
  for (const key of keys) {
    const before = tables.aliases.find(key);
    if (!before || before.keys.length !== keys.length) tables.aliases.put(key, { keys }, at, "link recipient routes");
    if (aliasSuppressed(!!tables.suppressed.find(key), keys.includes(key), !!reason || !!prior)) {
      tables.suppressed.put(key, { at, reason:reason ?? prior?.reason ?? "restricted" }, at, "contact fence");
    }
  }
}

export function block(tables: Tables, profiles: Record<string, string>, at: number, reason: string) {
  linkAliases(tables, profiles, at, reason);
}

export function sourceUrl(value: string) {
  const url = URL.parse(value);
  requireThat(url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password, "Expected an evidence URL without credentials");
  return url;
}

// spec/engine/index.md, "Story: Qualify companies and introductions"
const craigslist = /(?:^|[\s.@/])craigslist\.(?:org|com|(?:com?\.)?[a-z]{2})\.*(?=[/:?#\s>]|$)/i;
function restricted(value: string) {
  const raw = value.normalize("NFKC").replaceAll(/\p{Cf}/gu, "");
  return craigslist.test(raw) || craigslist.test(URL.parse(raw)?.hostname ?? "");
}

function checkSources(sources: readonly string[], profiles: Record<string, string>) {
  requireThat(craigslistOutboundAllowed([...sources, ...Object.values(profiles)].some(restricted), true), "Research-only source");
}

export function matchingContact(tables: Tables, profiles: Record<string, string>) {
  const keys = new Set(routes(profiles));
  return tables.contacts.list().find(row => routes(row.profiles).some(key => keys.has(key)));
}

// spec/engine/index.md, "Import a reviewed list of professional contacts"
export const employerDomain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/iu;
export const domainRules = (rules?: readonly string[]) =>
  !!rules?.some(value => employerDomain.test(value.normalize("NFKC").trim().replace(/^@/u,"")));

export function excluded(tables: Tables, productId:string,
  data:Pick<typeof prospect.Type, "company"|"name"|"profiles"> &
    Partial<Pick<Contact,"segment"|"industry"|"title"|"csvOrigin">> & {domain?:string}) {
  const { exclusions } = tables.products.get(productId).brief;
  if (!exclusions?.length) return false;
  const fold = (value:string) => value.trim().normalize("NFKC").toLowerCase();
  const employer = data.csvOrigin ? data.csvOrigin.employerDomain : data.domain;
  if (!employerCheckable(!!data.csvOrigin, !!employer, domainRules(exclusions))) return true;
  const fields = [data.company, data.name, data.segment, data.industry, data.title, employer, ...Object.values(data.profiles)].map(v => v && fold(v));
  const domains = Object.values(data.profiles).flatMap(value => {
    if (address.test(value)) return [fold(value.split("@")[1])];
    const url = URL.parse(value);
    return url && /^https?:$/.test(url.protocol) ? [fold(url.hostname)] : [];
  });
  if (employer) domains.push(fold(employer));
  const linkedin = data.profiles.linkedin && linkedinSlug(data.profiles.linkedin);
  return exclusions.some(value => {
    const rule = fold(value);
    const domain = rule.replace(/^@/, "");
    return fields.includes(rule) || (!!linkedin && linkedinSlug(rule) === linkedin) ||
      domains.some(name => name === domain || name.endsWith("." + domain));
  });
}

// spec/engine/index.md, "Story: Qualify companies and introductions"
function validateContact(tables: Tables, productId: string, input: unknown, at: number) {
  const data = parse(prospect, input);
  requireThat(!excluded(tables,productId,data), "Excluded by brief");
  requireThat(data.sources.length && Object.keys(data.profiles).length, "Provide a source and a route");
  for (const source of data.sources) sourceUrl(source);
  if (data.profiles.email) requireThat(address.test(data.profiles.email), "Invalid single email route");
  for (const channel of ["sms", "whatsapp"]) {
    if (data.profiles[channel]) requireThat(/^\+[1-9]\d{6,14}$/.test(data.profiles[channel]), "Use a confirmed international number");
  }
  new Intl.DateTimeFormat("en-US", { timeZone: data.timeZone }).format(at);
  if (data.basis !== "research") requireThat(data.permission, "Document the contact basis");
  if (data.basis === "intro") requireThat(data.introduction, "Document the introduction");
  if (data.scope) {
    requireThat(data.basis !== "research" && data.permission, "Review the permission first");
    const destination = data.profiles[data.scope.channel] ?? (postal.has(data.scope.channel) ? data.profiles.email : undefined);
    requireThat(destination && (data.scope.expiresAt === undefined || data.scope.expiresAt > at), "Verify permission route and validity");
  }
  const fit = data.fit;
  const score = fitPoints(fit.audience, fit.market, fit.stage, fit.size, !!data.introduction, new Set(data.sources).size);
  return { data, score };
}

export function addContact(tables: Tables, productId: string, input: unknown, at: number) {
  const { data, score } = validateContact(tables,productId,input,at);
  requireThat(!tables.contacts.find(data.id) && !matchingContact(tables, data.profiles), "Existing identity. Review and link aliases first");
  linkAliases(tables, data.profiles, at, data.minor || data.banned ? "restricted" : undefined);
  return tables.contacts.put(data.id, { ...data, score, stage: "research", cents: 0, updated: at }, at, "sourced");
}

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
export const fitClaim = "Private professional fit review. ";
const fitRequest = S.Struct({
  operation:S.Literal("fit"), id, adultConfirmed:S.Literal(true), fit:prospect.fields.fit,
  source:S.Struct({ url:label, observedOn:label }), reviewer:S.optionalKey(label), preview:S.optionalKey(id),
});

function supportedFit(tables: Tables, key: string, sequence: number) {
  const entry = tables.attestations.find(key);
  if (!entry || !sequence || tables.evidenceSequence("attestation", key) !== sequence) return false;
  if (entry.url.startsWith("record:")) return true;
  const page = publicUrl(entry.url);
  if (!page) return false;
  const latest = tables.research.find(fingerprint(page.href));
  if (!latest) return true;
  const capture = tables.evidenceSequence("capture", fingerprint(latest));
  return latest.usable && !latest.error && !latest.supersededBy && researchRenewed(capture, sequence) &&
    observedOrigin(tables.mode.get("clock").simulated, latest.origin ?? "unknown") &&
    researchProvenance(latest.origin ?? "unknown", latest.requestedUrl === (latest.redirectedFrom?.[0] ?? latest.url), latest.finalUrl === latest.url) &&
    new Date(latest.at).toISOString().slice(0,10) <= entry.observedOn;
}

const freshFit = (observedOn: string, at: number) => freshObservation(Date.parse(observedOn), at, 30 * day);

export function currentFit(tables: Tables, productId: string, row: Contact, at: number) {
  const review = row.fitReview;
  return fitCurrent(row.fit.audience, row.fit.market, !!review,
    !!review && currentBrief(tables.products.get(productId),review.briefHash),
    !!review && supportedFit(tables, review.evidence, review.sequence), !!review && freshFit(review.observedOn, at));
}

export function fitBinding(row?: Contact): Pick<Action["packet"], "fitHash"> {
  return row?.fitReview ? { fitHash:row.fitReview.preview } : {};
}

// spec/engine/index.md, "Story: Qualify companies and introductions"
function reviewFit(tables: Tables, productId: string, value: unknown, at: number) {
  const { id:key, fit, source, reviewer, preview:expected } = parse(fitRequest, value);
  requireThat(!!reviewer === !!expected, "Supply the exact fit preview and reviewer together");
  const row = tables.contacts.get(key);
  const { brief, revision, paused } = tables.products.get(productId);
  const operating = !paused && !tables.control.find("lockdown")?.locked;
  const eligible = !row.banned && !row.minor && !isSuppressed(tables,row.profiles) && !excluded(tables,productId,row);
  requireThat(operating && eligible, "Paused, suppressed or restricted contact fit review");
  requireThat(!fit.audience || !brief.audiences || brief.audiences.some(item => item.id === row.segment),
    "Select a contact in a configured audience");
  const { url, observedOn } = source;
  checkSources([...row.sources,url],row.profiles);
  const page = publicUrl(url);
  requireThat((url.startsWith("record:") && brief.evidence?.includes(url)) ||
    (page && !restrictedResearchHost(page.hostname) && !/[?#@]/u.test(url) && row.sources.includes(url)),
  "Use this contact's public professional source or an approved brief record");
  const briefHash = revisionHash(brief, revision);
  const decision = fingerprint([productId, briefHash, tables.mode.get("clock").simulated, row,
    tables.evidenceSequence("permission", key), fit, source]);
  const support = (flag:boolean) => flag ? "supported" : "unconfirmed";
  const claim = fitClaim + "Audience " + support(fit.audience) + ", market " + support(fit.market) +
    ", stage " + support(fit.stage) + ", size " + support(fit.size) + ". Decision " + decision + ".";
  const required = { ...source, claim };
  parseSource({ id:"fit", ...required }, { recordRefs:brief.evidence });
  requireThat(freshFit(observedOn, at), "Fit evidence must be from the last 30 UTC dates");
  const evidence = fingerprint([url, observedOn, claim]);
  const sequence = tables.evidenceSequence("attestation", evidence);
  const supported = supportedFit(tables, evidence, sequence);
  const pending = tables.actions.list().filter(action => action.packet.contactId === key &&
    !["Confirmed","Cancelled"].includes(action.state.phase));
  const inFlight = pending.some(action => counted(action));
  const affected = pending.filter(action => action.packet.kind === "message");
  const score = fitPoints(fit.audience, fit.market, fit.stage, fit.size, !!row.introduction, new Set(row.sources).size);
  const canCommit = fitDecision(true, true, supported, operating, eligible, inFlight);
  const preview = canCommit ? fingerprint({ decision, score, evidence, sequence,
    affected:affected.map(action => [action.fingerprint,action.state.phase]) }) : null;
  const result = { operation:"fit", preview, required, supported, inFlight, canCommit, heldMessages:affected.length,
    previous:{fit:row.fit,score:row.score}, proposed:{fit,score}, permissionChanged:false };
  if (!reviewer) return { ...result, committed:false };
  requireThat(preview && fitDecision(expected === preview, !!reviewer, supported, operating, eligible, inFlight),
    "Stale fit review, missing exact attestation or outstanding delivery");
  const fitReview = { preview, reviewerHash:fingerprint(reviewer), at, briefHash, evidence, sequence, observedOn };
  tables.contacts.put(key, { ...row, fit, score, fitReview, updated:at }, at, "operator reviewed professional fit");
  return { ...result, committed:true };
}

// spec/engine/index.md, "Story: Qualify companies and introductions"
export function reviewContact(tables: Tables, productId: string, input: unknown, at: number) {
  if (input && typeof input === "object" && "operation" in input) return reviewFit(tables, productId, input, at);
  const { id:key, source, reviewer, preview:expected, profiles:extra, ...review } = parse(S.Struct({
    id, source:label, permission:label, basis:S.Literals(["business","intro","consent"]), introduction:S.optionalKey(label),
    profiles:S.optionalKey(prospect.fields.profiles), reviewer:S.optionalKey(label), preview:S.optionalKey(id),
    adultConfirmed:S.Literal(true), scope:S.optionalKey(permissionScope),
  }),input);
  const row = tables.contacts.get(key);
  requireThat(!!reviewer === !!expected, "To commit, provide reviewer and the exact preview fingerprint together");
  const profiles = { ...row.profiles, ...extra };
  requireThat(Object.entries(row.profiles).every(([name,value]) => profiles[name] === value), "Preserve existing routes");
  requireThat(!row.minor && !row.banned && !isSuppressed(tables,profiles), "Suppressed or restricted contact");
  checkSources([source, ...row.sources], profiles);
  // spec/engine/index.md, "Keep professional research separate from permission"
  const { brief, revision, paused } = tables.products.get(productId);
  requireThat(!tables.control.find("lockdown")?.locked && !paused, "Review paused");
  requireThat(!excluded(tables,productId,row), "Excluded by brief");
  const hashes = linkedKeys(tables, profiles);
  for (const other of tables.contacts.list()) {
    requireThat(other.id === key || !routes(other.profiles).some(route => hashes.has(route)), "Route belongs to another contact");
  }
  const pending = tables.actions.list().some(a => a.packet.contactId === key && !["Confirmed","Cancelled"].includes(a.state.phase));
  requireThat(!row.scope || review.scope, "Reconfirm the route and restrictions for this contact");
  const original = { ...S.decodeUnknownSync(prospect)(row) };
  delete original.introduction;
  delete original.scope;
  const { data, score } = validateContact(tables,productId,{
    ...original, profiles, basis:review.basis, permission:review.permission,
    ...(review.introduction ? {introduction:review.introduction} : {}), ...(review.scope ? {scope:review.scope} : {}),
    sources:[...new Set([...row.sources,source])],
  },at);
  requireThat(review.basis !== "intro" || review.introduction, "Review a current introduction");
  const preview = fingerprint({ productId, briefHash:revisionHash(brief,revision), row, data, score, pending });
  if (!reviewer) return { preview, contact:data, pending, committed:false };
  requireThat(contactReview(expected === preview, !!reviewer, isSuppressed(tables,profiles), !!data.permission, pending),
    "Stale approval or outstanding contact action");
  linkAliases(tables,profiles,at);
  const updated = { ...row, ...data, score, updated:at };
  if (!review.introduction) delete updated.introduction;
  if (!review.scope) delete updated.scope;
  const contact = tables.contacts.put(key, updated, at, "operator verified permission");
  tables.permissions.put(key,{contactId:key, reviewer, digest:preview, at},at,"permission reviewed");
  return { preview, contact, committed:true };
}

export function targetFor(contact: Contact, channel: string): string {
  const route = contact.profiles[channel] ?? (postal.has(channel) ? contact.profiles.email : undefined);
  requireThat(route && (!postal.has(channel) || address.test(route)), "No matching contact route");
  return route;
}

// spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
export function checkPermission(tables: Tables, productId:string, contact: Contact, channel: string, campaign: string, at:number,
  packet?: Pick<Action["packet"], "kind"|"fitHash">) {
  checkSources(contact.sources, contact.profiles);
  const denied = excluded(tables,productId,contact);
  const approval = tables.permissions.find(contact.id);
  requireThat(eligiblePermission(tables.mode.get("clock").simulated, !!approval && approval.contactId === contact.id, denied),
    denied ? "Excluded by brief" : "Review contact permission before live outreach");
  const routes = Object.keys(contact.profiles).filter(name => name !== "apollo");
  const approvedChannel = contact.scope?.channel ?? (contact.profiles.email ? "email" : routes.length === 1 ? routes[0] : undefined);
  const match = approvedChannel === channel || (approvedChannel === "email" && postal.has(channel) &&
    !contact.profiles[channel] && !!contact.profiles.email);
  const purpose = contact.scope?.campaign;
  const active = contact.basis !== "research" && !!contact.permission && (contact.scope?.expiresAt === undefined || contact.scope.expiresAt > at);
  requireThat(permittedRoute(match, purpose === undefined || purpose === campaign, active,
    channel === "sms" || channel === "whatsapp", contact.basis === "consent"), "Recipient lacks permission for this route and purpose");
  if (packet?.kind === "message") {
    if (contact.csvOrigin) requireThat(!contact.minor && !contact.banned && !isSuppressed(tables,contact.profiles),
      "Suppressed or restricted contact");
    requireThat(messageFit(!!contact.csvOrigin, !!contact.fitReview, packet.fitHash === contact.fitReview?.preview,
      currentFit(tables, productId, contact, at)), "Contact fit missing, changed or expired. Review fit and prepare a new draft");
  }
}

export function counted(row: Action) {
  return ["Reserved", "Uncertain", "Confirmed"].includes(row.state.phase);
}

// spec/engine/index.md, "Story: Measure acquisition"
export function measurementRecipient(tables: Tables, productId: string, contactId: string, campaign: string, audience: string | null, at: number) {
  const contact = tables.contacts.get(contactId);
  checkPermission(tables, productId, contact, "email", campaign, at);
  requireThat(contact.basis === "consent" && !contact.banned && !contact.minor && !isSuppressed(tables, contact.profiles) &&
    (!audience || audience === contact.segment), "Tracking requires an opted-in recipient in this audience");
  return fingerprint([contactId, targetFor(contact, "email"), contact.permission, contact.scope]);
}

export function checkRecipient(tables: Tables, action: Action, at: number, used: number, cap: number, simulated = false) {
  const { packet } = action;
  if (!packet.contactId) return;
  const contact = tables.contacts.get(packet.contactId);
  const account = tables.accounts.get(packet.accountId);
  const product = tables.products.get(packet.productId);
  const blocked = isSuppressed(tables, contact.profiles);
  const cold = contact.basis === "business";
  checkPermission(tables,packet.productId,contact,packet.channel,packet.campaign,at,packet);
  requireThat(eligibleLead(contact.sources.length, contact.basis !== "research" && !!contact.permission,
    targetFor(contact, packet.channel) === packet.target,
    [...contact.sources, ...Object.values(contact.profiles), packet.source].some(restricted), blocked),
  "Recipient lacks permission, is suppressed, or came from a research-only source");
  if (contact.role === "investor" || packet.channel === "vc" || product.brief.motion === "fundraise") {
    requireThat(contact.basis === "intro" && contact.introduction, "Investor contact needs a reviewed introduction");
  }
  requireThat(!(cold && noSolicitation.has(packet.channel)), "This channel requires an invitation");
  const keys = linkedKeys(tables, contact.profiles);
  const history = tables.contactTouches(other => !!other.packet.contactId && counted(other) &&
    (other.packet.productId !== packet.productId || other.packet.id !== packet.id) &&
    keys.has(fingerprint(canonical(other.packet.channel,other.packet.target))));
  const last = history.reduce((latest,touch) => Math.max(latest,touch.reservedAt),0);
  const local = new Intl.DateTimeFormat("en-GB", { timeZone: contact.timeZone, hour: "2-digit", hourCycle: "h23" });
  const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: contact.timeZone });
  requireThat(touchAllowed(blocked, contact.banned, contact.minor, product.paused, cold, Number(local.format(at)),
    Math.floor((at - last) / day), history.filter(row => at - row.reservedAt < 30 * day).length,
    history.filter(row => !row.answered).length,
    history.filter(row => localDay.format(row.reservedAt) === localDay.format(at)).length,
    used, cap, account.risk, (account.linkFree || cold) && links((packet.subject ?? "") + " " + packet.body).length > 0, account.suspended),
  "Contact safety, cooldown, local time or outreach cap blocks this action");
  if (postal.has(packet.channel)) {
    const gmailCap = effectiveGmailDailyCap(account.warmupDay, cap);
    const settings = account.mail;
    const allowlisted = !!settings?.allowlist.some(value => canonical("email", value) === canonical("email", packet.target));
    const configured = !!settings?.configured && freshObservation(settings.verifiedAt, at, day);
    const leakFree = !/(?:-----BEGIN .*PRIVATE KEY-----|(?:password|api[_ -]?key|authorization|access[_ -]?token)\s*[:=]|(?:sk-|gh[pousr]_|xox[baprs]-)[a-z0-9_-]{14,})/i.test((packet.subject ?? "") + "\n" + packet.body);
    requireThat(address.test(account.sender) && canonical("email", packet.target) !== canonical("email", account.sender)
      && canDispatchLocalGmail(true, simulated || !!settings?.enabled, simulated || configured, account.takeover,
        true, simulated || allowlisted, !blocked, leakFree, used, gmailCap),
    "Sender identity or Gmail warm-up refused");
    requireThat(account.postalAddress && packet.body.includes(account.postalAddress) && /unsubscribe|opt out|reply stop/i.test(packet.body),
      "Outreach needs postal address and opt-out instructions");
  }
}

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
export function receive(tables: Tables, input: unknown, at: number) {
  const message = parse(replyInput, input);
  const action = tables.actions.get(message.actionId);
  const { packet } = action;
  requireThat(!action.erased && packet.contactId && counted(action), "Unknown or unconfirmed direct thread");
  const sender = canonical(packet.channel, message.from);
  requireThat(sender !== canonical(packet.channel, packet.sender), "Reply sender mismatch");
  const tracked = sender === canonical(packet.channel, packet.target);
  const contact = tables.contacts.get(packet.contactId);
  const mail = postal.has(packet.channel);
  const type = classifyReply({ text: message.body, channel: mail ? "email" : packet.channel, ...message });
  const bulk = Object.entries(message.headers ?? {}).some(([k,v]) =>
    /^list-id$|^list-unsubscribe$/i.test(k) || (/^precedence$/i.test(k) && /bulk|list|junk/i.test(v)));
  const stopped = suppress(type) && (!mail || shouldSuppressFromGmailPoll(type === "bounce", false, bulk, true, true, type === "minor"));
  requireThat((tracked && action.state.phase === "Confirmed") || stopped, "Reply sender mismatch or unresolved delivery");
  const prior = tables.replies.find(message.id);
  const digest = fingerprint(message);
  if (prior) {
    requireThat(digest === prior.digest, "Conflicting reply ID");
    return prior;
  }
  if (!tracked || action.state.phase !== "Confirmed") {
    const keys = linkedKeys(tables, contact.profiles);
    const known = senderKeys(packet.channel, message.from).some(route => keys.has(fingerprint(route)));
    if (tracked || known) block(tables, contact.profiles, at, type);
    else block(tables, { [packet.channel]:message.from }, at, type);
    return tables.replies.put(message.id, {id:message.id,actionId:message.actionId,type,human:false,at,digest,
      review:true, matched:tracked || known, nextStep:"Verify the sender and thread. Keep the sender suppressed."},at,"suppression held for review");
  }
  if (stopped) block(tables, contact.profiles, at, type);
  const nextStep = stopped ? "Suppress all contact routes" : type === "positive" ? "Review and schedule a conversation"
    : type === "objection" ? "Route the objection to a person" : "Review before following up";
  return tables.replies.put(message.id, { id: message.id, actionId: message.actionId, type,
    human: humanReply(type) && !bulk, at, digest, nextStep }, at, "inbound");
}

export function stopContact(tables: Tables, input: unknown, at: number) {
  const { contactId, reason } = parse(S.Struct({ contactId: id, reason: label }), input);
  const row = tables.contacts.get(contactId);
  block(tables, row.profiles, at, reason);
  for (const action of tables.actions.list()) {
    const packet = action.packet;
    if (packet.contactId === contactId && counted(action) && !tables.optouts.find(packet.id)) {
      tables.optouts.put(packet.id, { actionId:packet.id, at }, at, "operator recorded opt-out");
    }
  }
  return { contactId, suppressed: true };
}
