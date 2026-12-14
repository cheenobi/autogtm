// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { apolloEnrich, apolloSearch, startApolloEmulator } from "./apollo.ts";
import { startBoardsEmulator } from "./boards-emulator.ts";
import { discoverJobs } from "./boards.ts";
import { startBrowserEmulator } from "./browser-emulator.ts";
import { openRehearsal, type BrowserAction } from "./browser.ts";
import { seedCommunityPost, startCommunityEmulator } from "./community-emulator.ts";
import { pullCommunity, replyCommunity, type CommunityComment } from "./community.ts";
import { workspaceExamples } from "./lab-listings.ts";
import { grace, type Article, type Operation, type Site } from "./lab-catalog.ts";
import { reviewedPost, reviewedMail } from "./lab-channels.ts";
import { labMedia, type Attachment } from "./lab-media.ts";
import { launchJourneys } from "./lab-launch.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { startMailEmulator } from "./mail-emulator.ts";
import { startPageReelsEmulator } from "./page-reels-emulator.ts";
import type { PageReelMetrics } from "./page-reel-proof.ts";
import { startPinsEmulator } from "./pins-emulator.ts";
import { startProfessionalEmulator } from "./professional-emulator.ts";
import { startThreadsEmulator } from "./threads-emulator.ts";
import { publication, youtubeRequest } from "./social-metrics.ts";
import { publishSocial, reelExample, socialExamples, startSocialEmulator, type SocialMetrics } from "./social.ts";

export type Packet = BrowserAction & { kind: Operation; version?: string; asset?: Attachment; comment?: CommunityComment };
export type Result = {
  state: "draft" | "confirmed" | "pending" | "rejected" | "uncertain" | "takeover";
  text: string; receipt?: string; reply?: string; metrics?: SocialMetrics; reel?: PageReelMetrics;
  spend?: { spentCents: number; clicks: number; impressions: number };
  outcome?: { event: string; campaign: string; revenueCents: number; audiences: readonly { id: string; successes: number }[] };
  preview?: string; comments?: CommunityComment[]; submittedAt?: number;
};
export type Entry = { packet: Packet; result: Result; refunded: boolean };
const profiles = new Map(Object.values(socialExamples).map(row => [String(row.channel), row] as const));
const fixture = (filename: string): unknown =>
  JSON.parse(readFileSync(new URL("../../../examples/launch/" + filename + ".json", import.meta.url), "utf8"));

export async function startLabServices() {
  const cleanup: Array<() => Promise<void>> = [];
  const close = async () => {
    const failures = await Promise.allSettled(cleanup.splice(0).reverse().map(stop => stop()));
    for (const result of failures) if (result.status === "rejected") throw new Error("Could not stop a lab service");
  };
  try {
    const media = labMedia();
    const professional = await startProfessionalEmulator();
    cleanup.push(professional.close);
    const threads = await startThreadsEmulator();
    cleanup.push(threads.close);
    const pins = await startPinsEmulator();
    cleanup.push(pins.close);
    const pageReels = await startPageReelsEmulator();
    cleanup.push(pageReels.close);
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
    const marketing = await startBrowserEmulator();
    cleanup.push(() => marketing.stop());
    let instance: ReturnType<typeof openRehearsal> | undefined;
    function getBrowser() {
      instance ??= openRehearsal({ origin: marketing.origin }).catch((error: unknown) => {
        instance = undefined;
        throw error;
      });
      return instance;
    }
    cleanup.push(async () => { await (await instance)?.close(); });
    const journeys = launchJourneys(getBrowser);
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
      return grace.get(site.id) ?? workspaceExamples(site);
    }

    async function published(packet: Packet, receipt: string, submittedAt: number, expectedId?: string): Promise<Result> {
      const { channel, body, subject, asset } = packet;
      const account = profiles.get(channel);
      requireThat(account, "Unknown account");
      const { accountId } = account;
      const checked = { channel, accountId, receipt };
      const upload = channel === "youtube" || channel === "tiktok";
      if (upload) requireThat(asset && asset.type === "video/mp4", "Expected the reviewed upload");
      const review = packet.kind === "reel" ? { caption: body, submittedAt } : upload && asset ? {
        submittedAt, assetHash: asset.hash,
        ...(channel === "youtube" && subject ? { requestHash: fingerprint(youtubeRequest(subject, body, "public", false, false)) } : {}),
      } : undefined;
      const metrics = await publication(checked, social, channel === "youtube" ? "public" : undefined, review);
      requireThat(!expectedId || metrics.receipt === expectedId, "Creator receipt changed");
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
      const { receipt, state, submittedAt } = entry.result;
      requireThat((channel === "youtube" || channel === "tiktok") && state === "pending" && receipt && submittedAt, "No pending upload");
      const response = await fetch(social.origin + "/_rehearsal/publish", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { authorization: "Bearer rehearsal-" + channel, "content-type": "application/json" },
        body: JSON.stringify({ receipt }),
      });
      requireThat(response.ok, "Creator approval failed");
      const data = S.decodeUnknownSync(S.Struct({ id: S.NonEmptyString }))(await response.json());
      requireThat(channel !== "youtube" || receipt === "upload:" + data.id, "Changed YouTube upload");
      return published(entry.packet, channel === "tiktok" ? receipt : data.id, submittedAt, data.id);
    }

    async function perform(packet: Packet): Promise<Result> {
      const { channel, kind, body, subject, comment } = packet;
      if (packet.productId === "launch") return journeys.execute(packet);
      if (kind === "draft" || kind === "send") return reviewedMail(packet, mail, mail);
      if (kind === "match") {
        const person = await apolloEnrich(packet.target, apollo);
        return { state: "confirmed", text: [person.name, person.email, "1 simulated credit"].join(" · "), receipt: person.id };
      }
      if (comment) {
        return replyCommunity({ comment, text: body }, claim => ({
          state: "reserved", suppressed: false, reviewedBy: "Fixture editor", fingerprint: claim.fingerprint,
        }), community);
      }
      const bytes = packet.asset ? await media.bytes(packet.asset) : undefined;
      if (kind === "post" && channel === "linkedin") return reviewedPost(packet, professional);
      if (kind === "post" && channel === "threads") return reviewedPost(packet, threads);
      if (kind === "post" && channel === "pinterest") return reviewedPost(packet, pins, bytes);
      if (kind === "reel" && channel === "facebook") return reviewedPost(packet, pageReels, bytes);
      if (kind === "clip" && channel === "x") return reviewedPost(packet, social, bytes);
      const account = profiles.get(channel);
      if (account && (kind === "post" || kind === "reel")) {
        const videoBase64 = bytes?.toString("base64");
        const url = "https://media.example.com/" + packet.asset?.hash;
        const data = kind === "reel" ? { ...reelExample, text: body, videoBase64, videoUrl: url + ".mp4" } :
          account.channel === "youtube" ? { ...account, title: subject, text: body, privacyStatus: "public", videoBase64 } :
          account.channel === "tiktok" ? { ...account, videoBase64 } :
          account.channel === "instagram" ? { ...account, text: body, imageUrl: url + ".jpg" } : { ...account, text: body };
        const submittedAt = Date.now();
        const result = await publishSocial(data, social);
        if (result.state === "confirmed" && result.receipt) return published(packet, result.receipt, submittedAt);
        if (result.state === "takeover" && result.receipt && (channel === "tiktok" || channel === "youtube")) {
          return { ...result, state: "pending", submittedAt };
        }
        return result;
      }
      const browser = await getBrowser();
      const result = await browser.run(packet);
      const reply = (await browser.inbox(packet.productId, packet.accountId)).find(row => row.actionId === packet.id);
      const creative = result.artifact;
      return {
        state: result.state, text: result.text, receipt: result.receipt, spend: result.metrics, reply: reply?.body,
        ...(creative ? { preview: "data:" + creative.mediaType + ";base64," + creative.data } : {}),
      };
    }
    async function reconcile(packet: Packet): Promise<Result> {
      const row = await (await getBrowser()).lookup(packet);
      return { state: row.state, receipt: row.receipt, text: row.text, spend: row.metrics };
    }
    return { close, media, articles, perform, finish, reconcile, refund: journeys.refund,
      endpoints: { boards: boards.origin, apollo: apollo.origin, mail: mail.origin, community: community.origin,
        professional: professional.origin, threads: threads.origin, pins: pins.origin, page_reels: pageReels.origin,
        social: social.origin, marketing: marketing.origin } };
  } catch (error) {
    await close();
    throw error;
  }
}

export type LabServices = Awaited<ReturnType<typeof startLabServices>>;
