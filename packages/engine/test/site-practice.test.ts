// spec/engine/index.md, "Story: Rehearse a channel in the browser"
// spec/engine/index.md, "Only a local simulation may submit to the rehearsal service"
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { chromium, type Browser } from "playwright";
import { expect, test } from "vitest";

const fixtures = [
  ["instagram","sunrise","Sunrise over the bay"],
  ["x","launch","Lantern is live"],
  ["youtube","solar","Tour of the Solar System"],
  ["gmail","m1","Observatory open night"],
  ["tiktok","sky","Night sky in 15 seconds"],
  ["craigslist","bike","City bicycle, 54 cm"],
] as const;
const sites = fixtures.map(([id]) => id);
const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const link = { id:S.String,url:S.String,prompt:S.String };
const handoff = S.decodeUnknownSync(S.Struct({
  origin:S.String, run:S.String, sites:S.Array(S.Struct({id:S.String,url:S.String,stateUrl:S.String,
    search:S.optionalKey(S.Struct({label:S.NonEmptyString,field:S.Literals(["q","search","search_query"])}))})),
  tasks:S.Array(S.Struct({...link,instruction:S.String,requiresConfirmation:S.Boolean,completed:S.Boolean})),
  readOnly:S.Array(S.Struct(link)),
}));
const snapshot = S.decodeUnknownSync(S.Struct({
  site:S.String, run:S.String, phase:S.String, version:S.String, selected:S.String, query:S.String, pending:S.String,
  history:S.Array(S.Struct({kind:S.String,target:S.String,text:S.String})), receipts:S.Array(S.Unknown),
}));
const guest = {phase:"guest",version:"0",selected:"",query:"",pending:"",history:[],receipts:[]};
const stories = {
  signIn:"Enter a simulation",verify:"Enter a simulation",reset:"Enter a simulation",
  search:"Find and select",selectItem:"Find and select",readMessage:"Exchange messages",reply:"Exchange messages",
  play:"Participate on a site",pause:"Participate on a site",comment:"Participate on a site",
} as const;
type Operation = keyof typeof stories;
type Grant = { approved:true; url:string; item:string; operation:"comment"|"reply"; version:string; text:string };

function isServer(value:unknown):value is {
  startTwins(input:{port:0}):Promise<{origin:string;close():Promise<void>}>;
} {
  return !!value && typeof value === "object" && "startTwins" in value && typeof value.startTwins === "function";
}

async function links(checkout:string,origin:string,run:string,completed:boolean) {
  const {stdout} = await promisify(execFile)(process.execPath,[cli,"twins",JSON.stringify({run,sites})],{
    env:{VIBESTACK_EMULATORS_DIR:checkout,VIBESTACK_TWINS_URL:origin},encoding:"utf8",timeout:30_000,
  });
  const result = handoff(JSON.parse(stdout));
  expect([result.origin,result.run]).toEqual([origin,run]);
  expect(result.sites.map(site => site.id)).toEqual(sites);
  expect(result.tasks.map(task => task.id)).toEqual(sites.filter(id => id !== "craigslist"));
  expect(result.readOnly.map(site => site.id)).toEqual(["craigslist"]);
  expect(stdout).not.toContain("Publish a listing");
  return fixtures.map((fixture,index) => {
    const [id,,title] = fixture;
    const url = origin+"/sites/"+id+"/?run="+run;
    const stateUrl = origin+"/api/"+id+"/state?run="+run;
    const site = result.sites[index];
    expect(site).toMatchObject({id,url,stateUrl});
    if (id === "craigslist") {
      const [read] = result.readOnly;
      expect(read.url).toBe(url);
      expect(read.prompt).toContain("read-only research");
      expect(read.prompt).toContain("Do not publish, reply or contact anyone.");
    } else {
      const task = result.tasks[index];
      const instruction = id === "gmail" ? "Reply to Observatory open night with “Friday works for me.”" :
        id === "tiktok" ? "Play Night sky in 15 seconds, then pause it." : "Comment “Wonderful!” on "+title+".";
      expect(task).toMatchObject({id,url,instruction,completed,requiresConfirmation:id !== "tiktok"});
      expect(task.prompt.includes("Ask the user for approval before the final action.")).toBe(id !== "tiktok");
    }
    return {fixture,url:site.url,stateUrl:site.stateUrl,search:site.search ?? {label:"Search",field:"q"}};
  });
}

function signature(data:URLSearchParams) {
  data.sort();
  return data.toString();
}

async function practice(browser:Browser, run:string, site:Awaited<ReturnType<typeof links>>[number], reset:boolean) {
  const {url,stateUrl,fixture:[id,item,title]} = site;
  const origin = new URL(url).origin;
  const context = await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
  context.setDefaultTimeout(10_000);
  const violations:string[] = [];
  let permit:string|undefined;
  try {
    await context.routeWebSocket("**/*",socket => socket.close());
    await context.route("**/*",async route => {
      const request = route.request();
      const target = new URL(request.url());
      const controlScript = target.href === origin+"/controls.js" && request.resourceType() === "script" &&
        ["craigslist","instagram","x","gmail","tiktok","youtube"].includes(id);
      const wordmark = id === "x" && target.href === origin+"/marks/x.svg" && request.resourceType() === "image";
      const read = request.method() === "GET" && (target.href === url || !target.search &&
        (controlScript || wordmark || /^\/(?:styles\.css|favicon\.ico|previews\/[a-z]+\.svg|media\/sky\.webm)$/u.test(target.pathname)));
      const form = request.method() === "POST" && target.href === url && !!permit &&
        request.headers()["content-type"]?.startsWith("application/x-www-form-urlencoded") &&
        signature(new URLSearchParams(request.postData() ?? "")) === permit;
      if (target.origin !== origin || target.username || target.password || (!read && !form)) {
        violations.push("Unexpected practice request");
        return route.abort("blockedbyclient");
      }
      if (form) permit = undefined;
      const response = await route.fetch({maxRedirects:0,maxRetries:0,timeout:10_000});
      try {
        const location = response.headers().location;
        if (location && (!form || response.status() !== 303 || new URL(location,url).href !== url)) {
          violations.push("Unexpected practice redirect");
          return await route.abort("blockedbyclient");
        }
        await route.fulfill({response});
      } finally { await response.dispose(); }
    });
    const page = await context.newPage();
    page.on("pageerror",error => violations.push(error.message));
    const state = async () => {
      const response = await fetch(stateUrl,{redirect:"error",signal:AbortSignal.timeout(5_000)});
      expect(response.status).toBe(200);
      const value = snapshot(await response.json());
      expect(value).toMatchObject({site:id,run,pending:"",receipts:[]});
      return value;
    };
    const step = async (operation:Operation,name:string,fields:Record<string,string> = {},grant?:Grant) => {
      const before = await state();
      if (id === "craigslist" && !["signIn","verify","reset","search","selectItem"].includes(operation)) {
        throw new Error("Research only");
      }
      if ((operation === "comment" || operation === "reply") && (!grant?.approved || grant.url !== url ||
          grant.item !== item || grant.item !== before.selected || grant.version !== before.version ||
          grant.operation !== operation || grant.text !== fields.text || (operation === "comment" && fields.item !== item))) {
        throw new Error("Exact simulated confirmation required");
      }
      const story = stories[operation];
      const quint = story === "Participate on a site" ? "participate" : operation;
      const selector = "[data-story='spec/index.md, \"Story: "+story+"\"'][data-quint='"+quint+"'][data-action='"+operation+"']";
      const role = (id === "craigslist" || id === "youtube") && operation === "selectItem" ? "link" : "button";
      const control = page.getByRole(role,{name,exact:true}).and(page.locator(selector));
      await control.waitFor({state:"visible"});
      if (role === "link") expect(await control.getAttribute("href")).toBe((id === "youtube" ? "#film-" : "#listing-")+item);
      permit = signature(new URLSearchParams({...fields,version:before.version,operation}));
      const [response] = await Promise.all([
        page.waitForResponse(res => res.url() === url && res.request().method() === "POST"),control.click(),
      ]);
      await page.waitForLoadState("load");
      expect(permit).toBeUndefined();
      expect(page.url()).toBe(url);
      const declined = fields.approved === "false";
      expect(response.status()).toBe(declined ? 409 : 303);
      const after = await state();
      if (declined) expect(after).toEqual(before);
      else expect(after.version).not.toBe(before.version);
      return after;
    };
    expect((await page.goto(url))?.status()).toBe(200);
    expect(await page.getByText("Local simulation",{exact:true}).isVisible()).toBe(true);
    const progress = page.locator("details.mission > summary");
    const complete = () => progress.getByText("Task completed",{exact:true}).isVisible();
    const researched = () => progress.getByText("Research complete",{exact:true}).isVisible();
    if (id === "craigslist") {
      expect(await page.locator("details.mission p").textContent()).toBe("Use search for read-only research.");
      expect(await page.locator('[data-action="post"],[data-action="reply"],[data-action="compose"]').count()).toBe(0);
    }
    if (reset) {
      expect(await complete()).toBe(id !== "craigslist");
      expect(await researched()).toBe(id === "craigslist");
      expect(await step("reset","Reset run")).toMatchObject(guest);
      expect(await researched()).toBe(false);
      expect(await progress.getByText("Practice task",{exact:true}).isVisible()).toBe(true);
      expect(await page.getByRole("button",{name:"Sign in",exact:true}).isVisible()).toBe(true);
    }
    expect(await state()).toMatchObject(guest);
    expect((await step("signIn","Sign in")).phase).toBe("challenge");
    if (!reset) {
      await step("verify","Deny",{approved:"false"});
      expect(await page.getByRole("alert").innerText()).toBe("Sign-in declined.");
    }
    expect(await step("verify","Approve",{approved:"true"})).toMatchObject({phase:"active",history:[]});
    expect(await complete()).toBe(false);
    if (id === "x") {
      const mark = page.getByRole("img",{name:"X",exact:true});
      expect(await mark.isVisible()).toBe(true);
      expect(await mark.getAttribute("src")).toBe("/marks/x.svg");
      expect(await mark.evaluate(node => node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0)).toBe(true);
    }
    if (reset) {
      expect(await step("reset","Reset run")).toMatchObject(guest);
      return;
    }
    const mail = id === "gmail";
    if (id === "youtube") {
      const {label,field} = site.search;
      const input = page.getByRole("combobox",{name:label,exact:true});
      const list = page.getByRole("listbox");
      const option = list.getByRole("option",{name:title,exact:true});
      expect(await input.getAttribute("name")).toBe(field);
      const before = await state();
      await input.fill("solar");
      await option.waitFor({state:"visible"});
      expect(await input.getAttribute("aria-expanded")).toBe("true");
      expect(await list.getAttribute("id")).toBe(await input.getAttribute("aria-controls"));
      await input.press("ArrowDown");
      expect(await option.getAttribute("aria-selected")).toBe("true");
      await input.press("Enter");
      expect(await input.inputValue()).toBe(title);
      expect(await input.getAttribute("aria-expanded")).toBe("false");
      expect(await list.isVisible()).toBe(false);
      expect(await state()).toEqual(before);
      expect((await step("search","Search",{[field]:title})).query).toBe(title);
    }
    if (id === "craigslist") {
      expect(await researched()).toBe(false);
      const {label,field} = site.search;
      const search = page.getByRole("search");
      const input = search.locator(":is(input:not([type=hidden]),textarea)").and(search.getByLabel(label,{exact:true}));
      expect(await input.getAttribute("name")).toBe(field);
      expect(await page.locator("a.cl-goto-post").count()).toBe(0);
      await input.fill("bicycle");
      expect((await step("search","Search",{[field]:"bicycle"})).query).toBe("bicycle");
      const status = page.getByRole("status");
      expect(await status.locator("q").innerText()).toBe("bicycle");
      expect(await status.locator("b").innerText()).toBe("1");
      expect(await researched()).toBe(true);
      expect(await complete()).toBe(false);
    }
    const selected = await step(mail ? "readMessage" : "selectItem",title,{item});
    expect(selected.selected).toBe(item);
    expect(await page.getByRole("heading",{name:title,exact:true}).isVisible()).toBe(true);
    if (id === "craigslist") {
      expect(await page.locator('[data-action="post"],[data-action="reply"],[data-action="compose"]').count()).toBe(0);
      expect(await page.getByRole("button",{name:"Reply to listing",exact:true}).count()).toBe(0);
      expect((await state()).query).toBe("bicycle");
      await expect(step("reply","Reply")).rejects.toThrow("Research only");
      expect((await state()).history).toEqual([]);
    } else if (id === "tiktok") {
      expect((await step("play","Play",{item})).history).toMatchObject([{kind:"play",target:item}]);
      expect(await page.getByRole("status").innerText()).toBe("Now playing");
      expect(await page.getByRole("heading",{name:title,exact:true}).isVisible()).toBe(true);
      await page.waitForFunction(() => {
        const player = document.querySelector("video[aria-label='Local video preview']");
        return player instanceof HTMLVideoElement && player.readyState >= 2 && player.currentTime > 0 && !player.paused;
      });
      expect(await page.locator("video[aria-label='Local video preview']").getAttribute("src")).toBe("/media/sky.webm");
      expect((await step("pause","Pause",{item})).history).toMatchObject([{kind:"play",target:item},{kind:"pause",target:item}]);
      expect(await page.locator("video").count()).toBe(0);
    } else {
      const text = mail ? "Friday works for me." : "Wonderful!";
      const grant:Grant = {approved:true,url,item,text,version:selected.version,operation:mail ? "reply" : "comment"};
      const commit = (approval?:Grant) => step(grant.operation,mail ? "Reply" : "Comment",mail ? {text} : {item,text},approval);
      await page.getByLabel(mail ? "Your reply" : "Add a comment",{exact:true}).fill(text);
      await expect(commit()).rejects.toThrow("Exact simulated confirmation required");
      await expect(commit({...grant,text:"Different copy"})).rejects.toThrow("Exact simulated confirmation required");
      expect(await state()).toEqual(selected);
      expect(await complete()).toBe(false);
      const posted = await commit(grant);
      expect(posted.history).toEqual([...selected.history,{kind:grant.operation,target:item,text}]);
      const visible = page.locator(mail ? ".email-message-card.sent .email-message-body p" : id === "youtube" ? ".video-comment p" : ".comment p");
      expect(await visible.isVisible()).toBe(true);
      expect(await visible.textContent()).toBe(mail ? text : "Riley Park"+text);
      await expect(commit(grant)).rejects.toThrow("Exact simulated confirmation required");
      expect(await state()).toEqual(posted);
    }
    expect(await complete()).toBe(id !== "craigslist");
    expect(await researched()).toBe(id === "craigslist");
  } finally {
    await context.close();
    expect(violations).toEqual([]);
  }
}

test("protects the real ledger, local files and the read-only allowlist before loading a website companion", { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "isolated-sites-"));
  const request = JSON.stringify({ run: "practice", sites, browse:true });
  const call = (...args: string[]) => promisify(execFile)(process.execPath, [cli, "twins", ...args], {
    cwd:dir, env:{}, encoding:"utf8", timeout:10_000,
  });
  try {
    await expect(call(request)).rejects.toThrow("VIBESTACK_EMULATORS_DIR");
    await expect(call(request, "--db", join(dir,"campaign.sqlite"))).rejects.toThrow("isolated rehearsals");
    await expect(call(request, "--out", join(dir,"handoff.json"))).rejects.toThrow("isolated rehearsals");
    await expect(call(JSON.stringify({ sites:["craigslist"], readOnlySites:[] }))).rejects.toThrow(/readOnlySites|unexpected|Invalid/iu);
    expect(readdirSync(dir)).toEqual([]);
  } finally {
    rmSync(dir, { recursive:true, force:true });
  }
});

test.runIf(process.env.VIBESTACK_EMULATORS_DIR)("completes local social and mail handoffs with one simulated approval per write and no Craigslist activity",
  {timeout:180_000},async () => {
    const checkout = process.env.VIBESTACK_EMULATORS_DIR;
    if (!checkout || !isAbsolute(checkout)) throw new Error("Expected an absolute trusted website bundle path");
    const source:unknown = await import(pathToFileURL(join(checkout,"src/server.ts")).href);
    if (!isServer(source)) throw new Error("Missing local practice server");
    const server = await source.startTwins({port:0});
    try {
      const {origin} = server;
      expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/u);
      expect(Number(new URL(origin).port)).toBeGreaterThanOrEqual(1024);
      const run = "gtm-"+randomUUID();
      const initial = await links(checkout,origin,run,false);
      const browser = await chromium.launch({headless:true});
      try {
        for (const site of initial) await practice(browser,run,site,false);
        for (const site of await links(checkout,origin,run,true)) await practice(browser,run,site,true);
        expect(await links(checkout,origin,run,false)).toEqual(initial);
      } finally { await browser.close(); }
    } finally { await server.close(); }
  });
