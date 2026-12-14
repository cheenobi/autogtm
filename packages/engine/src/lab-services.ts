// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { apolloEnrich, apolloSearch, startApolloEmulator } from "./apollo.ts";
import { startBoardsEmulator } from "./boards-emulator.ts";
import { discoverJobs } from "./boards.ts";
import { openRehearsal, type BrowserAction } from "./browser.ts";
import { seedCommunityPost, startCommunityEmulator } from "./community-emulator.ts";
import { pullCommunity, replyCommunity, type CommunityComment } from "./community.ts";
import { draftMail, verifyMail } from "./correspondence.ts";
import { Workspace } from "./engine.ts";
import { fixtureArticles, type Article, type Operation, type Site } from "./lab-catalog.ts";
import { launchJourneys } from "./lab-launch.ts";
import { requireThat } from "./ledger.ts";
import { startMailEmulator } from "./mail-emulator.ts";
import { publication } from "./social-metrics.ts";
import { publishSocial, reelExample, socialExamples, startSocialEmulator, type SocialMetrics } from "./social.ts";

export type Packet = BrowserAction & { kind: Operation; comment?: CommunityComment };
export type Result = {
  state: "draft" | "confirmed" | "pending" | "rejected" | "uncertain" | "takeover";
  text: string; receipt?: string; reply?: string; metrics?: SocialMetrics;
  spend?: { spentCents: number; clicks: number; impressions: number };
  outcome?: { event: string; campaign: string; revenueCents: number; audiences: readonly { id: string; successes: number }[] };
  preview?: string; comments?: CommunityComment[];
};
export type Entry = { packet: Packet; result: Result; refunded: boolean };
const profiles = new Map(Object.values(socialExamples).map(row => [String(row.channel), row] as const));
const fixture = (filename: string): unknown =>
  JSON.parse(readFileSync(new URL("../../../examples/launch/" + filename + ".json", import.meta.url), "utf8"));

async function mailDraft(packet: Packet, service: { origin: string }): Promise<Result> {
  const workspace = new Workspace(":memory:");
  const directory = await mkdtemp(join(tmpdir(), "autogtm-lab-"));
  try {
    const id = "field-notes";
    workspace.create(fixture("product"));
    workspace.run(id, "account", fixture("account"));
    workspace.run(id, "contact", fixture("prospect"));
    await verifyMail(workspace, id, { id: "pilot", allowlist: [packet.target] }, service);
    workspace.run(id, "draft", {
      id: packet.id, campaign: "spring-pilot", accountId: "pilot", channel: "email", kind: "message",
      contactId: "mira", source: "https://field-notes.example/pilot", subject: packet.subject, body: packet.body,
    });
    const row = workspace.tables(id).actions.get(packet.id);
    requireThat(row.packet.target === packet.target && row.packet.body === packet.body, "Mail changed before review");
    const selection = { id: packet.id, fingerprint: row.fingerprint };
    workspace.run(id, "approve", { ...selection, reviewer: "Fixture editor" });
    const draft = await draftMail(workspace, id, { ...selection, path: join(directory, "review.eml"), destination: "rehearse" }, service);
    return { state: "draft", receipt: draft.draftId, text: "Unsent Gmail draft saved" };
  } finally {
    workspace.close();
    await rm(directory, { force: true, recursive: true });
  }
}

export async function startLabServices() {
  const cleanup: Array<() => Promise<void>> = [];
  const close = async () => {
    const failures = await Promise.allSettled(cleanup.splice(0).reverse().map(stop => stop()));
    for (const result of failures) if (result.status === "rejected") throw new Error("Could not stop a lab service");
  };
  try {
    const boards = await startBoardsEmulator();
    cleanup.push(boards.close);
    const apollo = await startApolloEmulator();
    cleanup.push(apollo.close);
    const mail = await startMailEmulator();
    cleanup.push(mail.close);
    const community = await startCommunityEmulator();
    cleanup.push(community.close);
    const social = await startSocialEmulator();
    cleanup.push(social.close);
    const browser = await openRehearsal();
    cleanup.push(browser.close);
    const journeys = launchJourneys(browser);
    cleanup.push(() => { journeys.close(); return Promise.resolve(); });

    async function articles(site: Site): Promise<readonly Article[]> {
      if (["greenhouse", "lever", "ashby"].includes(site.id)) {
        const response = await discoverJobs({ provider: site.id, board: "example" }, boards);
        requireThat(response.complete && response.mode === "emulated", "Incomplete job board");
        return response.jobs.map(job => ({ id: job.id, slug: job.id, title: job.title,
          body: job.evidence.fact, author: job.department ?? site.label, image: "", comments: [] }));
      }
      if (site.id === "apollo") {
        const rows = await apolloSearch(fixture("apollo"), apollo);
        return rows.map(row => ({ id: row.id, slug: row.id, title: row.name, body: row.title,
          author: row.company, image: "", comments: [] }));
      }
      return fixtureArticles(site);
    }

    async function published(channel: string, receipt: string): Promise<Result> {
      const account = profiles.get(channel);
      requireThat(account, "Unknown account");
      const { accountId } = account;
      const metrics = await publication({ channel, accountId, receipt }, social);
      const result: Result = { state: "confirmed", text: "Published in the test feed", receipt: metrics.receipt, metrics: metrics.result };
      if (channel === "instagram" || channel === "youtube") {
        const post = { channel, accountId, receipt: metrics.receipt, state: "confirmed" } as const;
        await seedCommunityPost(post, community);
        result.comments = (await pullCommunity({ post }, community)).comments;
      }
      return result;
    }

    async function finish(entry: Entry): Promise<Result> {
      const { channel } = entry.packet;
      const { receipt, state } = entry.result;
      requireThat((channel === "youtube" || channel === "tiktok") && state === "pending" && receipt, "No pending upload");
      const response = await fetch(social.origin + "/_rehearsal/publish", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { authorization: "Bearer rehearsal-" + channel, "content-type": "application/json" },
        body: JSON.stringify({ receipt }),
      });
      requireThat(response.ok, "Creator approval failed");
      const data = S.decodeUnknownSync(S.Struct({ id: S.NonEmptyString }))(await response.json());
      return published(channel, data.id);
    }

    async function perform(packet: Packet): Promise<Result> {
      const { channel, kind, body, subject, comment } = packet;
      if (packet.productId === "launch") return journeys.execute(packet);
      if (kind === "draft") return mailDraft(packet, mail);
      if (kind === "match") {
        const person = await apolloEnrich(packet.target, apollo);
        return { state: "confirmed", text: [person.name, person.email, "1 simulated credit"].join(" · "), receipt: person.id };
      }
      if (comment) {
        return replyCommunity({ comment, text: body }, claim => ({
          state: "reserved", suppressed: false, reviewedBy: "Fixture editor", fingerprint: claim.fingerprint,
        }), community);
      }
      const account = profiles.get(channel);
      if (account && (kind === "post" || kind === "reel")) {
        const data = kind === "reel" ? { ...reelExample, text: body } :
          account.channel === "youtube" ? { ...account, title: subject, text: body, privacyStatus: "public" } :
          account.channel === "tiktok" ? account : { ...account, text: body };
        const result = await publishSocial(data, social);
        if (result.state === "confirmed" && result.receipt) return published(channel, result.receipt);
        if (result.state === "takeover" && result.receipt && (channel === "tiktok" || channel === "youtube")) {
          return { ...result, state: "pending" };
        }
        return result;
      }
      const result = await browser.run(packet);
      const reply = (await browser.inbox(packet.productId, packet.accountId)).find(row => row.actionId === packet.id);
      const media = result.artifact;
      return {
        state: result.state, text: result.text, receipt: result.receipt, spend: result.metrics, reply: reply?.body,
        ...(media ? { preview: "data:" + media.mediaType + ";base64," + media.data } : {}),
      };
    }
    async function reconcile(packet: Packet): Promise<Result> {
      const row = await browser.lookup(packet);
      return { state: row.state, receipt: row.receipt, text: row.text, spend: row.metrics };
    }
    return { close, articles, perform, finish, reconcile, refund: journeys.refund,
      endpoints: { boards: boards.origin, apollo: apollo.origin, mail: mail.origin, community: community.origin,
        social: social.origin, marketing: browser.origin } };
  } catch (error) {
    await close();
    throw error;
  }
}

export type LabServices = Awaited<ReturnType<typeof startLabServices>>;
