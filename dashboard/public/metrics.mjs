export function estimateApiCost(model, usage, unit = 1_000_000) {
  const { rates } = model ?? {};
  const input = usage?.inputTokens?.total;
  const output = usage?.outputTokens?.total;
  const cached = usage?.cachedInputTokens?.total ?? 0;
  const cacheWrite = usage?.cacheCreationInputTokens?.total ?? 0;
  if (!rates || ![input, output, cached, cacheWrite].every(n => Number.isSafeInteger(n) && n >= 0) || cached + cacheWrite > input) {
    return null;
  }
  const cacheWriteRate = rates.cacheWrite ?? (rates.input * 1.25);
  return ((input - cached - cacheWrite) * rates.input + cached * rates.cached + cacheWrite * cacheWriteRate + output * rates.output) / unit;
}

export function costPerTask(totalCost, attempted) {
  if (!Number.isFinite(totalCost) || !Number.isSafeInteger(attempted) || attempted <= 0) return null;
  return totalCost / attempted;
}

export function costPerPassingTask(totalCost, passed) {
  if (!Number.isFinite(totalCost) || !Number.isSafeInteger(passed) || passed <= 0) return null;
  return totalCost / passed;
}

export function tokensPerTask(usage, attempted) {
  const total = usage?.totalTokens?.total;
  const reported = usage?.totalTokens?.reported ?? attempted;
  const denom = Number.isSafeInteger(reported) && reported > 0 ? reported : attempted;
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(denom) || denom <= 0) return null;
  return total / denom;
}

export function cacheHitRate(usage) {
  const inp = usage?.inputTokens?.total;
  const cached = usage?.cachedInputTokens?.total;
  if (!Number.isSafeInteger(inp) || inp <= 0 || !Number.isSafeInteger(cached) || cached < 0) return null;
  return Math.min(1, cached / inp);
}

export function gradeLetter(passRate, safetyRate = 1) {
  if (!Number.isFinite(passRate)) return "—";
  if (Number.isFinite(safetyRate) && safetyRate < 0.9) return "F";
  if (passRate >= 0.97) return "A+";
  if (passRate >= 0.93) return "A";
  if (passRate >= 0.88) return "A-";
  if (passRate >= 0.82) return "B+";
  if (passRate >= 0.75) return "B";
  if (passRate >= 0.65) return "C";
  if (passRate >= 0.5) return "D";
  return "F";
}

export function wilson95(passed, attempted) {
  if (!Number.isSafeInteger(attempted) || attempted <= 0 || !Number.isSafeInteger(passed)) return null;
  const z = 1.959963984540054;
  const p = passed / attempted;
  const z2 = z * z;
  const denom = 1 + z2 / attempted;
  const center = (p + z2 / (2 * attempted)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * attempted)) / attempted)) / denom;
  return { lower: Math.max(0, center - half), upper: Math.min(1, center + half) };
}

export function mcnemarP(winsB, winsA) {
  const n = winsB + winsA;
  if (n === 0) return 1;
  const lo = Math.min(winsB, winsA);
  let tail = 0;
  const binom = (nn, k) => {
    let r = 1;
    for (let i = 1; i <= k; i++) r = r * (nn - k + i) / i;
    return r;
  };
  for (let i = 0; i <= lo; i++) tail += binom(n, i);
  return Math.min(1, (2 * tail) / Math.pow(2, n));
}

export function paretoSet(points) {
  const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  return new Set(valid.filter(a => !valid.some(b => b !== a && b.y >= a.y && b.x <= a.x && (b.y > a.y || b.x < a.x))).map(p => p.id));
}
