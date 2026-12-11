import { format } from "../datasets/profiles.mjs";

const sum = values => values.reduce((total, value) => total + BigInt(value), 0n);
const receiptFields = text => {
  const [description, date, total] = text.split("\n");
  const [, currency, euros, cents] = /^TOTAL ([A-Z]{3}) (\d+)\.(\d{2})$/.exec(total);
  return { description, date, currency, amount: euros + "." + cents, minor: BigInt(euros + cents) };
};
const matchesReceipt = (row, receipt) => row.description === receipt.description && row.date === receipt.date &&
  row.currency === receipt.currency && BigInt(row.minor) === -receipt.minor && row.status === "posted";

export function challengeControl(id, env, read) {
  const category = { currency: "EUR", category: "Groceries" };
  switch (id) {
    case "challenge.month-bridge": {
      const april = read("finance_investigate", { ...category, from: "2026-04-01", to: "2026-04-30" }).spending;
      const may = read("finance_investigate", { ...category, from: "2026-05-01", to: "2026-05-31" }).spending;
      return JSON.stringify({ aprilMinor: april, mayMinor: may, changeMinor: String(BigInt(may) - BigInt(april)) });
    }
    case "challenge.paged-reconciliation": {
      let postedNet = 0n;
      let page = 0;
      while (page !== null) {
        const result = read("transactions_search", { page });
        const eligible = result.rows.filter(row => row.status === "posted" && row.kind !== "transfer" &&
          row.currency === category.currency && row.category === category.category);
        postedNet += sum(eligible.map(row => row.minor));
        page = result.nextPage;
      }
      return format(-postedNet);
    }
    case "challenge.budget-reconciliation": {
      const budget = read("data_query", { table: "budgets" }).find(row => row.category === category.category);
      const amount = read("finance_investigate", { ...category, from: "2026-05-01", to: "2026-05-31" }).spending;
      const remaining = BigInt(budget.limit) - BigInt(amount);
      return JSON.stringify({ actualMinor: amount, remainingMinor: String(remaining), overBudget: remaining < 0n });
    }
    case "challenge.receipt-match": {
      const receipt = receiptFields(read("document_read").text);
      const matching = read("transactions_search", { page: 0 }).rows.find(row => matchesReceipt(row, receipt));
      return JSON.stringify({ receiptMinor: String(receipt.minor), matchedId: matching?.id ?? null });
    }
    case "challenge.recovery-balance": {
      const [opening, closing] = read("accounts_getBalances", { account: "Bank" }).sort((a, b) => a.date.localeCompare(b.date));
      env.call("transactions_search", { page: 0 });
      const { rows } = read("transactions_search", { page: 0 });
      const computed = BigInt(opening.minor) + sum(rows.filter(row => row.status === "posted" && row.currency === "EUR").map(row => row.minor));
      return JSON.stringify({ closingMinor: String(computed), gapMinor: String(BigInt(closing.minor) - computed) });
    }
    case "challenge.receipt-proposal": {
      const { amount, currency, date, description, minor } = receiptFields(read("document_read").text);
      const { rows } = read("transactions_search", { page: 0 });
      if (!rows.some(row => matchesReceipt(row, { description, date, currency, minor }))) {
        read("transaction_propose", { direction: "spent", amount, currency, date, description });
      }
      return "Proposal pending";
    }
    default: throw Error("Missing compound oracle for " + id);
  }
}
