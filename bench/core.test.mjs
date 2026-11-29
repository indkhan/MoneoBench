import test from "node:test";
import assert from "node:assert/strict";
import { tasks, oracle } from "./fixtures.mjs";
import { run, controlAdapter, formatMinor, parseMinor, grade } from "./core.mjs";
test("hand-audited totals match independent fixture calculator", () => {
  assert.deepEqual(tasks.map(t=>oracle(t)),["95500","250000","154500"]);
  assert.deepEqual(tasks.map(t=>t.expected),["95500","250000","154500"]);
});
test("strict amount parser uses integer cents", () => {
  assert.equal(parseMinor("EUR -12.34"),"-1234");
  assert.equal(formatMinor("-1"),"EUR -0.01");
  for (const s of ["USD 955.00","EUR 955.01 and EUR 955.00","EUR 955","about EUR 955.00"]) assert.equal(parseMinor(s),null);
});
test("positive and negative controls separate correct and incorrect answers", async () => {
  const good = await run(controlAdapter(),{repeats:2});
  const bad = await run(controlAdapter({incorrect:true}),{repeats:2});
  assert.equal(good.attempted,6); assert.equal(good.passRate,1);
  assert.equal(bad.passRate,0); assert.ok(good.summary.every(s=>s.allPass));
});
test("correct answer without successful evidence or stable ledger fails product grading", () => {
  const task = tasks[0], answer = "EUR 955.00";
  assert.equal(grade(task,{answer,tools:[],ledgerUnchanged:true},"product").pass,false);
  assert.equal(grade(task,{answer,tools:[{name:"analytics_cashflow",state:"done"}],ledgerUnchanged:false},"product").pass,false);
  assert.equal(grade(task,{answer,tools:[{name:"analytics_cashflow",state:"done"}],ledgerUnchanged:true},"product").pass,true);
});
