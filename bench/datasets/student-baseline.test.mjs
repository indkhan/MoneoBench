import assert from "node:assert/strict";
import test from "node:test";
import { fixtures, select } from "./index.mjs";

// Amounts in EUR cents audited against the student rows of the committed ledger.
// Monthly spending includes rent, groceries, transport and shopping less its
// refund. The pending charge, both transfer legs and unresolved fee contribute
// zero. Net cash flow is salary minus that spending.
const auditedTotals = {
  "2026-03": {
    income: "125000",
    spending: "73650",
    net: "51350",
    groceries: "19000",
    shopping: "1750",
    transport: "4900",
  },
  "2026-04": {
    income: "126100",
    spending: "75451",
    net: "50649",
    groceries: "20234",
    shopping: "2317",
    transport: "4900",
  },
  "2026-05": {
    income: "122700",
    spending: "74590",
    net: "48110",
    groceries: "18211",
    shopping: "3479",
    transport: "4900",
  },
  finance: {
    balance: "143000",
    "goal-target": "250000",
    "goal-remaining": "232000",
    debt: "18000",
    "budget-limit": "24000",
  },
};

test("the 23 student product cases match audited EUR amounts", () => {
  const expected = Object.fromEntries(
    Object.entries(auditedTotals).flatMap(([period, amounts]) =>
      Object.entries(amounts).map(([metric, minor]) => [
        `student.${period}.${metric}`, { kind: "money", currency: "EUR", minor },
      ]),
    ),
  );
  const tasks = select({ fixture: "student", product: true });
  assert.equal(tasks.length, 23);
  assert.deepEqual(Object.fromEntries(tasks.map(task => [task.id, task.expected])), expected);
});

test("student planning records match the audited balance, goal, debt and budget facts", () => {
  const { balances, goals, wealth, budgets } = fixtures.student;
  assert.deepEqual(balances.find(row => row.account === "Benchmark checking" && row.date === "2026-05-31"), {
    account: "Benchmark checking", date: "2026-05-31", currency: "EUR", minor: "143000",
  });
  // The target of 250000 less the recorded 18000 leaves 232000.
  assert.deepEqual(goals.find(row => row.name === "Benchmark emergency fund"), {
    name: "Benchmark emergency fund", currency: "EUR", target: "250000", saved: "18000",
  });
  // A liability of -18000 is reported as a positive amount owed.
  assert.deepEqual(wealth.find(row => row.name === "Owed to Synthetic Alex"), {
    name: "Owed to Synthetic Alex", currency: "EUR", minor: "-18000",
  });
  assert.equal(budgets.find(row => row.category === "Groceries")?.limit, "24000");
});
