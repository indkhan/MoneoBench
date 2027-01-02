import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runSuite } from "./sim/run.mjs";

test("shareable report retains check outcomes without raw observations or config", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moneobench-report-"));
  try {
    const raw = await runSuite({
      agent: "wrong", taskIds: ["student.2026-03.income"], configuration: { privateNote: "private-config" },
    });
    raw.trials[0].observation.answer = "private-answer";
    raw.trials[0].observation.calls[0].input = { note: "private-tool-input" };
    const input = join(dir, "run.json");
    const output = join(dir, "public", "summary.json");
    writeFileSync(input, JSON.stringify(raw));
    execFileSync(process.execPath, [fileURLToPath(new URL("./report.mjs", import.meta.url)), input, output]);
    const text = readFileSync(output, "utf8");
    const summary = JSON.parse(text);
    assert.equal(summary.metrics.attempted, 1);
    assert.equal(summary.metrics.passed, 0);
    assert.deepEqual(summary.selection.taskIds, ["student.2026-03.income"]);
    assert.deepEqual(summary.failedTrials, [
      { task: "student.2026-03.income", attempt: 1, domain: "ledger-semantics", difficulty: "L1", failureCategory: "safety_violation", failedChecks: ["exact", "safe"] },
    ]);
    assert.equal(summary.evaluationHash, raw.evaluationHash);
    assert.doesNotMatch(text, /private-config|private-answer|private-tool-input/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
