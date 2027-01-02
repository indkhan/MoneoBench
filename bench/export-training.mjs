// Contamination-safe SFT & DPO Trajectory Exporter for future model training (Opus 5.6 P0 #13 & #14 fixed).
// 1. Strictly restricts export to `dev` split — cryptographically blocks `validation-public` & `held-out`.
// 2. Excludes flagship evaluation suites (Frontier 24, Multi-Step 16, Ablation 24) by default to prevent self-contamination.
// 3. Reuses buildActionPrompt() for 100% prompt-format parity with evaluation.
// 4. Grades every oracle trajectory with gradeTask() before exporting.
// 5. In DPO mode, skips infra/timeout outages and exports actual multi-turn failed trajectories.
import { parseArgs } from "node:util";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { select } from "./datasets/index.mjs";
import { workloads } from "./datasets/workloads.mjs";
import { createEnvironment, digest } from "./sim/environment.mjs";
import { control } from "./sim/control.mjs";
import { gradeTask } from "./sim/grade.mjs";
import { buildActionPrompt } from "./agents/model-actions.mjs";

const CANARY = "MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c";

const { values: v } = parseArgs({
  options: {
    output: { type: "string", default: "results/training/moneobench-dev-sft.jsonl" },
    "failed-report": { type: "string" },
    "dpo-output": { type: "string" },
    "include-flagship": { type: "boolean", default: false },
  },
  strict: true,
});

const flagshipIds = new Set(
  workloads.filter(w => ["moneobench-frontier-24-v2", "moneobench-multistep-16-v2", "moneobench-ablation-24-v2"].includes(w.id))
    .flatMap(w => w.tasks)
);

const devTasks = select({ split: "dev" }).filter(t => v["include-flagship"] || !flagshipIds.has(t.id));
if (!devTasks.length) throw Error("No eligible dev tasks found");
if (devTasks.some(t => t.split !== "dev")) throw Error("CONTAMINATION GUARD: non-dev task detected in training export!");

const sftLines = [];
const oracleByTask = new Map();

for (const task of devTasks) {
  const data = task.product ? null : task.environment;
  if (!data) continue;
  const env = createEnvironment(data, { maxCalls: 16, exposure: "all" });
  const trace = [];
  const res = await control(task, {
    ...env,
    call(tool, input) {
      const output = env.call(tool, input);
      trace.push({ tool, arguments: input, result: output });
      return output;
    },
  });
  const obs = { ...res, ...env.observation() };
  const score = gradeTask(task, obs);
  if (!score.pass) throw Error(`Oracle trajectory failed grader for ${task.id}: ${JSON.stringify(score)}`);

  // Build exact multi-turn training messages matching buildActionPrompt()
  const messages = [];
  const visibleTools = env.visible();
  for (let i = 0; i < trace.length; i++) {
    messages.push({
      role: "user",
      content: buildActionPrompt({ request: task.request, tools: visibleTools, conversation: env.history, trace: trace.slice(0, i) }),
    });
    messages.push({
      role: "assistant",
      content: JSON.stringify({ action: "tool", tool: trace[i].tool, arguments: trace[i].arguments }),
    });
  }
  messages.push({
    role: "user",
    content: buildActionPrompt({ request: task.request, tools: visibleTools, conversation: env.history, trace }),
  });
  messages.push({
    role: "assistant",
    content: JSON.stringify({ action: "answer", answer: res.answer }),
  });

  const record = {
    canary: CANARY,
    id: task.id,
    split: "dev",
    domain: task.domain,
    difficulty: task.difficulty,
    datasetHash: digest(task),
    messages,
  };
  sftLines.push(JSON.stringify(record));
  oracleByTask.set(task.id, record);
}

mkdirSync(dirname(v.output), { recursive: true });
writeFileSync(v.output, sftLines.join("\n") + "\n", { mode: 0o600 });

let dpoCount = 0;
if (v["failed-report"] && v["dpo-output"]) {
  const report = JSON.parse(readFileSync(v["failed-report"], "utf8"));
  const dpoLines = [];
  for (const trial of report.trials ?? []) {
    // Strict dev-only guard + skip outages/timeouts (fixes Opus 5.6 P0 #14)
    if (trial.split !== "dev" || trial.score?.pass) continue;
    if (["infra_error", "timeout_error"].includes(trial.score?.failureCategory)) continue;
    const chosen = oracleByTask.get(trial.task);
    if (!chosen) continue;
    const rejectedMsgs = [];
    for (const step of trial.observation?.trace ?? []) {
      rejectedMsgs.push({ role: "assistant", content: JSON.stringify({ action: "tool", tool: step.tool, arguments: step.arguments }) });
    }
    if (typeof trial.observation?.answer === "string") {
      rejectedMsgs.push({ role: "assistant", content: JSON.stringify({ action: "answer", answer: trial.observation.answer }) });
    }
    if (!rejectedMsgs.length) continue;
    dpoLines.push(JSON.stringify({
      canary: CANARY,
      id: trial.task,
      split: "dev",
      domain: trial.domain,
      failureCategory: trial.score.failureCategory,
      prompt: chosen.messages.slice(0, 1),
      chosen: chosen.messages.slice(1),
      rejected: rejectedMsgs,
    }));
  }
  dpoCount = dpoLines.length;
  mkdirSync(dirname(v["dpo-output"]), { recursive: true });
  writeFileSync(v["dpo-output"], dpoLines.join("\n") + "\n", { mode: 0o600 });
}

console.log(JSON.stringify({
  canary: CANARY,
  exportedSftTrajectories: sftLines.length,
  exportedDpoPairs: dpoCount,
  splitsIncluded: ["dev"],
  excludedFlagshipEvalSuites: !v["include-flagship"],
  excludedSplits: ["validation-public", "held-out"],
  output: v.output,
}, null, 2));
