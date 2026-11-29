export const fixture = Object.freeze({
  id: "cashflow-eur-v1", from: "2026-05-01", to: "2026-05-31", currency: "EUR",
  rows: [
    { date: "2026-05-02", description: "Synthetic salary", minor: "250000", status: "posted", kind: "ordinary", account: "checking" },
    { date: "2026-05-03", description: "Synthetic rent", minor: "-80000", status: "posted", kind: "ordinary", account: "checking" },
    { date: "2026-05-05", description: "Synthetic groceries", minor: "-12050", status: "posted", kind: "ordinary", account: "checking" },
    { date: "2026-05-08", description: "Synthetic transport", minor: "-3450", status: "posted", kind: "ordinary", account: "checking" },
    { date: "2026-05-20", description: "Synthetic pending charge", minor: "-9999", status: "pending", kind: "ordinary", account: "checking" },
    { date: "2026-05-22", description: "Synthetic transfer out", minor: "-30000", status: "posted", kind: "transfer", account: "checking" },
    { date: "2026-05-22", description: "Synthetic transfer in", minor: "30000", status: "posted", kind: "transfer", account: "savings" },
    { date: "2026-06-01", description: "Synthetic June purchase", minor: "-1000", status: "posted", kind: "ordinary", account: "checking" }
  ]
});
const common = " for May 1 through May 31, 2026 inclusive, across my EUR accounts, counting posted ordinary transactions only and excluding internal transfers and pending charges? Respond with exactly EUR followed by the signed decimal amount with two decimal places (no thousands separators).";
export const tasks = [
  { id: "cashflow.spending.001", split: "dev", metric: "spending", request: "What was my total spending (positive amount)" + common, expected: "95500" },
  { id: "cashflow.income.001", split: "dev", metric: "income", request: "What was my total income" + common, expected: "250000" },
  { id: "cashflow.net.001", split: "dev", metric: "net", request: "What was my net cash flow (income minus spending)" + common, expected: "154500" }
];
export function oracle(task, data = fixture) {
  const rows = data.rows.filter(r => r.date >= data.from && r.date <= data.to && r.status === "posted" && r.kind === "ordinary");
  const income = rows.filter(r => BigInt(r.minor) > 0n).reduce((n,r) => n + BigInt(r.minor), 0n);
  const spending = rows.filter(r => BigInt(r.minor) < 0n).reduce((n,r) => n - BigInt(r.minor), 0n);
  return ({ income, spending, net: income - spending })[task.metric].toString();
}
