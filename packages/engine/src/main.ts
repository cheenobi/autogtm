// spec/engine/index.md, "Story: Plan a launch"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Schema as S } from "effect";
import { discoverJobs } from "./boards.ts";
import { startBoardsEmulator } from "./boards-emulator.ts";
import { openRehearsal, renderCreative, websiteTwins } from "./browser.ts";
import { registerAsset } from "./assets.ts";
import { versions } from "./cutdown.ts";
import { deliver, finishUpload, shareMemberPost, syncSocial } from "./delivery.ts";
import { draftMail, mailReviews, pollMail, verifyMail } from "./correspondence.ts";
import { conversations } from "./conversations.ts";
import { dashboard, demo } from "./demo.ts";
import { editVideo, makeVideo, renderVideo } from "./effectcraft.ts";
import { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { playsFor } from "./plays.ts";
import { evaluatePolicy, policyExamples } from "./policy.ts";
import { id, motion, target, text } from "./records.ts";
import { roster } from "./roster.ts";
import { runDue, schedule } from "./schedule.ts";
import { socialExamples } from "./social.ts";
import { channelBrief, channels } from "./strategy.ts";
import { validateTarget } from "./targets.ts";
import { beforeApplicationDeadline, importJobs, inspectOpportunity, motionExamples, testTarget } from "./vertical.ts";
import { visibility } from "./visibility.ts";
import { work } from "./worker.ts";

const help = [
  "pnpm gtm [--db path] [--live] command [product-id] [JSON | @file | -] [--out path]",
  "Simulation is the default. Live data uses a separate ledger. Output paths must be new.",
  "Try pnpm gtm demo for a complete loopback launch and a dashboard.",
  "Rehearse a conversation offline with pnpm qa:offline examples/launch/qa-conversation.json",
  "Without a product ID",
  "  create @examples/launch/product.json   channels [CHANNEL]   interfaces [CHANNEL]   plays motion   policy-examples   policy JSON",
  "  create @launch.json [@target.json]   target-test @examples/targets/contribution.json [@cases.json]",
  "  plays @target.json   qualify @details.json @target.json",
  "  examples   board JSON   qualify @examples/motions/job.json   jobs @emulators/.shared/emulators/gtm/api/fixtures/lever.json   social-examples",
  "  creative JSON --out card.png   video-create @examples/video/launch.json --out launch.ecproj",
  '  twins [{"sites":["linkedin","gmail"],"run":"pilot","browse":true}]',
  "  launch-kit @examples/launch/kit.json   Preview one campaign and its local agent queue",
  "  demo-job --out .autogtm   Rehearse a private job search with three mock boards and an editable practice draft",
  "  demo-launch --out .autogtm   demo-motions --out .autogtm   demo-video --out .autogtm",
  "  video-mix @examples/video/mix.json --out .autogtm/mix.mp4",
  "  video-montage @examples/video/montage.json --out reel.mp4",
  "  video-versions @examples/video/versions.json --out cuts",
  "  video-edit @launch.ecproj JSON --out edit.ecproj   video-render @edit.ecproj --out edit.mp4",
  "With a product ID",
  "  analytics PRODUCT [{\"operation\":\"report\"}]   analytics-serve PRODUCT @settings.json",
  '  audiences PRODUCT   plan PRODUCT {"audienceId":"contributors"}',
  "  field-proof PRODUCT [@packet.json | -]   Review creator, street or venue evidence locally",
  "  paid-close PRODUCT [@review.json]   allocation PRODUCT JSON",
  "  economics PRODUCT @assumptions.json   Compare a reviewed target with settled ad results on an existing ledger",
  "  mail-send PRODUCT JSON    ad-results PRODUCT JSON    retention PRODUCT [JSON]",
  "  agent-usage PRODUCT [JSON]",
  "  cycle PRODUCT JSON   prospect-import PRODUCT @examples/launch/prospect-import.json",
  "  company-scout PRODUCT @examples/launch/company-scout.json",
  "  event-watch field-notes @examples/launch/event-watch.json   Review a saved calendar in simulation",
  "  organization-routes PRODUCT @examples/launch/organization-routes.json",
  "  role-review PRODUCT @examples/motions/role-review.json   pipeline PRODUCT [JSON]",
  "  application PRODUCT @examples/motions/application.json [--out packet.json]",
  "  application PRODUCT @move.json   Review a changed research posting by ID with reconcile, without --out.",
  "  discovery PRODUCT @examples/launch/discovery.json   investor-map PRODUCT @examples/motions/investor-map.json",
  "  video-produce PRODUCT @examples/video/production.json --out NEW_DIR",
  "  video-brief PRODUCT @examples/video/brief.json",
  "  page-reel-status PRODUCT JSON   page-reel-attest PRODUCT JSON",
  "  video-insights PRODUCT [JSON]",
  "  release-plan PRODUCT @examples/video/release.json   track-posts PRODUCT JSON",
  '  portfolio [{"products":["field-notes"]}] [--out workspace.html]',
  "  agenda PRODUCT   outcomes PRODUCT   job-watch PRODUCT @examples/motions/watch.json   experiment PRODUCT   review-handoff PRODUCT JSON",
  "  signal-watch PRODUCT @examples/launch/signal-watch.json",
  "  market-map PRODUCT @examples/launch/market-map.json   video-report PRODUCT   press-watch PRODUCT @examples/launch/press-feed.json",
  "  tools PRODUCT [REVIEW_ID]   tools-http PRODUCT @SETTINGS   chat-review PRODUCT @SELECTION",
  "  assistant-offer   assistant-offers   assistant-withdraw   plan   replan   brief-review   brief-history   research   research-history   research-review   visibility   claim   report   work   attest   campaign-preview   campaign-draft   distribution",
  "  social-triage PRODUCT [@file]    search-performance PRODUCT [JSON]",
  "  contact-review PRODUCT @review.json   Review employer, fit, audience or permission separately",
  "  suppression-import PRODUCT @private.json    Preview prior opt-outs across this workspace. Use the same private file for approval.",
  "  inbox-import PRODUCT [@private.json]   List manual conversations or review a private export. Use mail-poll for Gmail.",
  "  continue-reel PRODUCT @review.json   Instagram owner only, after processing and before any publish attempt",
  "  community-seed   community-pull   community-inbox   community-link   community-draft   community-release",
  "  lockdown   unlock   account   challenge   resolve   lease   pause   resume   limits   advance",
  "  contact   contacts   roster   stop   forget   apollo-search   apollo-match   apollo-profile   apollo-reconcile   credits",
  "  opportunity   opportunities   opportunity-history   stage-source   stage   asset   asset-review   draft   action   approve   deliver   schedule   run-due   reconcile",
  "  mail-verify   mail-draft   mail-poll   mail-review   history   performance   performance-history   campaign-health   campaign-signal   lookup   reply   measure   simulate-publish   social-metrics   member-share   attribute   audit   status   dashboard --out report.html",
  "See README.md for inputs, service settings, review and recovery.",
].join("\n");

function json(input?: string): unknown {
  requireThat(input, "Provide JSON, @file or - for stdin");
  const raw = input === "-" ? readFileSync(0, "utf8") : input.startsWith("@") ? readFileSync(input.slice(1), "utf8") : input;
  requireThat(Buffer.byteLength(raw) <= 8_000_000, "Input exceeds 8 MB");
  try { return JSON.parse(raw); }
  catch { throw new Error("Invalid JSON input"); }
}

function output(file?: string, ext?: string) {
  requireThat(file && (!ext || file.endsWith(ext)), "Specify --out with a new " + (ext ?? "") + " path");
  return resolve(file);
}

function save(file: string, data: string | Buffer) {
  writeFileSync(file, data, { mode:0o600, flag:"wx" });
  return { output:file, bytes: Buffer.byteLength(data) };
}

async function execute(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals:true, options:{
    live:{type:"boolean"}, db:{type:"string"}, out:{type:"string"}, help:{type:"boolean", short:"h"},
  } });
  const [command, first, second] = positionals;
  const { out, live, db } = values;
  if (!command || values.help || command === "help") return help;
  requireThat(positionals.length <= 3, "Too many arguments. Pass one JSON object or @file.");
  switch (command) {
    // spec/engine/index.md, "Story: Rehearse a channel in the browser"
    case "twins":
      requireThat(!live && db === undefined && out === undefined && second === undefined, "Website twins are isolated rehearsals");
      return websiteTwins(parse(S.Struct({
        sites: S.optionalKey(S.Array(S.NonEmptyString)), run: S.optionalKey(S.NonEmptyString), browse: S.optionalKey(S.Boolean),
      }), first === undefined ? {} : json(first)));
    // spec/engine/index.md, "Story: Plan a launch"
    case "launch-kit": {
      requireThat(!live && db === undefined && out === undefined && positionals.length === 2,
        "Use launch-kit JSON, @file or stdin without --live, --db or --out");
      const { launchKit } = await import("./launch-kit.ts");
      return launchKit(json(first));
    }
    // spec/engine/index.md, "Story: Find open roles"
    case "demo-job": {
      requireThat(!live && db === undefined && positionals.length === 1, "Job examples are isolated rehearsals");
      const { demoJob } = await import("./seek-demo.ts");
      return demoJob(out ?? ".autogtm");
    }
    // spec/engine/index.md, "Story: Prepare campaign drafts"
    case "demo-launch": {
      requireThat(!live && db === undefined && positionals.length === 1, "Sales examples are isolated rehearsals");
      const { demoLaunch } = await import("./launch-demo.ts");
      return demoLaunch(out ?? ".autogtm");
    }
    case "demo-video": {
      requireThat(!live && !db && !first,"Video examples are isolated rehearsals");
      const { releaseDemo } = await import("./release-demo.ts");
      return releaseDemo(out ?? ".autogtm");
    }
    case "demo-motions": {
      requireThat(!live && !db && !first,"Motion examples are isolated rehearsals");
      const { demonstrateMotions } = await import("./motion-demo.ts");
      return demonstrateMotions(out ?? ".autogtm");
    }
    case "demo":
      requireThat(!live && !db && !first, "Demo always creates its own rehearsal ledger");
      return demo(out ?? ".autogtm");
    case "plays": {
      if (!first?.startsWith("@")) return playsFor(parse(motion, first ?? "product"));
      const adapter = parse(target, json(first));
      validateTarget(adapter);
      return playsFor(adapter);
    }
    // spec/engine/index.md, "Story: Review an action before release"
    case "channels": case "interfaces": {
      requireThat(!live && !db && !out && second === undefined, "Choose at most one channel. No workspace is required.");
      if (command === "channels" && first === undefined) return Object.fromEntries(channels.map(name => [name, channelBrief(name)]));
      const { interfaces } = await import("./interfaces.ts");
      return interfaces(first);
    }
    case "examples": return motionExamples;
    case "target-test": return testTarget(json(first), second === undefined ? undefined : json(second));
    case "qualify": return inspectOpportunity(json(first), undefined, second === undefined ? undefined : parse(target, json(second)));
    case "jobs": return importJobs(json(first));
    case "board": {
      const origin = process.env.BOARDS_BASE_URL;
      const local = !origin && !live ? await startBoardsEmulator() : undefined;
      try {
        const result = await discoverJobs(json(first), live ? undefined : local ?? { origin:origin ?? "" });
        return out ? save(output(out, ".json"), JSON.stringify(result)) : result;
      } finally { await local?.close(); }
    }
    case "policy-examples": return policyExamples;
    case "policy": return evaluatePolicy(json(first));
    // spec/engine/index.md, "Honor prior opt-outs before importing contacts"
    case "suppression-import": {
      const path = db ?? (live ? ".autogtm/live.sqlite" : ".autogtm/simulation.sqlite");
      requireThat(existsSync(path) && out === undefined && second?.startsWith("@") && second.length > 1,
        "Use suppression-import PRODUCT @private.json in an existing workspace without --out");
      const productId = parse(id,first);
      const { suppressionImport } = await import("./suppression-import.ts");
      const workspace = new Workspace(path, !live);
      try { return suppressionImport(workspace,productId,second.slice(1)); }
      finally { workspace.close(); }
    }
    case "social-examples": {
      const {linkedinExample:linkedin} = await import("./professional.ts");
      const {threadsExample:threads} = await import("./threads.ts");
      const {pinsExample:pinterest} = await import("./pins.ts");
      return {...socialExamples,linkedin,threads,pinterest};
    }
    case "creative": {
      const brief = parse(S.Struct({ kind:S.Literals(["image","video"]), body:text }), json(first));
      const file = output(out, brief.kind === "image" ? ".png" : ".webm");
      const result = await renderCreative(brief.kind, brief.body);
      return { ...save(file, Buffer.from(result.data,"base64")), mediaType: result.mediaType };
    }
    case "video-create": case "video-edit": {
      const project = command === "video-create" ? makeVideo(json(first)) : editVideo({ project:json(first), changes:json(second) });
      return save(output(out,".ecproj"), JSON.stringify(project));
    }
    case "video-montage": {
      const { montage } = await import("./montage.ts");
      return montage(json(first), out ?? "");
    }
    case "video-versions": {
      const directory = output(out);
      const batch = versions(json(first));
      mkdirSync(directory,{mode:0o700});
      for (const clip of batch.versions) {
        save(join(directory,clip.projectFile),JSON.stringify(clip.project));
        if (clip.vtt && clip.vttFile) save(join(directory,clip.vttFile),clip.vtt);
      }
      const manifest = save(join(directory,"manifest.json"),JSON.stringify(batch.manifest,null,2));
      return { directory, manifest, count:batch.versions.length };
    }
    case "video-mix": {
      const {mixVideo} = await import("./audio.ts");
      return mixVideo(json(first),out ?? "");
    }
    case "video-render": return renderVideo(json(first), output(out,".mp4"));
  }
  return workspaceCommand(command, first, second, db, out, !!live);
}

// spec/engine/index.md, "An application needs one open posting, quoted examples and an exact approval"
async function applicantCommand(w: Workspace, key: string, value: unknown, out?: string) {
  const { application } = await import("./application.ts");
  requireThat(out === undefined || !value || typeof value !== "object" || !("reconcile" in value),
    "Reconcile a research posting without --out");
  const result = await application(w,key,value);
  if (result.reconciliation) return { op: result.op, preview: result.preview, acknowledged: result.acknowledged,
    reconciliation: result.reconciliation };
  if (!out) return result;
  requireThat(result.acknowledged, "Review the application before exporting a private copy");
  const bytes = JSON.stringify(result.packet,null,2);
  requireThat(beforeApplicationDeadline(result.packet.role.applicationDeadline ?? null, w.now()),
    "The application deadline has passed");
  return save(output(out,".json"), bytes);
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
async function portfolioCommand(w: Workspace, first?: string, out?: string) {
  const { portfolio, renderPortfolio } = await import("./portfolio.ts");
  const data = portfolio(w, first === undefined ? {} : json(first));
  if (out === undefined) return data;
  const overview = output(out, ".html");
  const dashboards = data.rows.map(row => join(dirname(overview), row.product + ".html"));
  requireThat(dashboards.every(path => path !== overview && !existsSync(path)), "Use a folder without these product dashboards");
  const saved = save(overview, renderPortfolio(data));
  data.rows.forEach((row, index) => dashboard(w, row.product, dashboards[index], encodeURIComponent(basename(overview))));
  return { ...data, ...saved, dashboards };
}

function checkPrivateInput(command: string, second?: string, out?: string) {
  // spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
  if (command === "inbox-import") {
    requireThat(out === undefined && (second === undefined || second.startsWith("@")),
      "Use inbox-import PRODUCT with an optional @private.json file and no --out");
  }
  if (command === "social-triage" && second !== undefined) {
    requireThat(second.startsWith("@"), "Keep comment text private. Use @file for social-triage.");
  }
  if (command === "chat-review" && second !== undefined) {
    requireThat(second.startsWith("@") || second === "-", "Keep review details private. Use @file or stdin.");
  }
}

async function workspaceCommand(command: string, first: string | undefined, second: string | undefined,
  db: string | undefined, out: string | undefined, live: boolean) {
  const file = db ?? (live ? ".autogtm/live.sqlite" : ".autogtm/simulation.sqlite");
  if (command === "portfolio") requireThat(existsSync(file) && second === undefined, "Use portfolio with an existing workspace and one optional selection");
  // spec/engine/index.md, "Compare acquisition targets against paid results"
  if (command === "economics") requireThat(existsSync(file) && out === undefined && second?.startsWith("@") && second.length > 1,
    "Use economics PRODUCT @assumptions.json with an existing workspace and no --out");
  const w = new Workspace(file, !live);
  try {
    if (command === "portfolio") return await portfolioCommand(w, first, out);
    if (command === "create") return w.create(json(first), second === undefined ? undefined : json(second));
    const key = parse(id, first);
    if (command === "tools") {
      requireThat(out === undefined, "Start the tool server with one product ID and an optional review ID");
      const { serveAssistant } = await import("./assistant-tools.ts");
      await serveAssistant(w,key,process.stdin,process.stdout,second);
      return;
    }
    // spec/engine/index.md, "Story: Find open roles"
    if (command === "role-review") {
      requireThat(out === undefined && second?.startsWith("@"), "Use role-review PRODUCT @review.json without --out");
      const { roleReview } = await import("./role-review.ts");
      return await roleReview(w, key, json(second));
    }
    checkPrivateInput(command, second, out);
    // spec/engine/index.md, "Story: Measure acquisition"
    if (command === "field-proof") {
      requireThat(out === undefined && (second === undefined || second.startsWith("@") || second === "-"),
        "Use field-proof PRODUCT with an optional @packet.json or stdin, without --out");
      const { fieldProof } = await import("./field-proof.ts");
      return fieldProof(w, key, second === undefined ? {} : json(second));
    }
    // spec/engine/index.md, "A publication recovers only on an exact provider readback"
    if (command === "continue-reel") {
      requireThat(out === undefined && second?.startsWith("@"), "Use continue-reel PRODUCT @review.json without --out");
      const { continueReel } = await import("./social-continuation.ts");
      return await continueReel(w, key, json(second));
    }
    const value = second === undefined ? {} : json(second);
    switch (command) {
      case "mail-send": {
        const { sendMail } = await import("./mail.ts");
        return await sendMail(w,key,value);
      }
      // spec/engine/index.md, "Story: Measure acquisition"
      case "paid-close": {
        requireThat(out === undefined, "Use paid-close on one ledger without --out");
        const { paidClose } = await import("./paid-close.ts");
        return paidClose(w, key, value);
      }
      case "allocation": {
        requireThat(out === undefined, "Review one allocation without --out");
        const { allocation } = await import("./allocation.ts");
        return allocation(w, key, value);
      }
      // spec/engine/index.md, "Compare acquisition targets against paid results"
      case "economics": {
        const { economics } = await import("./economics.ts");
        return economics(w, key, value);
      }
      case "ad-results": {
        const { adResults } = await import("./ad-results.ts");
        return adResults(w,key,value);
      }
      case "organization-routes": {
        const { organizationRoutes } = await import("./organization-routes.ts");
        return await organizationRoutes(w, key, value);
      }
      case "company-scout": {
        const { companyScout } = await import("./company-scout.ts");
        return await companyScout(w,key,value);
      }
      // spec/engine/index.md, "Story: Research markets"
      case "event-watch": {
        requireThat(out === undefined, "Review one public calendar without --out");
        const { eventWatch } = await import("./event-watch.ts");
        return await eventWatch(w, key, value);
      }
      // spec/engine/index.md, "Story: Qualify a deal"
      case "pipeline": {
        const { pipeline } = await import("./pipeline.ts");
        return pipeline(w, key, value);
      }
      case "application": return await applicantCommand(w, key, value, out);
      case "video-produce": {
        const { produceVideo } = await import("./production.ts");
        return await produceVideo(w,key,value,out);
      }
      case "page-reel-attest": {
        const { attestPageReel } = await import("./page-reels.ts");
        return attestPageReel(w,key,value);
      }
      case "video-insights": {
        const { videoInsights } = await import("./video-insights.ts");
        return videoInsights(w,key,value);
      }
      case "page-reel-status": {
        const { pageReelEvidence } = await import("./page-reels.ts");
        return pageReelEvidence(w,key,parse(S.Struct({id}),value).id);
      }
      case "agent-usage": {
        const { agentUsage } = await import("./agent-budget.ts");
        return agentUsage(w,key,value);
      }
      case "cycle": {
        const { cycle } = await import("./cycle.ts");
        return await cycle(w,key,value);
      }
      case "discovery": {
        const { discovery } = await import("./discovery.ts");
        return await discovery(w,key,value);
      }
      case "investor-map": {
        const { investorMap } = await import("./investor-map.ts");
        return investorMap(w,key,value);
      }
      case "video-brief": {
        const { videoBrief } = await import("./video-brief.ts");
        return videoBrief(w,key,value,out);
      }
      case "prospect-import": {
        const { prospectImport } = await import("./prospect-import.ts");
        return prospectImport(w,key,value);
      }
      case "release-plan": {
        const { releasePlan } = await import("./release-plan.ts");
        return releasePlan(w,key,value);
      }
      case "track-posts": {
        const { trackPosts } = await import("./release-plan.ts");
        return await trackPosts(w,key,value);
      }
      case "job-watch": {
        const { jobWatch } = await import("./job-watch.ts");
        return await jobWatch(w,key,value);
      }
      case "agenda": {
        const { agenda } = await import("./agenda.ts");
        return agenda(w,key,value);
      }
      // spec/engine/index.md, "Story: Measure acquisition"
      case "retention": {
        const { retention } = await import("./retention.ts");
        return retention(w, key, value);
      }
      case "outcomes": {
        const { outcomes } = await import("./outcomes.ts");
        return outcomes(w,key,value);
      }
      case "experiment": {
        const { experiment } = await import("./experiment.ts");
        return experiment(w,key,value);
      }
      case "review-handoff": {
        requireThat(process.stdin.isTTY && process.stderr.isTTY, "Open supervised review from a local terminal");
        const { reviewHandoff } = await import("./handoff.ts");
        return await reviewHandoff(w,key,value);
      }
      case "video-report": {
        const {creativeReport} = await import("./creative-report.ts");
        return w.store.transaction(() => creativeReport(w.tables(key),w.now(),value));
      }
      // spec/engine/index.md, "Story: Research markets"
      case "signal-watch": {
        requireThat(out === undefined, "Signal review prints a local report without --out");
        const { signalWatch } = await import("./signal-watch.ts");
        return signalWatch(w, key, value);
      }
      case "market-map": {
        const {marketMap} = await import("./market-map.ts");
        return marketMap(w,key,value);
      }
      case "press-watch": {
        const {pressWatch} = await import("./press-watch.ts");
        return await pressWatch(w,key,value);
      }
      // spec/engine/index.md, "Story: Measure acquisition"
      case "analytics": {
        const { analyticsCommand } = await import("./analytics.ts");
        const result = analyticsCommand(w,key,second === undefined ? { operation:"report" } : value);
        return out ? save(output(out,".json"),JSON.stringify(result,null,2)) : result;
      }
      case "analytics-serve":
      case "tools-http": {
        requireThat(!out,"Provide one settings document");
        const analytics = command === "analytics-serve";
        const server = analytics
          ? await (await import("./analytics.ts")).startCollector(w,key,value)
          : await (await import("./assistant-http.ts")).startAssistantHttp(w,key,value);
        process.stderr.write((analytics ? "Local analytics collector " : "Local MCP transport ") + server.endpoint + "\n");
        await new Promise<void>(resolve => {
          const close = () => { void server.close().finally(resolve); };
          process.once("SIGINT",close);
          process.once("SIGTERM",close);
        });
        return;
      }
      case "distribution": {
        const { distribution } = await import("./distribution.ts");
        return distribution(w,key,value);
      }
      case "schedule": return schedule(w,key);
      case "run-due": return await runDue(w,key,value);
      case "roster": return roster(w,key,value);
      // spec/engine/index.md, "Story: Research markets"
      case "search-performance": {
        const { searchPerformance } = await import("./search-performance.ts");
        return searchPerformance(w, key, value);
      }
      case "visibility": {
        const report = visibility(w,key,value);
        return out ? save(output(out,".json"),JSON.stringify(report,null,2)) : report;
      }
      case "community-seed": case "community-pull": case "community-inbox":
      case "community-link": case "community-draft": case "community-release": {
        const origin = process.env.COMMUNITY_BASE_URL;
        requireThat(live || origin, "Use the original local COMMUNITY_BASE_URL service");
        const service = conversations(w,key,live ? "live" : { origin:origin ?? "" });
        if (command === "community-seed") return await service.seed(value);
        if (command === "community-pull") return await service.pull(value);
        if (command === "community-inbox") return service.inbox(value);
        if (command === "community-link") return service.link(value);
        if (command === "community-draft") return service.draft(value);
        return await service.release(value);
      }
      case "mail-verify": return await verifyMail(w,key,value);
      case "mail-draft": return await draftMail(w,key,value);
      case "mail-review": return mailReviews(w,key);
      case "mail-poll": return await pollMail(w,key,value);
      case "dashboard": return dashboard(w, key, output(out, ".html"));
      case "work": return await work(w, key, value);
      case "claim": return w.claim(key, value);
      case "research": return await w.research(key, value);
      case "apollo-search": return await w.apollo(key).search(value);
      case "apollo-match": return await w.apollo(key).enrich(value);
      case "apollo-reconcile": return w.apollo(key).reconcile(value);
      case "apollo-profile": return w.apollo(key).contact(parse(S.Struct({id}),value).id);
      case "credits": return w.apollo(key).usage();
      case "asset": return registerAsset(w, key, value);
      case "simulate-publish": return await finishUpload(w,key,value);
      case "member-share": return await shareMemberPost(w,key,value);
      case "social-metrics": return await syncSocial(w,key,value);
      case "lookup": {
        const origin = process.env.MARKETING_BASE_URL;
        requireThat(!live && origin, "Lookup needs the original local MARKETING_BASE_URL service");
        const action = w.tables(key).actions.get(parse(S.Struct({id}), value).id);
        const browser = await openRehearsal({ origin, namespace:key });
        try { return await browser.lookup(action.packet); }
        finally { await browser.close(); }
      }
      case "deliver": return await deliver(w, key, value);
      default: return w.run(key, command, value);
    }
  } finally {
    w.close();
  }
}

if (import.meta.main) {
  try {
    const result = await execute(process.argv.slice(2));
    if (result !== undefined) process.stdout.write((typeof result === "string" ? result : JSON.stringify(result,null,2)) + "\n");
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0,1200) : "Command failed";
    process.stderr.write(JSON.stringify({ error:message }) + "\n");
    process.exitCode = 1;
  }
}
