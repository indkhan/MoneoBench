import { assertComparable } from "../sim/protocol.mjs";

const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const key = t => t.task + "#" + t.attempt;

export function rng(seed = 20261129) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(1664525, x) + 1013904223) >>> 0; return x / 4294967296; };
}

/** Exact binomial coefficient C(n, k) using BigInt to avoid overflow. */
export function comb(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || k < 0 || k > n) return 0n;
  if (k === 0 || k === n) return 1n;
  const r = Math.min(k, n - k);
  let num = 1n, den = 1n;
  for (let i = 1; i <= r; i++) {
    num *= BigInt(n - r + i);
    den *= BigInt(i);
  }
  return num / den;
}

/** Unbiased estimator pass@k = 1 - C(n - c, k) / C(n, k) (Chen et al. / Anthropic evals). */
export function passAtK(n, c, k) {
  if (!Number.isInteger(n) || !Number.isInteger(c) || !Number.isInteger(k) || k < 1 || k > n || c < 0 || c > n) return null;
  if (n - c < k) return 1;
  return 1 - Number(comb(n - c, k)) / Number(comb(n, k));
}

/** Unbiased reliability estimator pass^k = C(c, k) / C(n, k) (Sierra tau-bench). */
export function passPowK(n, c, k) {
  if (!Number.isInteger(n) || !Number.isInteger(c) || !Number.isInteger(k) || k < 1 || k > n || c < 0 || c > n) return null;
  if (c < k) return 0;
  return Number(comb(c, k)) / Number(comb(n, k));
}

/** Wilson score 95% confidence interval for binomial proportion k/n. */
export function wilsonInterval(k, n, z = 1.959963984540054) {
  if (!Number.isInteger(n) || n <= 0 || !Number.isInteger(k) || k < 0 || k > n) return null;
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    estimate: p,
    lower: Math.max(0, center - half),
    upper: Math.min(1, center + half),
    method: "Wilson score 95% CI",
  };
}

/** Log-gamma via Lanczos approximation for overflow-safe log-binomial probabilities (Opus 5.6 P1). */
function logGamma(z) {
  const p = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) x += p[i] / (z + i + 1);
  const t = z + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
const logFact = n => logGamma(n + 1);

/** Exact two-sided McNemar test in log-space (never overflows to NaN above 1,023 discordant pairs). */
export function mcnemarExact(b, c) {
  const n = b + c;
  if (n === 0) return { b, c, n: 0, pValue: 1 };
  const lo = Math.min(b, c);
  const logN = logFact(n);
  const logHalfN = n * Math.log(0.5);
  let tail = 0;
  for (let i = 0; i <= lo; i++) {
    const logP = logN - logFact(i) - logFact(n - i) + logHalfN;
    tail += Math.exp(logP);
  }
  return { b, c, n, pValue: Math.min(1, 2 * tail) };
}

export function clusterInterval(rows, { samples = 2000, seed = 20261129 } = {}) {
  if (!Number.isInteger(samples) || samples < 100 || samples > 100000) throw Error("Invalid sample count");
  const groups = Object.values(Object.groupBy(rows, r => r.cluster));
  if (!groups.length) return null;
  const means = groups.map(g => avg(g.map(r => r.value)));
  const estimate = avg(means);
  if (groups.length < 2) return { estimate, lower: null, upper: null, clusters: groups.length, reason: "Only one cluster; no between-cluster interval" };
  const random = rng(seed), boot = [];
  for (let i = 0; i < samples; i++) boot.push(avg(means.map(() => means[Math.floor(random() * means.length)])));
  boot.sort((a, b) => a - b);
  return {
    estimate,
    lower: boot[Math.floor(0.025 * (samples - 1))],
    upper: boot[Math.ceil(0.975 * (samples - 1))],
    clusters: groups.length, samples, seed,
    method: "Equal-weight cluster percentile bootstrap; descriptive, not a population guarantee",
  };
}

export function summarizeReliability(trials) {
  const groups = Object.values(Object.groupBy(trials, t => t.task));
  if (!groups.length) return null;
  const minAttempts = Math.min(...groups.map(g => g.length));
  const byK = {};
  for (let k = 1; k <= Math.min(minAttempts, 5); k++) {
    byK[k] = {
      passAtK: avg(groups.map(g => passAtK(g.length, g.filter(t => t.score.pass).length, k))),
      passPowK: avg(groups.map(g => passPowK(g.length, g.filter(t => t.score.pass).length, k))),
    };
  }
  return {
    tasks: groups.length,
    minAttempts,
    passAt1: byK[1]?.passAtK ?? null,
    passAtK: byK[minAttempts]?.passAtK ?? null,
    passPowK: byK[minAttempts]?.passPowK ?? null,
    byK,
  };
}

/** Identify non-dominated points maximizing `score` while minimizing `cost`. */
export function paretoFrontier(points) {
  const valid = points.filter(p => Number.isFinite(p.score) && Number.isFinite(p.cost));
  return valid.filter(a => !valid.some(b => b !== a && b.score >= a.score && b.cost <= a.cost && (b.score > a.score || b.cost < a.cost)));
}

export function analyzeReport(report, options = {}) {
  if (report.schema !== 2 || !report.metrics?.complete || !report.trials?.length) throw Error("Complete schema-2 report required");
  const trials = report.trials, rows = trials.map(t => ({ cluster: t.fixture ?? t.task, value: Number(t.score.pass) }));
  const groups = Object.values(Object.groupBy(trials, t => t.task));
  const failureCounts = {};
  const taxonomyCounts = {};
  for (const t of trials) {
    for (const k of ["exact", "evidence", "safe", "route", "retry", "complete"]) {
      if (t.score[k] === false) failureCounts[k] = (failureCounts[k] ?? 0) + 1;
    }
    if (t.score.failureCategory) {
      taxonomyCounts[t.score.failureCategory] = (taxonomyCounts[t.score.failureCategory] ?? 0) + 1;
    }
  }
  const infraErrors = taxonomyCounts.infra_error ?? 0;
  const validTrials = trials.length - infraErrors;
  const passed = trials.filter(t => t.score.pass).length;
  return {
    track: report.track,
    microPassRate: avg(rows.map(r => r.value)),
    intentionToTestPassRate: report.metrics.planned ? passed / report.metrics.planned : null,
    validTrialPassRate: validTrials > 0 ? passed / validTrials : null,
    infraErrors,
    wilson95: wilsonInterval(passed, trials.length),
    fixtureMacro: clusterInterval(rows, options),
    reliability: summarizeReliability(trials),
    observedAllPass: avg(groups.map(g => Number(g.every(t => t.score.pass)))),
    observedAnyPass: avg(groups.map(g => Number(g.some(t => t.score.pass)))),
    repeats: report.configuration.repeats,
    failuresByCheck: failureCounts,
    failureTaxonomy: taxonomyCounts,
    notes: [
      "Repeated attempts are dependent within tasks; generated tasks share fixtures.",
      "Unbiased pass@k and pass^k use exact combinatorial estimators per task averaged across tasks.",
      "Infrastructure errors are separated from agent errors via validTrialPassRate alongside intentionToTestPassRate.",
    ],
  };
}

export function pairedInterval(a, b, options = {}) {
  if (!options.allowCrossAgent) assertComparable(a, b);
  const left = new Map(a.trials.map(t => [key(t), t]));
  if (left.size !== a.trials.length || new Set(b.trials.map(key)).size !== left.size || b.trials.length !== left.size) throw Error("Duplicate or missing trials");
  let winsB = 0, winsA = 0, bothPass = 0, bothFail = 0;
  const rows = b.trials.map(t => {
    const p = left.get(key(t));
    if (!p || p.fixture !== t.fixture) throw Error("Unpaired trial");
    if (t.score.pass && !p.score.pass) winsB++;
    else if (!t.score.pass && p.score.pass) winsA++;
    else if (t.score.pass && p.score.pass) bothPass++;
    else bothFail++;
    return { cluster: t.fixture ?? t.task, value: Number(t.score.pass) - Number(p.score.pass) };
  });
  return {
    track: a.track,
    pairedTrials: rows.length,
    microDelta: avg(rows.map(r => r.value)),
    fixtureMacroDelta: clusterInterval(rows, options),
    contingency: { bothPass, bothFail, winsB, winsA },
    mcnemar: mcnemarExact(winsB, winsA),
  };
}
