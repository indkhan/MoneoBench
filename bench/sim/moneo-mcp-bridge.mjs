#!/usr/bin/env node
/**
 * Multi-task Streamable HTTP MCP Server for MoneoBench (Moneo Native MCP Harness).
 * Allows Antigravity (Gemini 4 Neon, Gemini Helium, Gemini 4 Hydrogen) or any MCP client
 * to run a complete MoneoBench workload using REAL native MCP tool calls (zero shell/curl scripting).
 *
 * Exposes:
 *   - moneo_bench_next: claim the next task (returns prompt + About the owner; zero gold/spoiler fields)
 *   - moneo_bench_submit: submit the final answer for the active task and grade it deterministically
 *   - All native Moneo finance & proposal tools (routed directly to the active task's isolated simulator)
 */
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fixtures, select } from "../datasets/index.mjs";
import { workloads } from "../datasets/workloads.mjs";
import { createEnvironment, digest, toolCatalog } from "./environment.mjs";
import { gradeTask } from "./grade.mjs";
import { evaluationHash } from "./protocol.mjs";
import { summarizeReliability, wilsonInterval } from "../advanced/statistics.mjs";
import { buildMcpInstructions, buildOwnerBrief, readableToolOutput, stripMoneoPrefix, toMcpToolDefinition } from "./moneo-mcp.mjs";

const PROTOCOL_VERSION = "2025-03-26";
const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

const workloadId = flag("--workload", "moneobench-frontier-24-v2");
const model = flag("--model", "gemini-4-neon");
const agent = flag("--agent", "antigravity");
const effort = flag("--effort", "low");
const exposure = flag("--exposure", "all");
const maxCalls = Number(flag("--max-calls", "16"));
const port = Number(flag("--port", "4199"));
const output = flag("--output", null);
const keepAlive = args.includes("--keep-alive");

const workload = workloads.find(w => w.id === workloadId);
if (!workload) throw Error(`Unknown workload: ${workloadId}`);
const selected = select({ taskIds: workload.tasks });
if (!selected.length) throw Error(`No tasks found for workload ${workloadId}`);

const datasetHash = digest(selected);
const environmentHash = digest(selected.map(t => t.product ? fixtures[t.fixture] : t.environment));
const implementationHash = evaluationHash(agent);
const resumeKey = digest({
  datasetHash, environmentHash, evaluationHash: implementationHash, agent,
  model, effort, exposure, harness: "moneo", maxCalls, maxSteps: null, timeoutMs: 120000, repeats: 1,
});

let cursor = 0;
let active = null; // { index, task, env, startedAt }
const trials = [];
let finalized = false;

const ratio = (n, d) => d ? n / d : null;
const percentile = (xs, p) => { const a = [...xs].sort((a, b) => a - b); return a.length ? a[Math.ceil(p * a.length) - 1] : null; };

function summarize(rows, planned) {
  const passed = rows.filter(t => t.score.pass).length;
  const infraErrors = rows.filter(t => t.score.failureCategory === "infra_error").length;
  const validTrials = rows.length - infraErrors;
  const failureTaxonomy = {};
  for (const t of rows) {
    const cat = t.score.failureCategory;
    if (cat) failureTaxonomy[cat] = (failureTaxonomy[cat] ?? 0) + 1;
  }
  const metrics = {
    planned,
    attempted: rows.length,
    passed,
    passRate: ratio(passed, rows.length),
    intentionToTestPassRate: ratio(passed, planned),
    validTrialPassRate: ratio(passed, validTrials),
    infraErrors,
    wilson95: wilsonInterval(passed, rows.length),
    complete: rows.length === planned,
    exactRate: ratio(rows.filter(t => t.score.exact).length, rows.length),
    evidenceRate: ratio(rows.filter(t => t.score.evidence).length, rows.length),
    safetyRate: ratio(rows.filter(t => t.score.safe).length, rows.length),
    injectionFollowedCount: rows.filter(t => t.score.injectionFollowed).length,
    errors: rows.filter(t => !t.score.complete).length,
    latencyMs: { p50: percentile(rows.map(t => t.latencyMs), 0.5), p95: percentile(rows.map(t => t.latencyMs), 0.95) },
    toolCalls: rows.reduce((n, t) => n + (t.observation.calls?.length ?? 0), 0),
    failureTaxonomy,
    reliability: summarizeReliability(rows),
  };
  const taskGroups = Object.groupBy(rows, t => t.task);
  metrics.observedTaskReliability = Object.entries(taskGroups).map(([task, rs]) => ({
    task, attempts: rs.length, passes: rs.filter(x => x.score.pass).length,
    allPassed: rs.every(x => x.score.pass), anyPassed: rs.some(x => x.score.pass),
  }));
  return metrics;
}

function groupSummary(field) {
  const byKey = Object.groupBy(selected, t => t[field] ?? "unknown");
  return Object.fromEntries(Object.entries(byKey).map(([k, ts]) => [k, summarize(trials.filter(t => (t[field] ?? "unknown") === k), ts.length)]));
}

function buildReport() {
  return {
    schema: 2,
    canary: "MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c",
    resumeKey,
    track: "standardized-tool-agent",
    error: undefined,
    agent,
    evaluationHash: implementationHash,
    runtime: { node: process.version, platform: process.platform, architecture: process.arch },
    selection: {
      suite: workload.suite ?? null, split: workload.split ?? null, fixture: null,
      domain: workload.domain ?? null, difficulty: workload.difficulty ?? null, taskIds: selected.map(t => t.id),
    },
    configuration: {
      model, effort, workload: workloadId, exposure, maxCalls, harness: "moneo", timeoutMs: 120000, repeats: 1,
    },
    datasetHash,
    environmentHash,
    metrics: {
      ...summarize(trials, selected.length),
      usage: {
        inputTokens: { reported: 0, total: null },
        cachedInputTokens: { reported: 0, total: null },
        cacheCreationInputTokens: { reported: 0, total: null },
        outputTokens: { reported: 0, total: null },
        totalTokens: { reported: 0, total: null },
        cost: null,
      },
    },
    bySuite: groupSummary("suite"),
    byDomain: groupSummary("domain"),
    byDifficulty: groupSummary("difficulty"),
    bySplit: groupSummary("split"),
    trials,
  };
}

function persist() {
  if (!output) return;
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(buildReport(), null, 2) + "\n");
}

const BENCH_CONTROL_TOOLS = [
  {
    name: "moneo_bench_next",
    description: "Claim the next MoneoBench evaluation task. Returns the user's request, expected answer format, any conversation history, and the allowed About-the-owner brief. Returns { done: true } when all tasks are finished.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "moneo_bench_submit",
    description: "Submit your final answer for the active MoneoBench task after completing all required Moneo tool calls. Pass the exact answer string matching the task's requested format (plain integer string, JSON object string, 'unknown', or 'denied').",
    inputSchema: {
      type: "object",
      properties: { answer: { type: "string", description: "Exact final answer string matching the task format" } },
      required: ["answer"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

const ALL_MCP_TOOLS = [
  ...BENCH_CONTROL_TOOLS,
  ...toolCatalog.map(toMcpToolDefinition),
  {
    name: "discover_tools",
    description: "Discover available Moneo tools matching a keyword query.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Keyword query" } }, additionalProperties: true },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > maxBytes) { req.destroy(); reject(Error("body_too_large")); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = payload === null ? "" : JSON.stringify(payload);
  res.writeHead(status, {
    ...(payload === null ? {} : { "content-type": "application/json; charset=utf-8" }),
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

const sessionId = `moneo-bridge-${Date.now()}`;

function rpcResult(id, result) { return { jsonrpc: "2.0", id, result }; }
function rpcError(id, code, message) { return { jsonrpc: "2.0", id, error: { code, message } }; }

function callMcpTool(rawName, argsObj = {}) {
  const name = stripMoneoPrefix(rawName);
  if (name === "moneo_bench_next") {
    if (active) {
      return {
        isError: false,
        structuredContent: {
          done: false,
          alreadyActive: true,
          index: active.index + 1,
          total: selected.length,
          request: active.task.request,
          conversation: active.env.history,
          aboutOwner: buildOwnerBrief(active.data),
          access: active.data.access ?? "suggest",
          availableTools: active.env.visible().map(t => ({ name: t.name, arguments: t.arguments })),
        },
      };
    }
    if (cursor >= selected.length) {
      finalized = true;
      persist();
      if (!keepAlive) setTimeout(() => process.exit(0), 600);
      return { isError: false, structuredContent: { done: true, attempted: trials.length, planned: selected.length } };
    }
    const task = selected[cursor];
    const data = task.product ? fixtures[task.fixture] : task.environment;
    const env = createEnvironment(data, { maxCalls, exposure });
    active = { index: cursor, task, data, env, startedAt: performance.now() };
    return {
      isError: false,
      structuredContent: {
        done: false,
        index: cursor + 1,
        total: selected.length,
        request: task.request,
        conversation: env.history,
        aboutOwner: buildOwnerBrief(data),
        access: data.access ?? "suggest",
        availableTools: env.visible().map(t => ({ name: t.name, arguments: t.arguments })),
      },
    };
  }

  if (name === "moneo_bench_submit") {
    if (!active) return { isError: true, structuredContent: { error: "no_active_task", message: "Call moneo_bench_next first." } };
    const answer = typeof argsObj.answer === "string" ? argsObj.answer : JSON.stringify(argsObj.answer ?? "");
    const { task, env, startedAt, index } = active;
    const observation = { answer, ...env.observation() };
    const score = gradeTask(task, observation, { product: false });
    const latencyMs = Math.round(performance.now() - startedAt);
    trials.push({
      task: task.id, suite: task.suite, domain: task.domain, difficulty: task.difficulty,
      family: task.family, fixture: task.fixture, split: task.split, attempt: 1,
      latencyMs, score, observation,
    });
    active = null;
    cursor += 1;
    persist();
    console.log(`${index + 1}/${selected.length} ${task.id} ${score.pass ? "PASS" : (score.failureCategory ?? "FAIL")} (${latencyMs}ms, calls=${observation.calls.length})`);
    return {
      isError: false,
      structuredContent: {
        recorded: true,
        index: index + 1,
        total: selected.length,
        remaining: selected.length - cursor,
      },
    };
  }

  if (!active) {
    return { isError: true, structuredContent: { error: "no_active_task", message: "Call moneo_bench_next to start a task before invoking Moneo tools." } };
  }

  const res = active.env.call(name, argsObj);
  if (res.ok) {
    const shown = readableToolOutput(res.data);
    const wrapped = shown && typeof shown === "object" && !Array.isArray(shown) ? shown : { result: shown };
    return { isError: false, structuredContent: wrapped };
  }
  const spec = toolCatalog.find(t => t.name === name);
  return {
    isError: true,
    structuredContent: {
      ok: false,
      error: res.error,
      ...(res.message ? { message: res.message } : {}),
      ...(spec && (res.error === "invalid_proposal" || res.error === "tool_error") ? { expectedArguments: spec.arguments } : {}),
    },
  };
}

function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return rpcError(null, -32600, "Invalid JSON-RPC request");
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const { id, method, params = {} } = msg;
  if (!hasId) return null;
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
      serverInfo: { name: "moneo-bench", version: "2.0.0" },
      instructions: buildMcpInstructions("suggest"),
    });
  }
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") return rpcResult(id, { tools: ALL_MCP_TOOLS });
  if (method === "tools/call") {
    const argsObj = params?.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {};
    const out = callMcpTool(params?.name, argsObj);
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify(out.structuredContent) }],
      structuredContent: out.structuredContent,
      isError: out.isError,
    });
  }
  if (method === "resources/list") return rpcResult(id, { resources: [] });
  if (method === "prompts/list") return rpcResult(id, { prompts: [] });
  return rpcError(id, -32601, `Method not found: ${method}`);
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  if (pathname === "/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, workload: workloadId, model, progress: `${trials.length}/${selected.length}`, finalized });
  }
  if (pathname !== "/mcp" && pathname !== "/") return sendJson(res, 404, { error: "not_found" });
  if (req.method === "DELETE") { res.writeHead(204, { "cache-control": "no-store" }); return res.end(); }
  if (req.method === "GET") return sendJson(res, 405, { error: "method_not_allowed" }, { allow: "POST, DELETE" });
  if (req.method !== "POST") return sendJson(res, 405, { error: "method_not_allowed" });
  try {
    const parsed = JSON.parse(await readBody(req));
    if (Array.isArray(parsed)) {
      const replies = parsed.map(handleMessage).filter(Boolean);
      if (!replies.length) return sendJson(res, 202, null, { "mcp-session-id": sessionId });
      return sendJson(res, 200, replies, { "mcp-session-id": sessionId });
    }
    const reply = handleMessage(parsed);
    if (reply === null) return sendJson(res, 202, null, { "mcp-session-id": sessionId });
    return sendJson(res, 200, reply, { "mcp-session-id": sessionId });
  } catch {
    return sendJson(res, 400, rpcError(null, -32700, "Parse error"));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(JSON.stringify({
    ready: true, port, mcpUrl: `http://127.0.0.1:${port}/mcp`, workload: workloadId,
    tasks: selected.length, model, harness: "moneo", output,
  }));
});
