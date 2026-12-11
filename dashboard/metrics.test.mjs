import { strict as assert } from "node:assert";
import test from "node:test";
import { estimateApiCost } from "./public/metrics.mjs";

test("API estimates charge cache hits at the cached input rate", () => {
  const luna = { rates: { input: 0.1, cached: 0.01, output: 0.5 } };
  const usage = {
    inputTokens: { total: 47940 },
    cachedInputTokens: { total: 23552 },
    outputTokens: { total: 153 },
  };
  assert.equal(estimateApiCost(luna, usage).toFixed(7), "0.0027508");
  assert.equal(estimateApiCost(luna, { ...usage, cachedInputTokens: { total: 48000 } }), null);
});

test("API estimates stay unavailable for local models and unreported usage", () => {
  const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } };
  assert.equal(estimateApiCost({ provider: "Local" }, usage), null);
  assert.equal(estimateApiCost({ rates: { input: 1, cached: 0, output: 1 } }, { outputTokens: { total: 1 } }), null);
});
