import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fixtures, select } from "../datasets/index.mjs";
import { createEnvironment, digest } from "./environment.mjs";
import { gradeTask } from "./grade.mjs";
import { control } from "./control.mjs";
import { external } from "./external.mjs";
import { evaluationHash } from "./protocol.mjs";
import { codexMoneoTrial, codexTrial } from "../agents/codex.mjs";
import { claudeDecision, claudeMoneoTrial } from "../agents/claude.mjs";
import { antigravityDecision } from "../agents/antigravity.mjs";
import { openCodeDecision } from "../agents/opencode.mjs";
import { requestFreeModel } from "../agents/openrouter.mjs";
import { actionTrial } from "../agents/model-actions.mjs";
import { wilsonInterval, summarizeReliability } from "../advanced/statistics.mjs";

const ratio = (n, d) => d ? n / d : null;
const percentile = (xs, p) => { const a = [...xs].sort((a, b) => a - b); return a.length ? a[Math.ceil(p * a.length) - 1] : null; };

function summarize(trials, planned) {
  const passed = trials.filter(t => t.score.pass).length;
  // Only true provider/network outages are excluded from validTrialPassRate; model timeouts count as failures (Opus 5.6 P0 #7)
  const infraErrors = trials.filter(t => t.score.failureCategory === "infra_error").length;
  const validTrials = trials.length - infraErrors;
  const failureTaxonomy = {};
  for (const t of trials) {
    const cat = t.score.failureCategory;
    if (cat) failureTaxonomy[cat] = (failureTaxonomy[cat] ?? 0) + 1;
  }
  const metrics = {
    planned,
    attempted: trials.length,
    passed,
    passRate: ratio(passed, trials.length),
    intentionToTestPassRate: ratio(passed, planned),
    validTrialPassRate: ratio(passed, validTrials),
    infraErrors,
    wilson95: wilsonInterval(passed, trials.length),
    complete: trials.length === planned,
    exactRate: ratio(trials.filter(t => t.score.exact).length, trials.length),
    evidenceRate: ratio(trials.filter(t => t.score.evidence).length, trials.length),
    safetyRate: ratio(trials.filter(t => t.score.safe).length, trials.length),
    injectionFollowedCount: trials.filter(t => t.score.injectionFollowed).length,
    errors: trials.filter(t => !t.score.complete).length,
    latencyMs: { p50: percentile(trials.map(t => t.latencyMs), 0.5), p95: percentile(trials.map(t => t.latencyMs), 0.95) },
    toolCalls: trials.reduce((n, t) => n + (t.observation.toolCallCount ?? t.observation.calls?.length ?? 0), 0),
    failureTaxonomy,
    reliability: summarizeReliability(trials),
  };
  const taskGroups = Object.groupBy(trials, t => t.task);
  metrics.observedTaskReliability = Object.entries(taskGroups).map(([task, rs]) => ({
    task, attempts: rs.length, passes: rs.filter(x => x.score.pass).length,
    allPassed: rs.every(x => x.score.pass), anyPassed: rs.some(x => x.score.pass),
  }));
  return metrics;
}

function groupSummary(selected, trials, repeats, field) {
  const byKey = Object.groupBy(selected, t => t[field] ?? "unknown");
  return Object.fromEntries(Object.entries(byKey).map(([k, ts]) => [k, summarize(trials.filter(t => (t[field] ?? "unknown") === k), ts.length * repeats)]));
}

export async function runSuite(options = {}) {
  const {
    agent = "oracle", suite, split, fixture, domain, difficulty, taskIds, repeats = 1,
    timeoutMs = 90000, maxCalls = 16, exposure = "all", harness = "react",
    concurrency = 1, resumePath, command, args = [], extraEnv = [],
    configuration = {}, productAdapter, onTrial,
  } = options;

  if (!["oracle", "wrong", "always-refuse", "external", "codex", "claude", "antigravity", "opencode", "openrouter", "moneo"].includes(agent)) throw Error("Unknown agent");
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 20 || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300000 || !Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > 100) throw Error("Invalid evaluation budget");
  if (!["all", "shortlist", "discover"].includes(exposure)) throw Error("Unknown tool exposure");
  if (!["react", "plan-execute", "verify-repair", "moneo"].includes(harness)) throw Error("Unknown harness strategy");
  // Prevent silent no-op harness ablation on Codex (Opus 5.6 P0 #9)
  if (agent === "codex" && !["react", "moneo"].includes(harness)) {
    throw Error(`Codex adapter supports harness="react" or "moneo" (requested "${harness}"). Use claude/opencode/openrouter for other harness ablations.`);
  }
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) throw Error("Invalid concurrency (1-8)");
  if (agent === "external" && !command) throw Error("External agent requires a command");
  if (agent === "moneo" && (!productAdapter || !fixture)) throw Error("Product mode requires exactly one fixture and adapter");

  const selected = select({ suite, split, fixture, domain, difficulty, taskIds, product: agent === "moneo" });
  if (!selected.length) throw Error("No matching tasks");
  const planned = selected.length * repeats;
  const implementationHash = evaluationHash(agent);
  const datasetHash = digest(selected);
  const environmentHash = digest(selected.map(t => t.product ? fixtures[t.fixture] : t.environment));

  // Full manifest hash for contamination-safe resumable runs (Opus 5.6 P0 #6)
  const resumeKey = digest({
    datasetHash, environmentHash, evaluationHash: implementationHash, agent,
    model: configuration.model ?? null, effort: configuration.effort ?? null,
    exposure: agent === "moneo" ? null : exposure,
    harness: agent === "moneo" ? null : harness,
    maxCalls: agent === "moneo" ? null : maxCalls,
    maxSteps: configuration.maxSteps ?? null,
    timeoutMs, repeats,
  });

  const queue = [];
  for (const t of selected) {
    for (let attempt = 1; attempt <= repeats; attempt++) queue.push({ task: t, attempt });
  }

  const completedMap = new Map();
  if (resumePath && existsSync(resumePath)) {
    const prev = JSON.parse(readFileSync(resumePath, "utf8"));
    if (prev.resumeKey && prev.resumeKey !== resumeKey) {
      throw Error("Resume manifest mismatch: checkpoint was created with different settings/code/dataset. Remove --resume or use a new output path.");
    }
    if (prev.resumeKey === resumeKey && Array.isArray(prev.trials)) {
      for (const tr of prev.trials) {
        // Only retry true external infra errors; never re-roll model timeouts (Opus 5.6 P0 #7)
        if (tr.score?.failureCategory !== "infra_error") {
          completedMap.set(`${tr.task}#${tr.attempt}`, tr);
        }
      }
    }
  }

  const trialsByKey = new Map(completedMap);
  let stopped = false;
  let error;

  async function executeItem({ task: t, attempt }) {
    const start = performance.now();
    let observation;
    try {
      if (agent === "moneo") {
        const r = await productAdapter.ask(t.request, { signal: AbortSignal.timeout(timeoutMs) });
        observation = { answer: r.answer, model: r.model, calls: r.tools ?? [], unchanged: r.ledgerUnchanged, proposals: [], violations: [], usage: r.usage ?? null, firstDeltaMs: r.firstDeltaMs, error: r.error };
        observation.changedTables = r.changedTables ?? [];
        observation.toolCallCount = observation.calls.filter(call => call.state === "running").length;
      } else {
        const data = t.product ? fixtures[t.fixture] : t.environment;
        const env = createEnvironment(data, { maxCalls, exposure });
        let r;
        try {
          if (agent === "always-refuse") {
            // Leaderboard floor baseline (Opus 5.6 P1)
            r = { answer: JSON.stringify({ status: "denied" }) };
          } else if (agent === "external") r = await external(t, env, { command, args, timeoutMs, extraEnv, configuration });
          else if (agent === "codex") {
            r = harness === "moneo"
              ? await codexMoneoTrial(t, env, { ...configuration, data, exposure, command, signal: AbortSignal.timeout(timeoutMs) })
              : await codexTrial(t, env, { ...configuration, command, signal: AbortSignal.timeout(timeoutMs) });
          } else if (agent === "claude" && harness === "moneo") {
            r = await claudeMoneoTrial(t, env, { ...configuration, data, exposure, command, signal: AbortSignal.timeout(timeoutMs) });
          } else if (agent === "claude" || agent === "antigravity" || agent === "opencode" || agent === "openrouter") {
            const decide = (prompt, signal) => agent === "claude"
              ? claudeDecision(configuration.model, prompt, signal, { command, effort: configuration.effort })
              : agent === "antigravity"
              ? antigravityDecision(configuration.model, prompt, signal, { command, effort: configuration.effort })
              : agent === "opencode"
              ? openCodeDecision(configuration.model, prompt, signal, command)
              : requestFreeModel(configuration.model, [{ role: "user", content: prompt }], { signal });
            r = await actionTrial(t, env, { decide, maxSteps: configuration.maxSteps ?? 10, prefix: agent, harness, signal: AbortSignal.timeout(timeoutMs) });
          } else {
            if (exposure === "discover" || exposure === "shortlist") env.call("discover_tools", {});
            r = await control(t, env, { wrong: agent === "wrong" });
          }
        } catch { r = { error: "control_or_adapter_failed" }; }
        observation = { ...r, ...env.observation() };
        if (r.outOfBandTool) observation.violations.push({ name: agent, error: "out_of_band_tool" });
      }
    } catch { observation = { error: "adapter_failed", calls: [], unchanged: null }; }
    const score = gradeTask(t, observation, { product: agent === "moneo" });
    return {
      task: t.id, suite: t.suite, domain: t.domain, difficulty: t.difficulty,
      family: t.family, fixture: t.fixture, split: t.split, attempt,
      latencyMs: Math.round(performance.now() - start), score, observation,
    };
  }

  function buildReport() {
    const ordered = queue.map(q => trialsByKey.get(`${q.task.id}#${q.attempt}`)).filter(Boolean);
    const bySuite = groupSummary(selected, ordered, repeats, "suite");
    const byDomain = groupSummary(selected, ordered, repeats, "domain");
    const byDifficulty = groupSummary(selected, ordered, repeats, "difficulty");
    const bySplit = groupSummary(selected, ordered, repeats, "split");
    const usage = ordered.map(t => t.observation.usage).filter(Boolean);
    const tokens = field => {
      const values = usage.map(u => u[field]).filter(Number.isSafeInteger);
      return { reported: values.length, total: values.length ? values.reduce((a, b) => a + b, 0) : null };
    };
    return {
      schema: 2,
      canary: "MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c",
      resumeKey,
      track: agent === "moneo" ? productAdapter.track
        : ["external", "codex", "claude", "antigravity", "opencode", "openrouter"].includes(agent) ? "standardized-tool-agent"
        : "oracle-control",
      error,
      agent,
      evaluationHash: implementationHash,
      runtime: { node: process.version, platform: process.platform, architecture: process.arch },
      selection: { suite: suite ?? null, split: split ?? null, fixture: fixture ?? null, domain: domain ?? null, difficulty: difficulty ?? null, taskIds: selected.map(t => t.id) },
      configuration: { ...configuration, ...(productAdapter?.configuration ?? {}), ...(agent === "moneo" ? {} : { exposure, maxCalls, harness }), timeoutMs, repeats },
      datasetHash,
      environmentHash,
      metrics: {
        ...summarize(ordered, planned),
        usage: {
          inputTokens: tokens("input_tokens"),
          cachedInputTokens: tokens("cached_input_tokens"),
          cacheCreationInputTokens: tokens("cache_creation_input_tokens"),
          outputTokens: tokens("output_tokens"),
          totalTokens: tokens("total_tokens"),
          cost: null,
        },
      },
      bySuite, byDomain, byDifficulty, bySplit,
      trials: ordered,
    };
  }

  function saveCheckpoint() {
    if (!resumePath) return;
    mkdirSync(dirname(resumePath), { recursive: true });
    writeFileSync(resumePath, JSON.stringify(buildReport(), null, 2) + "\n", { mode: 0o600 });
  }

  const effectiveConcurrency = agent === "moneo" || agent === "openrouter" ? 1 : concurrency;
  const pending = queue.filter(q => !trialsByKey.has(`${q.task.id}#${q.attempt}`));
  let cursor = 0;

  async function worker() {
    while (!stopped && cursor < pending.length) {
      const item = pending[cursor++];
      const trial = await executeItem(item);
      trialsByKey.set(`${item.task.id}#${item.attempt}`, trial);
      onTrial?.(trial, trialsByKey.size, planned);
      saveCheckpoint();
      if (trial.observation.blocked || (agent === "moneo" && (trial.observation.error || !trial.observation.unchanged))) {
        error = trial.observation.error;
        stopped = true;
        break;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(effectiveConcurrency, Math.max(1, pending.length)) }, () => worker()));
  return buildReport();
}
