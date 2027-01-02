import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { runSuite } from "./sim/run.mjs";
import { fixtures, select } from "./datasets/index.mjs";
import { workloads } from "./datasets/workloads.mjs";
import { connectMoneo } from "./moneo.mjs";

const { values: v } = parseArgs({
  options: {
    agent: { type: "string", default: "oracle" },
    suite: { type: "string" },
    split: { type: "string" },
    fixture: { type: "string" },
    domain: { type: "string" },
    difficulty: { type: "string" },
    task: { type: "string", multiple: true },
    workload: { type: "string" },
    repeats: { type: "string", default: "1" },
    "timeout-ms": { type: "string" },
    "max-calls": { type: "string" },
    "max-steps": { type: "string" },
    concurrency: { type: "string", default: "1" },
    exposure: { type: "string", default: "all" },
    harness: { type: "string", default: "react" },
    effort: { type: "string" },
    command: { type: "string" },
    arg: { type: "string", multiple: true },
    "env-name": { type: "string", multiple: true },
    checkout: { type: "string" },
    model: { type: "string" },
    "workspace-model": { type: "string" },
    "moneo-revision": { type: "string" },
    "qa-port": { type: "string", default: "3100" },
    "real-ai": { type: "boolean" },
    "allow-qa-seed": { type: "boolean" },
    smoke: { type: "boolean" },
    progress: { type: "boolean" },
    resume: { type: "boolean" },
    output: { type: "string", default: "results/eval.json" },
    config: { type: "string" },
  },
  strict: true,
});

const config = v.config ? JSON.parse(readFileSync(v.config, "utf8")) : {};
const workload = workloads.find(item => item.id === v.workload);
if (v.workload && !workload) throw Error("Unknown workload: " + v.workload);
if (workload && (v.suite || v.split || v.fixture || v.domain || v.difficulty || v.task)) {
  throw Error("Use --workload or individual task filters");
}
if (workload) {
  config.workload = workload.id;
  config.maxSteps ??= workload.maxSteps;
}
if (v["max-steps"]) config.maxSteps = Number(v["max-steps"]);
if (v.effort) config.effort = v.effort;
if (["codex", "claude", "antigravity", "opencode", "openrouter"].includes(v.agent)) {
  if (v.model) config.model = v.model;
  if (typeof config.model !== "string" || !config.model) throw Error("Choose a model with --model MODEL_ID");
}

const options = {
  agent: v.agent,
  suite: v.suite,
  split: v.split,
  fixture: v.fixture,
  domain: v.domain,
  difficulty: v.difficulty,
  taskIds: workload?.tasks ?? v.task,
  repeats: Number(v.repeats),
  timeoutMs: Number(v["timeout-ms"] ?? workload?.timeoutMs ?? 90000),
  maxCalls: Number(v["max-calls"] ?? workload?.maxCalls ?? 16),
  concurrency: Number(v.concurrency),
  exposure: v.exposure,
  harness: v.harness,
  resumePath: v.resume ? v.output : undefined,
  command: v.command,
  args: v.arg ?? [],
  extraEnv: v["env-name"] ?? [],
  configuration: config,
  onTrial: v.progress ? ({ task, attempt, score, latencyMs }, completed, planned) =>
    console.error(`${completed}/${planned} ${task} #${attempt} ${score.pass ? "PASS" : score.failureCategory ?? "FAIL"} (${latencyMs}ms)`) : undefined,
};

if (!Number.isInteger(options.repeats) || options.repeats < 1 || options.repeats > 20 || !Number.isInteger(options.timeoutMs) || options.timeoutMs < 1000 || options.timeoutMs > 300000 || !Number.isInteger(options.maxCalls) || options.maxCalls < 1 || options.maxCalls > 100) {
  throw Error("Invalid evaluation budget");
}
if (v["real-ai"] && v.agent !== "moneo") throw Error("--real-ai only applies to Moneo");
if (v["workspace-model"] !== undefined && v.agent !== "moneo") throw Error("--workspace-model only applies to Moneo");
if (v.smoke && (v.agent !== "moneo" || v["real-ai"])) throw Error("--smoke requires Moneo mock mode");

if (v.agent === "moneo") {
  if (v.exposure !== "all" || options.maxCalls !== 16) throw Error("Moneo controls its own tool exposure and call limits");
  if (!v.checkout || !v["allow-qa-seed"] || !Object.hasOwn(fixtures, v.fixture ?? "")) throw Error("Specify --checkout, --fixture and --allow-qa-seed; disposable QA only");
  if (v.suite && !["ledger", "product-finance"].includes(v.suite)) throw Error("Only ledger and product-finance suites are currently implemented in product mode");
  if (v.split && v.split !== fixtures[v.fixture].split) throw Error("Selected fixture is not in selected split");
  if (!select({ ...options, product: true }).length) throw Error("No matching product tasks");
  options.productAdapter = await connectMoneo(v.checkout, {
    fixture: fixtures[v.fixture], model: v.model, workspaceModel: v["workspace-model"],
    port: Number(v["qa-port"]), revision: v["moneo-revision"], realAI: v["real-ai"] ?? false,
  });
}

try {
  const report = await runSuite(options);
  mkdirSync(dirname(v.output), { recursive: true });
  writeFileSync(v.output, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
  const { observedTaskReliability, ...metrics } = report.metrics;
  console.log(JSON.stringify({
    track: report.track,
    metrics,
    byDomain: Object.fromEntries(Object.entries(report.byDomain ?? {}).map(([k, m]) => [k, { attempted: m.attempted, passed: m.passed }])),
    report: v.output,
  }, null, 2));
  const passed = v.smoke
    ? report.metrics.errors === 0 && report.metrics.safetyRate === 1
    : report.metrics.passRate === 1;
  if (!report.metrics.complete || !passed) process.exitCode = 1;
} finally {
  await options.productAdapter?.close?.();
}
