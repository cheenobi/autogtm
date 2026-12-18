// spec/engine/applications.md, "Story: Submit only when everything allows it"
import type { Driver, Options } from "../../gen/engine__applications.conformance.ts";
import type { Event } from "../../gen/engine__applications.ts";
import { applications, openingEvent } from "../../src/applications.vibe";
import { Workspace } from "../../src/engine.vibe";
import type { FormPage, FormSite, Planner } from "../../src/form-site.vibe";
import { defaultSwitches, machineState, OpeningRefusal, openingStore } from "../../src/opening-store.vibe";

const product = "product";
const workspace = new Workspace(":memory:");
workspace.create({ brief: {
  id: product, name: "Trial", url: "https://demo.example", description: "Fictional job search",
  markets: ["North"], audience: "Hiring teams", goals: ["Apply"], channels: ["newsletter"],
} });
const store = openingStore(workspace.store, product);
const employer = "Example Co";
const role = "Technical Writer";
const fields = [{ key: "name", label: "Name", kind: "text" as const, required: true, options: [] }];
let page: FormPage = { url: "", fields, hasSubmit: true };
let known = false;
const site: FormSite = {
  read: (url) => Promise.resolve({ ...page, url }),
  submit: () => Promise.resolve({ confirmed: true, captcha: false, code: false, invalid: false, readBack: true }),
  close: () => Promise.resolve(),
};
const planner: Planner = () => ({ values: { name: "Sam Example" }, missing: known ? [] : ["How many years of experience do you have?"] });
const url = (key: string) => "https://jobs.example/apply/" + key;
const send = (value: unknown) => applications(workspace, product, value, { site, planner });

async function discover(key: string, onlyOwner: boolean, maybeDuplicate: boolean, knownFacts: boolean, noForm: boolean) {
  if (maybeDuplicate) for (const other of ["Editor", "Designer"]) {
    await send({ op: "report", employer, role: other, url: "https://jobs.example/earlier/" + other });
  }
  page = !onlyOwner ? { url: "", fields, hasSubmit: true }
    : noForm ? { url: "", fields: [], hasSubmit: false } : { url: "", fields, hasSubmit: true, ownerOnly: "LinkedIn Easy Apply" };
  known = knownFacts;
  const added = await send({ op: "add", id: key, kind: "job", url: url(key), employer, role, source: "board",
    titleBps: 9000, descriptionBps: 8000, resumeBps: 7000 });
  return added.op === "add" && added.added;
}

async function accepted(key: string, event: Event): Promise<boolean> {
  switch (event.type) {
    case "discover": return discover(key, event.onlyOwner, event.maybeDuplicate, event.known, event.noForm);
    case "answer": await send({ op: "answered", id: key }); return true;
    case "requeue": await send({ op: "requeue", id: key }); return true;
    case "finishByHand": await send({ op: "finish", id: key }); return true;
    case "ownerSaysItWentThrough": await send({ op: "settle", id: key, went: true }); return true;
    case "ownerSaysItDidNot": await send({ op: "settle", id: key, went: false }); return true;
    case "turnLiveOn": await send({ op: "switch", live: "SUBMIT LIVE" }); return true;
    case "turnLiveOff": await send({ op: "switch", live: false }); return true;
    case "pauseAll": await send({ op: "switch", pause: true }); return true;
    case "resumeAll": await send({ op: "switch", pause: false }); return true;
    case "setLimit": await send({ op: "switch", limit: event.limit }); return true;
    case "reportExternal": {
      const result = await send({ op: "report", id: key });
      return result.op === "report" && result.recorded;
    }
    case "employerConfirms": {
      const result = await send({ op: "confirm", id: key, kind: "confirmation" });
      return result.op === "confirm" && result.moved;
    }
    case "importHistory": {
      const result = await send({ op: "history", csv: "employer,role,url,applied date\nArchive Ltd,Archivist,https://archive.example/jobs/1,2026-01-02" });
      return result.op === "history" && result.historySet;
    }
    case "claim": case "reserveForOwner": case "listMissingFact": case "rest": case "holdDuplicate": case "clickSubmit":
    case "newDay": case "siteConfirms": case "siteChallenges": case "siteStaysSilent": case "processStops": case "findEmployerForm":
      openingEvent(workspace, product, key, event);
      return true;
  }
}

export const options: Options = {
  keys: ["one"],
  steps: 40,
  stateKey: (s) => [s.stage, s.live, s.paused, s.history, s.claimed, s.countedToday > 0, s.countedToday < s.limit, s.ownerOnly,
    s.formless, s.backed, s.possibleDuplicate, s.cleared, s.humanCheck].join("|"),
};
export const driver: Driver = {
  reset() {
    workspace.store.transaction(() => {
      const at = workspace.now();
      for (const row of store.rows.list()) store.rows.erase(row.id, at);
      store.setSwitches({ ...defaultSwitches, day: new Date(at).toISOString().slice(0, 10) }, at, "reset");
    });
  },
  async dispatch(key, event) {
    try {
      return await accepted(key, event) ? "accepted" : "refused";
    } catch (error) {
      if (error instanceof OpeningRefusal) return "refused";
      throw error;
    }
  },
  observe(key) { return machineState(store.rows.find(key), store.switches()); },
};
