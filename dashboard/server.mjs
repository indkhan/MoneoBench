import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { parseArgs, promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { publicSummary } from "../bench/public-summary.mjs";
import { runSuite } from "../bench/sim/run.mjs";
import { tasks } from "../bench/datasets/index.mjs";
import { workloads } from "../bench/datasets/workloads.mjs";
import { openCodeCommand } from "../bench/agents/opencode.mjs";
import { cleanClaudeEnv } from "../bench/agents/claude.mjs";
import { listFreeModels, freeRequestStatus } from "../bench/agents/openrouter.mjs";
import { replayFreeModel, replayWorkload } from "../bench/evidence-replay.mjs";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4173" },
    "enable-claude": { type: "boolean" },
    "enable-codex": { type: "boolean" },
    "enable-opencode": { type: "boolean" },
    "enable-openrouter": { type: "boolean" },
  },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Choose a local port from 1024 to 65535");

const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/app.mjs", ["app.mjs", "text/javascript"]],
  ["/metrics.mjs", ["metrics.mjs", "text/javascript"]],
  ["/models.json", ["models.json", "application/json"]],
  ["/reference.json", ["reference.json", "application/json"]],
  ["/workloads.json", ["workloads.json", "application/json"]],
  ["/mark.png", ["mark.png", "image/png"]],
]);
const publicDir = new URL("./public/", import.meta.url);
const resultsDir = new URL("../results/dashboard/", import.meta.url);
const summaryDir = new URL("public/", resultsDir);
const catalog = JSON.parse(await readFile(new URL("models.json", publicDir), "utf8"));
const workloadOptions = [...workloads, replayWorkload];
const byRuntime = runtime => catalog.models.filter(model => model.runtime === runtime);
const execute = promisify(execFile);
const runners = {};
let quota = null;
const liveFreeModels = new Set();
const runnerByRuntime = { Claude: "claude", Codex: "codex", OpenCode: "opencode", OpenRouter: "openrouter" };
const blockedErrors = new Set(["openrouter_rate_limited", "openrouter_access_denied", "openrouter_credit_required", "opencode_free_limit", "claude_rate_limited", "claude_access_denied"]);

async function cliStatus(runtime, command, args, env) {
  if (!values["enable-" + runtime]) return { status: "disabled" };
  try {
    const { stdout, stderr } = await execute(command, args, { timeout: 8000, windowsHide: true, ...(env ? { env } : {}) });
    let account;
    if (runtime === "codex") account = (stdout + stderr).includes("ChatGPT") ? "ChatGPT sign-in" : "Codex CLI sign-in";
    if (runtime === "claude") {
      try {
        const parsed = JSON.parse(stdout);
        if (!parsed.loggedIn) return { status: "sign-in-required" };
        account = parsed.subscriptionType ? `Claude ${parsed.subscriptionType}` : "Claude sign-in";
      } catch { return { status: "unavailable" }; }
    }
    return { status: "ready", account };
  } catch (error) {
    return { status: error.code === "ENOENT" ? "missing" : "unavailable" };
  }
}

async function routerStatus() {
  if (!values["enable-openrouter"]) return { status: "disabled" };
  if (!process.env.OPENROUTER_API_KEY) return { status: "sign-in-required" };
  try {
    const [available, allowance] = await Promise.all([listFreeModels(), freeRequestStatus()]);
    quota = allowance;
    for (const model of available) {
      liveFreeModels.add(model.id);
      if (!catalog.models.some(entry => entry.id === model.id)) {
        catalog.models.push({ ...model, runtime: "OpenRouter", provider: "OpenRouter", free: true,
          rates: { input: 0, cached: 0, output: 0 } });
      }
    }
    return { status: allowance ? "ready" : "sign-in-required" };
  } catch {
    return { status: "unavailable" };
  }
}

[runners.claude, runners.codex, runners.opencode, runners.openrouter] = await Promise.all([
  cliStatus("claude", "claude", ["auth", "status", "--json"], cleanClaudeEnv()),
  cliStatus("codex", "codex", ["login", "status"]),
  cliStatus("opencode", openCodeCommand, ["--version"]),
  routerStatus(),
]);

let active = null;
let lastJob = null;

async function writeReport(directory, id, contents) {
  await mkdir(directory, { recursive: true });
  const target = new URL(id + ".json", directory);
  const pending = new URL(id + ".tmp", directory);
  await writeFile(pending, JSON.stringify(contents, null, 2) + "\n", { mode: 0o600 });
  await rename(pending, target);
}

async function summaries() {
  try {
    const names = await readdir(summaryDir);
    const recent = names.filter(name => /^\d{13}-[a-f0-9-]+\.json$/.test(name)).sort().reverse().slice(0, 100);
    return await Promise.all(recent.map(async name => JSON.parse(await readFile(new URL(name, summaryDir), "utf8"))));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function evaluate(job, workload, selectedModels, { exposure = "all", harness = "react" } = {}) {
  try {
    for (const model of selectedModels) {
      job.currentModel = model.id;
      const onTrial = ({ score }) => {
        job.attempted++;
        if (score.pass) job.passed++;
      };
      const report = workload.id === replayWorkload.id ? await replayFreeModel(model.id, onTrial) : await runSuite({
        taskIds: workload.tasks,
        agent: runnerByRuntime[model.runtime],
        configuration: { model: model.id, effort: "low", maxSteps: workload.maxSteps, workload: workload.id },
        maxCalls: workload.maxCalls,
        timeoutMs: workload.timeoutMs,
        exposure,
        harness,
        concurrency: model.runtime === "Claude" || model.runtime === "Codex" ? 3 : 1,
        onTrial,
      });
      const id = Date.now() + "-" + randomUUID();
      await writeReport(resultsDir, id, report);
      await writeReport(summaryDir, id, { id, title: workload.label, date: job.date, summary: publicSummary(report) });
      job.reportIds.push(id);
      if (blockedErrors.has(report.error)) {
        job.error = report.error;
        break;
      }
    }
    if (selectedModels.some(model => model.runtime === "OpenRouter")) {
      quota = await freeRequestStatus().catch(() => null);
    }
    lastJob = { ...job, status: "finished" };
  } catch (error) {
    console.error("Could not save dashboard run", error);
    lastJob = { ...job, status: "failed" };
  } finally {
    active = null;
  }
}

function reply(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}

const server = createServer(async (request, response) => {
  const host = request.headers.host;
  const allowedHosts = ["127.0.0.1:" + port, "localhost:" + port];
  if (!allowedHosts.includes(host)) return reply(response, 403, { error: "Use the local dashboard address." });
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader("content-security-policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
  try {
    const path = new URL(request.url, "http://" + host).pathname;
    if (request.method === "GET" && assets.has(path)) {
      const [file, type] = assets.get(path);
      const content = await readFile(new URL(file, publicDir));
      response.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
      return response.end(content);
    }
    if (request.method === "GET" && path === "/api/dashboard") {
      return reply(response, 200, { runners, quota, models: catalog.models, scenarioCount: tasks.length,
        active, lastJob, runs: await summaries() });
    }
    if (request.method === "POST" && path === "/api/runs") {
      if (request.headers.origin !== "http://" + host || !/^application\/json(?:;|$)/i.test(request.headers["content-type"] ?? "")) {
        return reply(response, 403, { error: "Start runs from the local dashboard." });
      }
      let raw = "";
      for await (const chunk of request) {
        raw += chunk.toString("utf8");
        if (raw.length > 4096) return reply(response, 413, { error: "Run request is too large." });
      }
      let form;
      try { form = JSON.parse(raw); }
      catch { return reply(response, 400, { error: "Provide a model and workload." }); }
      const workload = workloadOptions.find(item => item.id === form?.workload);
      const exposure = ["all", "shortlist", "discover"].includes(form?.exposure) ? form.exposure : "all";
      const harness = ["moneo", "react", "plan-execute", "verify-repair"].includes(form?.harness) ? form.harness : "moneo";
      const selectedModels = form?.model === "all-claude" ? byRuntime("Claude").slice(0, 2)
        : form?.model === "all-openai" ? byRuntime("Codex")
        : form?.model === "all-free-router" ? byRuntime("OpenRouter").filter(model => liveFreeModels.has(model.id))
        : catalog.models.filter(model => model.id === form?.model);
      if (!workload || !selectedModels.length || !selectedModels.every(model => runnerByRuntime[model.runtime])) {
        return reply(response, 400, { error: "Select a listed model and workload." });
      }
      if (selectedModels.some(model => runners[runnerByRuntime[model.runtime]].status !== "ready")) {
        return reply(response, 409, { error: "The selected runtime is not ready on this host." });
      }
      if (workload.id === replayWorkload.id && selectedModels.some(model => model.runtime !== "OpenRouter")) {
        return reply(response, 400, { error: "Evidence Replay uses OpenRouter." });
      }
      if (form?.model === "all-free-router" && workload.id !== replayWorkload.id) {
        return reply(response, 400, { error: "The all-free batch uses Evidence Replay." });
      }
      if (selectedModels.some(model => model.runtime === "OpenRouter" && !liveFreeModels.has(model.id))) {
        return reply(response, 409, { error: "The model is absent from the current zero-price catalog." });
      }
      if (active) return reply(response, 409, { error: "A benchmark run is already in progress." });
      active = {
        id: Date.now() + "-" + randomUUID(), status: "running", model: form.model,
        workload: workload.label, date: new Date().toISOString(),
        planned: workload.tasks.length * selectedModels.length, attempted: 0, passed: 0, reportIds: [],
      };
      reply(response, 202, { job: active });
      await evaluate(active, workload, selectedModels, { exposure, harness });
      return;
    }
    return reply(response, 404, { error: "Page not found." });
  } catch (error) {
    console.error("Dashboard request failed", error);
    if (!response.headersSent) reply(response, 500, { error: "Dashboard request failed." });
    else response.end();
  }
});

server.listen(port, "127.0.0.1", () => console.log(`MoneoBench Studio  http://127.0.0.1:${port}\n` +
  Object.entries(runners).map(([name, value]) => `${name}  ${value.status}`).join("\n")));
