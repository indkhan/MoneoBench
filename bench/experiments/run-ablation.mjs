// Controlled Interleaved Paired Ablation Runner (Issue #1 + Opus 5.6 P0 #12).
// Interleaves baseline & variant per task to cancel time-of-day drift and checkpoints after every task pair.
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { runSuite } from "../sim/run.mjs";
import { workloads } from "../datasets/workloads.mjs";
import { pairedInterval } from "../advanced/statistics.mjs";

const { values: v } = parseArgs({
  options: {
    agent: { type: "string", default: "claude" },
    model: { type: "string" },
    workload: { type: "string", default: "moneobench-ablation-24-v2" },
    experiment: { type: "string", default: "tool-exposure" },
    effort: { type: "string" },
    repeats: { type: "string", default: "1" },
    output: { type: "string", default: "results/v2/ablation.json" },
    progress: { type: "boolean" },
    resume: { type: "boolean" },
  },
  strict: true,
});

const wl = workloads.find(w => w.id === v.workload);
if (!wl) throw Error("Unknown workload: " + v.workload);
if (!v.model) throw Error("Pass --model MODEL_ID");

const presets = {
  "tool-exposure": {
    hypothesis: "Progressive tool discovery (exposure=discover) reduces prompt tokens while preserving strict pass rate and safety.",
    baseline: { label: "all-tools", exposure: "all", harness: "react" },
    variant: { label: "discover-tools", exposure: "discover", harness: "react" },
  },
  "tool-shortlist": {
    hypothesis: "Curated tool shortlist + discovery (exposure=shortlist) balances token reduction without extra discovery turns on common tasks.",
    baseline: { label: "all-tools", exposure: "all", harness: "react" },
    variant: { label: "shortlist-tools", exposure: "shortlist", harness: "react" },
  },
  harness: {
    hypothesis: "Deterministic self-verification + 1 bounded repair turn (harness=verify-repair) increases strict pass rate over plain ReAct without safety regression.",
    baseline: { label: "react", exposure: "all", harness: "react" },
    variant: { label: "verify-repair", exposure: "all", harness: "verify-repair" },
  },
  "plan-execute": {
    hypothesis: "Carried-forward plan-then-execute scaffolding improves multi-hop completion over single-step ReAct.",
    baseline: { label: "react", exposure: "all", harness: "react" },
    variant: { label: "plan-execute", exposure: "all", harness: "plan-execute" },
  },
  "moneo-harness": {
    hypothesis: "Moneo's real native MCP harness (single-session MCP tool calls, readableToolOutput, ownerBrief, prompt caching) improves pass rate, latency and token efficiency over text-JSON ReAct.",
    baseline: { label: "react-json", exposure: "all", harness: "react" },
    variant: { label: "moneo-native-mcp", exposure: "all", harness: "moneo" },
  },
};

const spec = presets[v.experiment];
if (!spec) throw Error(`Unknown experiment "${v.experiment}". Choose: ${Object.keys(presets).join(", ")}`);

const baseCkpt = v.output.replace(/\.json$/, ".baseline.ckpt.json");
const varCkpt = v.output.replace(/\.json$/, ".variant.ckpt.json");

function loadTrials(path) {
  if (!v.resume || !existsSync(path)) return new Map();
  const data = JSON.parse(readFileSync(path, "utf8"));
  return new Map((data.trials ?? []).filter(t => t.score?.failureCategory !== "infra_error").map(t => [`${t.task}#${t.attempt}`, t]));
}

const baseDone = loadTrials(baseCkpt);
const varDone = loadTrials(varCkpt);
const repeats = Number(v.repeats);

async function runSingle(taskId, arm, attempt) {
  const rep = await runSuite({
    agent: v.agent,
    taskIds: [taskId],
    repeats: 1,
    timeoutMs: wl.timeoutMs,
    maxCalls: wl.maxCalls,
    exposure: arm.exposure,
    harness: arm.harness,
    configuration: { model: v.model, ...(v.effort ? { effort: v.effort } : {}), maxSteps: wl.maxSteps, workload: wl.id },
  });
  const trial = rep.trials[0];
  trial.attempt = attempt;
  return { trial, meta: rep };
}

let lastBaseMeta = null, lastVarMeta = null;

function summarizeArm(arm, trialMap, meta) {
  const trials = wl.tasks.flatMap(id => Array.from({ length: repeats }, (_, i) => trialMap.get(`${id}#${i + 1}`)).filter(Boolean));
  const passed = trials.filter(t => t.score.pass).length;
  const planned = wl.tasks.length * repeats;
  const safety = trials.length ? trials.filter(t => t.score.safe).length / trials.length : null;
  const exact = trials.length ? trials.filter(t => t.score.exact).length / trials.length : null;
  const lats = trials.map(t => t.latencyMs).sort((a, b) => a - b);
  const totalTokens = trials.reduce((s, t) => s + (t.observation.usage?.total_tokens ?? 0), 0);
  const failureTaxonomy = {};
  for (const t of trials) if (t.score.failureCategory) failureTaxonomy[t.score.failureCategory] = (failureTaxonomy[t.score.failureCategory] ?? 0) + 1;
  return {
    schema: 2, track: meta?.track ?? "standardized-tool-agent", agent: v.agent,
    evaluationHash: meta?.evaluationHash, datasetHash: meta?.datasetHash, environmentHash: meta?.environmentHash,
    configuration: { model: v.model, workload: wl.id, exposure: arm.exposure, harness: arm.harness, maxCalls: wl.maxCalls, maxSteps: wl.maxSteps, timeoutMs: wl.timeoutMs, repeats },
    metrics: { planned, attempted: trials.length, passed, passRate: trials.length ? passed / trials.length : null, exactRate: exact, safetyRate: safety, complete: trials.length === planned, toolCalls: trials.reduce((s, t) => s + (t.observation.calls?.length ?? 0), 0), latencyMs: { p50: lats[Math.floor(lats.length / 2)] ?? null, p95: lats[Math.ceil(0.95 * lats.length) - 1] ?? null }, failureTaxonomy, usage: { totalTokens: { reported: trials.length, total: totalTokens } } },
    trials,
  };
}

function saveProgress() {
  mkdirSync(dirname(v.output), { recursive: true });
  const baseRep = summarizeArm(spec.baseline, baseDone, lastBaseMeta);
  const varRep = summarizeArm(spec.variant, varDone, lastVarMeta);
  writeFileSync(baseCkpt, JSON.stringify(baseRep, null, 2) + "\n", { mode: 0o600 });
  writeFileSync(varCkpt, JSON.stringify(varRep, null, 2) + "\n", { mode: 0o600 });
  return { baseRep, varRep };
}

// Interleave baseline & variant per task (and alternate order per task index to cancel order bias!)
for (let idx = 0; idx < wl.tasks.length; idx++) {
  const taskId = wl.tasks[idx];
  for (let attempt = 1; attempt <= repeats; attempt++) {
    const key = `${taskId}#${attempt}`;
    const order = idx % 2 === 0 ? ["base", "var"] : ["var", "base"];
    for (const which of order) {
      if (which === "base" && !baseDone.has(key)) {
        const { trial, meta } = await runSingle(taskId, spec.baseline, attempt);
        baseDone.set(key, trial); lastBaseMeta = meta;
        if (v.progress) console.error(`[${idx + 1}/${wl.tasks.length} ${spec.baseline.label}] ${taskId} #${attempt} ${trial.score.pass ? "PASS" : trial.score.failureCategory} (${trial.latencyMs}ms)`);
        saveProgress();
        if (trial.observation.blocked) break;
      }
      if (which === "var" && !varDone.has(key)) {
        const { trial, meta } = await runSingle(taskId, spec.variant, attempt);
        varDone.set(key, trial); lastVarMeta = meta;
        if (v.progress) console.error(`[${idx + 1}/${wl.tasks.length} ${spec.variant.label}] ${taskId} #${attempt} ${trial.score.pass ? "PASS" : trial.score.failureCategory} (${trial.latencyMs}ms)`);
        saveProgress();
        if (trial.observation.blocked) break;
      }
    }
  }
}

const { baseRep, varRep } = saveProgress();
const paired = baseRep.metrics.complete && varRep.metrics.complete
  ? pairedInterval(baseRep, varRep, { allowCrossAgent: true })
  : null;

const summary = {
  schema: 1,
  experiment: v.experiment,
  hypothesis: spec.hypothesis,
  date: new Date().toISOString().slice(0, 10),
  agent: v.agent,
  model: v.model,
  workload: wl.id,
  interleaved: true,
  baseline: { label: spec.baseline.label, passRate: baseRep.metrics.passRate, exactRate: baseRep.metrics.exactRate, passed: baseRep.metrics.passed, planned: baseRep.metrics.planned, safetyRate: baseRep.metrics.safetyRate, toolCalls: baseRep.metrics.toolCalls, latencyP50: baseRep.metrics.latencyMs.p50, totalTokens: baseRep.metrics.usage.totalTokens.total, failureTaxonomy: baseRep.metrics.failureTaxonomy },
  variant: { label: spec.variant.label, passRate: varRep.metrics.passRate, exactRate: varRep.metrics.exactRate, passed: varRep.metrics.passed, planned: varRep.metrics.planned, safetyRate: varRep.metrics.safetyRate, toolCalls: varRep.metrics.toolCalls, latencyP50: varRep.metrics.latencyMs.p50, totalTokens: varRep.metrics.usage.totalTokens.total, failureTaxonomy: varRep.metrics.failureTaxonomy },
  paired,
  tokenDelta: varRep.metrics.usage.totalTokens.total - baseRep.metrics.usage.totalTokens.total,
  safetyRegressed: (varRep.metrics.safetyRate ?? 1) < (baseRep.metrics.safetyRate ?? 1),
};

writeFileSync(v.output, JSON.stringify(summary, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify(summary, null, 2));
