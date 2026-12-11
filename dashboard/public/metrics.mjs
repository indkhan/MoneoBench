export function estimateApiCost(model, usage, unit = 1_000_000) {
  const { rates } = model ?? {};
  const input = usage?.inputTokens?.total;
  const output = usage?.outputTokens?.total;
  const cached = usage?.cachedInputTokens?.total ?? 0;
  if (!rates || ![input, output, cached].every(n => Number.isSafeInteger(n) && n >= 0) || cached > input) {
    return null;
  }
  return ((input - cached) * rates.input + cached * rates.cached + output * rates.output) / unit;
}
