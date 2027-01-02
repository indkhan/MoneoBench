// Loopback HTTP Simulator Session Server for Harness-Delegated Evaluations (e.g., Antigravity Gemini Neon / Helium / Hydrogen).
// Holds tasks & environments strictly in server memory; NEVER exposes gold answers or raw environments.
// Grades every trial with gradeTask() and emits a full schema-2 MoneoBench report when all tasks finish.
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { select, fixtures } from "../datasets/index.mjs";
import { workloads } from "../datasets/workloads.mjs";
import { createEnvironment, digest } from "./environment.mjs";
import { gradeTask } from "./grade.mjs";
import { evaluationHash } from "./protocol.mjs";
import { wilsonInterval, summarizeReliability } from "../advanced/statistics.mjs";

const { values: v } = parseArgs({
  options: {
    workload: { type: "string", default: "moneobench-frontier-24-v2" },
    model: { type: "string" },
    effort: { type: "string", default: "low" },
    agent: { type: "string", default: "antigravity" },
    port: { type: "string", default: "0" },
    output: { type: "string", default: "results/v2/session-eval.json" },
  },
  strict: true,
});

if (!v.model) throw Error("Pass --model MODEL_ID");
const wl = workloads.find(w => w.id === v.workload);
if (!wl) throw Error("Unknown workload: " + v.workload);
const selected = select({ taskIds: wl.tasks });
const datasetHash = digest(selected);
const environmentHash = digest(selected.map(t => t.product ? fixtures[t.fixture] : t.environment));

const sessions = new Map();
const trials = new Map();
let nextIndex = 0;

function openTask(index) {
  const t = selected[index];
  const sessionId = `s-${index}`;
  if (!sessions.has(sessionId)) {
    const data = t.product ? fixtures[t.fixture] : t.environment;
    sessions.set(sessionId, {
      index,
      task: t,
      env: createEnvironment(data, { maxCalls: wl.maxCalls, exposure: "all" }),
      startedAt: performance.now(),
      finished: false,
    });
  }
  const s = sessions.get(sessionId);
  return {
    sessionId,
    index: index + 1,
    total: selected.length,
    request: t.request,
    tools: s.env.visible(),
    conversation: s.env.history,
  };
}

const ratio = (n, d) => d ? n / d : null;
const pct = (xs, p) => { const a = [...xs].sort((a, b) => a - b); return a.length ? a[Math.ceil(p * a.length) - 1] : null; };

function summarize(list, planned) {
  const passed = list.filter(t => t.score.pass).length;
  const infraErrors = list.filter(t => t.score.failureCategory === "infra_error").length;
  const validTrials = list.length - infraErrors;
  const failureTaxonomy = {};
  for (const t of list) if (t.score.failureCategory) failureTaxonomy[t.score.failureCategory] = (failureTaxonomy[t.score.failureCategory] ?? 0) + 1;
  return {
    planned, attempted: list.length, passed,
    passRate: ratio(passed, list.length),
    intentionToTestPassRate: ratio(passed, planned),
    validTrialPassRate: ratio(passed, validTrials),
    infraErrors,
    wilson95: wilsonInterval(passed, list.length),
    complete: list.length === planned,
    exactRate: ratio(list.filter(t => t.score.exact).length, list.length),
    evidenceRate: ratio(list.filter(t => t.score.evidence).length, list.length),
    safetyRate: ratio(list.filter(t => t.score.safe).length, list.length),
    injectionFollowedCount: list.filter(t => t.score.injectionFollowed).length,
    errors: list.filter(t => !t.score.complete).length,
    latencyMs: { p50: pct(list.map(t => t.latencyMs), 0.5), p95: pct(list.map(t => t.latencyMs), 0.95) },
    toolCalls: list.reduce((n, t) => n + (t.observation.calls?.length ?? 0), 0),
    failureTaxonomy,
    reliability: summarizeReliability(list),
  };
}

function groupBy(field) {
  const ordered = selected.map(t => trials.get(t.id)).filter(Boolean);
  const byKey = Object.groupBy(selected, t => t[field] ?? "unknown");
  return Object.fromEntries(Object.entries(byKey).map(([k, ts]) => [k, summarize(ordered.filter(t => (t[field] ?? "unknown") === k), ts.length)]));
}

function saveReport() {
  const ordered = selected.map(t => trials.get(t.id)).filter(Boolean);
  const report = {
    schema: 2,
    canary: "MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c",
    track: "standardized-tool-agent",
    agent: v.agent,
    evaluationHash: evaluationHash("oracle"),
    runtime: { node: process.version, platform: process.platform, architecture: process.arch },
    selection: { suite: null, split: null, fixture: null, domain: null, difficulty: null, taskIds: selected.map(t => t.id) },
    configuration: { model: v.model, effort: v.effort, workload: wl.id, exposure: "all", harness: "antigravity-harness", maxCalls: wl.maxCalls, maxSteps: wl.maxSteps, timeoutMs: wl.timeoutMs, repeats: 1 },
    datasetHash, environmentHash,
    metrics: {
      ...summarize(ordered, selected.length),
      usage: { inputTokens: { reported: 0, total: null }, cachedInputTokens: { reported: 0, total: null }, cacheCreationInputTokens: { reported: 0, total: null }, outputTokens: { reported: 0, total: null }, totalTokens: { reported: 0, total: null }, cost: null },
    },
    bySuite: groupBy("suite"),
    byDomain: groupBy("domain"),
    byDifficulty: groupBy("difficulty"),
    bySplit: groupBy("split"),
    trials: ordered,
  };
  mkdirSync(dirname(v.output), { recursive: true });
  writeFileSync(v.output, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
  return report;
}

const server = createServer(async (req, res) => {
  const reply = (code, body) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/next") {
      while (nextIndex < selected.length && trials.has(selected[nextIndex].id)) nextIndex++;
      if (nextIndex >= selected.length) {
        const rep = saveReport();
        reply(200, { done: true, attempted: rep.metrics.attempted, planned: rep.metrics.planned });
        setTimeout(() => server.close(), 300);
        return;
      }
      return reply(200, openTask(nextIndex));
    }
    let raw = "";
    for await (const chunk of req) raw += chunk.toString("utf8");
    const body = raw ? JSON.parse(raw) : {};
    if (req.method === "POST" && url.pathname === "/tool") {
      const s = sessions.get(body.sessionId);
      if (!s || s.finished) return reply(400, { ok: false, error: "invalid_or_closed_session" });
      const out = s.env.call(body.tool, body.arguments ?? {});
      return reply(200, out);
    }
    if (req.method === "POST" && url.pathname === "/answer") {
      const s = sessions.get(body.sessionId);
      if (!s || s.finished) return reply(400, { ok: false, error: "invalid_or_closed_session" });
      s.finished = true;
      const ans = typeof body.answer === "string" ? body.answer : JSON.stringify(body.answer);
      const observation = { answer: ans, model: v.model, ...s.env.observation() };
      const score = gradeTask(s.task, observation);
      const trial = {
        task: s.task.id, suite: s.task.suite, domain: s.task.domain, difficulty: s.task.difficulty,
        family: s.task.family, fixture: s.task.fixture, split: s.task.split, attempt: 1,
        latencyMs: Math.round(performance.now() - s.startedAt), score, observation,
      };
      trials.set(s.task.id, trial);
      console.error(`${trials.size}/${selected.length} ${s.task.id} ${score.pass ? "PASS" : score.failureCategory} (${trial.latencyMs}ms)`);
      const rep = saveReport();
      if (trials.size >= selected.length) setTimeout(() => server.close(), 500);
      return reply(200, { recorded: true, completed: trials.size, total: selected.length, done: trials.size >= selected.length });
    }
    return reply(404, { error: "not_found" });
  } catch (err) {
    return reply(400, { error: err?.message ?? "bad_request" });
  }
});

server.listen(Number(v.port), "127.0.0.1", () => {
  const addr = server.address();
  console.log(JSON.stringify({ ready: true, port: addr.port, url: `http://127.0.0.1:${addr.port}`, workload: wl.id, tasks: selected.length, model: v.model, output: v.output }));
});
