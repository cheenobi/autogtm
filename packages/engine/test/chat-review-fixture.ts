// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare campaign drafts"
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { Schema as S } from "effect";
import type { Workspace } from "../src/engine.ts";
import { planLaunch } from "../src/strategy.ts";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function signer() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const config = {
    resource: "https://gtm.example/mcp", issuer: "https://identity.example/tenant", subject: "operator-1",
    clientId: "chatgpt-private", keyId: "review-key", publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
  function issue(scope: string) {
    const now = Math.floor(Date.now() / 1000);
    const payload = encode({ alg: "RS256", typ: "at+jwt", kid: config.keyId }) + "." + encode({
      iss: config.issuer, sub: config.subject, client_id: config.clientId, aud: config.resource, jti: randomUUID(),
      iat: now - 1, exp: now + 600, scope,
    });
    return payload + "." + sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  }
  return { config, issue };
}

const promise = "Our walks double attendance.";
const invitation = "Would a pilot of {{product}} fit your program?";
export const feedback = {
  objections: ["Hosts may need staff time for training."],
  unsupportedClaims: [{ quote: promise, reason: "The evidence describes availability without attendance data." }],
  suggestedRevisions: [{ quote: promise, replacement: "Try a short audio walk during the pilot." }],
  verificationChecklist: ["Compare the attendance claim with a dated pilot report."],
};
const proposal = S.decodeUnknownSync(S.Struct({ preview: S.String, eligible: S.NonEmptyArray(S.JsonObject) }));

export function setupReview(workspace: Workspace, {
  segment = "trial.west", campaign = "winter-test", accountId = "desk", description = "Audio walks are available for a pilot.",
} = {}) {
  const brief = {
    id: "field", name: "Private Studio", url: "https://studio.example/", description,
    markets: ["Northeast"], audience: "Private audience", channels: ["email"], goals: ["Arrange a trial"],
    evidence: ["record:internal"],
    audiences: [{ id: segment, audience: "Private audience", campaign,
      hypothesis: "Independent venues want audio walks.", channels: ["email"], successMetric: "meeting" }],
  };
  const account = {
    id: accountId, sender: "desk@studio.example", postalAddress: "100 Example Plaza", dailyCap: 8,
    warmupDay: 10, channel: "email", linkFree: true, suspended: false, risk: 0,
  };
  const input = {
    id: campaign, accountId, taskId: segment + ".prepare-email", segment,
    subject: "Private subject for {{company}}", deliverable: "message-preview", limit: 1,
  };
  const template = "Hello {{name}}. " + promise + " " + invitation + " Ask Jules at West Hall. Choose " + campaign + ".";
  const { product } = workspace.create({ brief });
  const run = (command: string, value: unknown = {}) => workspace.run(brief.id, command, value);
  run("advance", { milliseconds: 0 });
  run("advance", { milliseconds: 129_600_000 - workspace.now() % 86_400_000 });
  const observedOn = new Date(product.created).toISOString().slice(0, 10);
  const source = { url: brief.url, observedOn, claim: brief.description };
  const consent = { ...source, reviewer: "operator", note: "Share claim with assistant" };
  run("attest", consent);
  const extra = [
    { id: "staff", url: "https://studio.example/staff", observedOn, claim: "Ask Jules for more information." },
    { id: "memo", url: "record:internal", observedOn, claim: "Restricted budget figures." },
    { id: "private", url: "https://studio.example/study", observedOn, claim: "Hold for private comparison." },
  ];
  for (const { url, observedOn, claim, id } of extra) {
    run("attest", { url, observedOn, claim, reviewer: "operator", note: id === "private" ? "Keep private" : consent.note });
  }
  const sources = [{ ...source, id: "supplied" }, ...extra];
  for (const task of planLaunch(product.brief)) {
    const { taskId, token, deliverables } = workspace.claim(brief.id, { taskId: task.id, agent: "writer" });
    run("report", { taskId, token, report: {
      status: "ready", gaps: [], nextStep: "Check the pilot.", sources,
      deliverables: deliverables.map(name => ({ name, content: template, sourceIds: sources.map(item => item.id) })),
    } });
    if (taskId === input.taskId) break;
  }
  run("account", account);
  run("contact", {
    id: "prospect", name: "Jules", company: "West Hall", segment: input.segment, role: "buyer",
    profiles: { email: "buyer@venue.example" }, sources: ["https://venue.example/team"], timeZone: "UTC",
    basis: "consent", permission: "Requested an outline", scope: { channel: "email", campaign: input.id },
    minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: true },
  });
  const { preview } = proposal(run("campaign-preview", input));
  const excerpts = [promise, invitation];
  const intention = "propose-pilot";
  const selection = { operation: "preview", via: "stdio", input, preview, excerpts, claimIds: ["supplied"], intention };
  const packet = { channel: "email", intention, excerpts, claims: [{ observedOn, claim: brief.description }] };
  return { run, selection, packet, consent, brief, account };
}
