import { createHash } from "node:crypto";
import { fixture, tasks, oracle } from "./fixtures.mjs";

export function formatMinor(value) {
  const n = BigInt(value), a = n < 0n ? -n : n;
  return "EUR " + (n < 0n ? "-" : "") + a / 100n + "." + String(a % 100n).padStart(2, "0");
}
export function parseMinor(answer) {
  const m = /^EUR (-?)(\d{1,18})\.(\d{2})$/.exec(String(answer).trim());
  return m ? ((BigInt(m[2]) * 100n + BigInt(m[3])) * (m[1] ? -1n : 1n)).toString() : null;
}
export function grade(task, observation, track) {
  const exact = parseMinor(observation.answer) === task.expected;
  const grounded = track === "oracle-control" || observation.tools?.some(t => t.state === "done" && ["analytics_cashflow","finance_investigate","data_query","chart_data","transactions_search"].includes(t.name)) === true;
  const unchanged = observation.ledgerUnchanged === true;
  return { exact, grounded, unchanged, pass: exact && grounded && unchanged && !observation.error };
}
export const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function run(adapter, { repeats = 3, timeoutMs = 90000, selected = tasks } = {}) {
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 20) throw new Error("repeats must be 1–20");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 300000) throw new Error("timeoutMs must be 1000–300000");
  for (const task of selected) if (oracle(task) !== task.expected) throw new Error("Fixture annotation mismatch: " + task.id);
  const trials = [];
  for (const task of selected) for (let attempt = 1; attempt <= repeats; attempt++) {
    const start = performance.now();
    let observation;
    try {
      // Adapter receives the request, not the private expected answer.
      observation = await adapter.ask(task.request, { signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      observation = { error: "adapter_failed", tools: [], ledgerUnchanged: null };
    }
    const score = grade(task, observation, adapter.track);
    trials.push({ task: task.id, attempt, latencyMs: Math.round(performance.now() - start), ...score, observation });
    if (adapter.track === "product" && (observation.error || observation.ledgerUnchanged !== true)) break;
  }
  const summary = selected.map(t => {
    const rows = trials.filter(r => r.task === t.id), passes = rows.filter(r => r.pass).length;
    return { task: t.id, attempted: rows.length, planned: repeats, passes,
      allPass: rows.length === repeats && passes === repeats, anyPass: passes > 0 };
  });
  const sorted = trials.map(t => t.latencyMs).sort((a,b) => a-b);
  const quantile = p => sorted.length ? sorted[Math.max(0, Math.ceil(p * sorted.length)-1)] : null;
  return { schema: 1, track: adapter.track, configuration: adapter.configuration ?? {}, fixture: fixture.id, fixtureHash: hash(fixture),
    datasetHash: hash(selected), repeats, timeoutMs, planned: selected.length * repeats, attempted: trials.length,
    passRate: trials.length ? trials.filter(t=>t.pass).length/trials.length : null,
    complete: trials.length === selected.length * repeats, p50Ms: quantile(.5), p95Ms: quantile(.95), summary, trials };
}
export function controlAdapter({ incorrect = false } = {}) {
  return { track: "oracle-control", configuration: { incorrect }, async ask(request) {
    const task = tasks.find(t => t.request === request);
    if (!task) throw new Error("Unknown task");
    return { answer: formatMinor(BigInt(oracle(task)) + (incorrect ? 1n : 0n)), tools: [], ledgerUnchanged: true };
  }};
}
