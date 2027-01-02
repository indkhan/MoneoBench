import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function evaluationHash(agent) {
  const implementation = ["run.mjs", "grade.mjs", "environment.mjs", "../datasets/index.mjs"];
  if (agent === "moneo") implementation.push("../moneo.mjs", "../core.mjs");
  if (agent === "external") implementation.push("external.mjs");
  if (agent === "codex") implementation.push("../agents/codex.mjs", "moneo-mcp.mjs");
  if (agent === "claude") implementation.push("../agents/claude.mjs", "../agents/model-actions.mjs", "moneo-mcp.mjs");
  if (agent === "antigravity") implementation.push("../agents/antigravity.mjs", "../agents/model-actions.mjs", "moneo-mcp.mjs");
  if (agent === "openrouter" || agent === "evidence-replay") implementation.push("../agents/openrouter.mjs", "../agents/model-actions.mjs");
  if (agent === "opencode") implementation.push("../agents/opencode.mjs", "../agents/model-actions.mjs");
  if (agent === "evidence-replay") implementation.push("../evidence-replay.mjs", "control.mjs", "challenge-control.mjs", "v2-control.mjs");
  if (agent === "oracle" || agent === "wrong") implementation.push("control.mjs", "challenge-control.mjs", "v2-control.mjs");
  const hash = createHash("sha256");
  for (const file of implementation) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
    hash.update(JSON.stringify([file, source]));
  }
  return hash.digest("hex");
}

export function assertComparable(baseline, candidate) {
  for (const field of ["track", "agent", "evaluationHash", "datasetHash", "environmentHash"]) {
    if (!baseline[field] || baseline[field] !== candidate[field]) throw Error("Incompatible reports: " + field);
  }
  if (baseline.schema !== 2 || candidate.schema !== 2) throw Error("Schema-2 reports required");
  if (!baseline.metrics?.complete || !candidate.metrics?.complete) throw Error("Cannot compare incomplete runs");
  for (const field of ["repeats", "timeoutMs", "maxCalls", "maxOutputTokens", "contextLength", "maxSteps"]) {
    if (baseline.configuration[field] !== candidate.configuration[field]) throw Error("Execution budget differs: " + field);
  }
}
