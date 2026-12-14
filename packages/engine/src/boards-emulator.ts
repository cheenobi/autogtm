// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { createEmulatorServer, sendJson } from "vibestack/emulate";
import { jobFeedExamples } from "./vertical.ts";

const greenhouse = jobFeedExamples.greenhouse.jobs[0];
const lever = jobFeedExamples.lever[0];
const ashby = jobFeedExamples.ashby.jobs[0];

function greenhouseRows() {
  return [
    greenhouse,
    { ...greenhouse, id: 302, title: "Partner Engineer", absolute_url: "https://careers.example/jobs?gh_jid=302" },
    { ...greenhouse, id: 303, absolute_url: "https://careers.example/jobs/303", application_deadline: "2020-02-01T02:00:00Z" },
  ];
}

function ashbyRows() {
  const jobUrl = "https://jobs.ashbyhq.com/example/release";
  return [
    { ...ashby, id: "release", jobUrl, applyUrl: jobUrl + "/application" },
    { id: "unlisted", isListed: false },
  ];
}

function leverRows(board: string, eu: boolean) {
  const site = eu ? "https://jobs.eu.lever.co" : "https://jobs.lever.co";
  return Array.from({ length: board === "paged" ? 53 : 2 }, (_, i) => {
    const id = "role-" + (27 + i);
    const hostedUrl = site + "/" + board + "/" + id;
    return { ...lever, id, hostedUrl, applyUrl: hostedUrl + "/apply", text: i === 0 ? lever.text : "Platform Engineer " + i };
  });
}

export async function startBoardsEmulator(port = 0) {
  if (port !== 0 && (!Number.isSafeInteger(port) || port < 1024 || port > 65535)) throw new Error("Invalid board emulator port");
  const server = await createEmulatorServer({
    options: { host: "127.0.0.1", port, maxBodyBytes: 16384, maxRequestLog: 1 },
    createInitial: () => ({ reads: 0 }),
    onRequest(req, res, ctx) {
      ctx.requests.clear();
      if (req.method !== "GET") return sendJson(res, 405, { error: "Read only" });
      if (req.pathname === "/health") return sendJson(res, 200, { service: "boards" });
      if (req.headers.origin || req.headers.authorization || req.headers.cookie || req.headers["x-api-key"]) {
        return sendJson(res, 400, { error: "Anonymous requests only" });
      }
      ctx.getState().reads++;
      if (req.pathname === "/v1/boards/example/jobs" && req.url.search === "?content=true") {
        const jobs = greenhouseRows();
        return sendJson(res, 200, { jobs, meta: { total: jobs.length } });
      }
      if (req.pathname === "/posting-api/job-board/example" && !req.url.search) {
        return sendJson(res, 200, { apiVersion: "1", jobs: ashbyRows() });
      }
      const path = /^\/v0\/postings\/(example|paged)$/.exec(req.pathname);
      if (!path) return sendJson(res, 404, { error: "Unknown board" });
      const query = req.url.searchParams;
      const skip = Number(query.get("skip"));
      const limit = Number(query.get("limit"));
      if (query.size !== 3 || query.get("mode") !== "json" || !query.has("skip") || !Number.isSafeInteger(skip) || skip < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 50) return sendJson(res, 400, { error: "Expected a bounded JSON page" });
      const jobs = leverRows(path[1], req.headers["x-local-site"] === "eu");
      sendJson(res, 200, jobs.slice(skip, skip + limit));
    },
  });
  return { origin: server.origin, close: () => server.stop() };
}
