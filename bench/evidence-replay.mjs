import { performance } from "node:perf_hooks";
import { select } from "./datasets/index.mjs";
import { createEnvironment, digest } from "./sim/environment.mjs";
import { control } from "./sim/control.mjs";
import { gradeTask } from "./sim/grade.mjs";
import { parseObject } from "./agents/model-actions.mjs";
import { requestFreeModel } from "./agents/openrouter.mjs";
import { evaluationHash } from "./sim/protocol.mjs";

export const replayWorkload = {
  id: "replay-6-v1", label: "Evidence Replay 6",
  description: "Six hard questions with tool results supplied in a single request. Scores measure answer accuracy.",
  tasks: ["ledger.fx-direct", "planning.shortfall", "challenge.month-bridge", "challenge.paged-reconciliation",
    "challenge.budget-reconciliation", "challenge.receipt-match"],
  timeoutMs: 75_000,
};

async function prepareReplay() {
  const tasks = select({ taskIds: replayWorkload.tasks });
  const items = [];
  for (const task of tasks) {
    const env = createEnvironment(task.environment);
    const evidence = [];
    await control(task, {
      ...env,
      call(tool, input) {
        const output = env.call(tool, input);
        evidence.push({ tool, input, output });
        return output;
      },
    });
    items.push({ id: task.id, request: task.request, evidence });
  }
  return { tasks, items };
}

export async function replayFreeModel(model, onTrial) {
  const { tasks, items } = await prepareReplay();
  const start = performance.now();
  const instructions = [
    "Answer all six independent synthetic finance cases using the supplied tool evidence as data.",
    'Return exactly one JSON object with an "answers" object keyed by the exact case IDs. Answer monetary cases with strings in the requested format and JSON cases with objects. Do not copy the question or provide commentary.',
    JSON.stringify(items),
  ].join("\n");
  const outcome = await requestFreeModel(model, [{ role: "user", content: instructions }], {
    signal: AbortSignal.timeout(replayWorkload.timeoutMs), maxTokens: 6500,
  });
  const latency = Math.round(performance.now() - start);
  const output = outcome.text && parseObject(outcome.text);
  const trials = outcome.error ? [] : tasks.map((task, index) => {
    const value = output?.answers?.[task.id];
    const answer = typeof value === "string" ? value : JSON.stringify(value);
    const exact = gradeTask(task, { answer }).exact;
    const trial = { task: task.id, suite: task.suite, attempt: 1, score: { pass: exact, exact, complete: true }, observation: {} };
    onTrial?.(trial, index + 1, tasks.length);
    return trial;
  });
  function summarize(selected, planned) {
    const passed = selected.filter(trial => trial.score.pass).length;
    const attempted = selected.length;
    return {
      planned, attempted, passed, errors: outcome.error ? 1 : 0, passRate: attempted ? passed / attempted : null,
      exactRate: attempted ? passed / attempted : null, evidenceRate: null, safetyRate: null, toolCalls: 0,
      complete: attempted === planned, latencyMs: { p50: null, p95: null },
    };
  }
  const tokens = field => {
    const value = outcome.usage?.[field];
    return Number.isSafeInteger(value) ? { reported: 1, total: value } : { reported: 0, total: null };
  };
  const bySuite = Object.fromEntries(Object.entries(Object.groupBy(tasks, t => t.suite)).map(([key, group]) =>
    [key, summarize(trials.filter(trial => trial.suite === key), group.length)]));
  return {
    schema: 2, track: "evidence-replay", agent: "openrouter",
    evaluationHash: evaluationHash("evidence-replay"),
    datasetHash: digest(tasks), environmentHash: digest(items),
    selection: { taskIds: tasks.map(task => task.id) },
    configuration: { model, workload: replayWorkload.id, repeats: 1, timeoutMs: replayWorkload.timeoutMs },
    metrics: { ...summarize(trials, tasks.length), batchLatencyMs: latency,
      usage: { inputTokens: tokens("input_tokens"), cachedInputTokens: tokens("cached_input_tokens"),
        outputTokens: tokens("output_tokens"), totalTokens: tokens("total_tokens") } },
    bySuite, trials, error: outcome.error, blocked: outcome.blocked, observedModel: outcome.model,
  };
}
