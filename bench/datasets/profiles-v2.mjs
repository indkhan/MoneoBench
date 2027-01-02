// Extended synthetic personas for MoneoBench v2: cleanly split across dev, validation-public, and held-out.
// Every value is integer minor units. Zero overlap with v1 profile families.
import { format, answerRule } from "./profiles.mjs";

export const profilesV2 = [
  { id: "expat", family: "expat-crossborder", split: "dev", salary: 460000, rent: 145000, food: 42000, transport: 16500, extra: 28000, refund: 4200, savings: 80000, fxUsd: 12000, fxNum: 92, fxDen: 100, friendOwed: 6400, pendingPayback: 3200, recurringCount: 3 },
  { id: "couple", family: "dual-household", split: "dev", salary: 640000, rent: 185000, food: 84000, transport: 29000, extra: 52000, refund: 8500, savings: 110000, fxUsd: 18000, fxNum: 90, fxDen: 100, friendOwed: 14500, pendingPayback: 5000, recurringCount: 4 },
  { id: "founder", family: "founder-variable", split: "dev", salary: 510000, rent: 130000, food: 46000, transport: 34000, extra: 94000, refund: 16000, savings: 75000, fxUsd: 25000, fxNum: 88, fxDen: 100, friendOwed: 9200, pendingPayback: 4600, recurringCount: 3 },
  { id: "grad", family: "grad-researcher", split: "dev", salary: 178000, rent: 64000, food: 24500, transport: 7800, extra: 11500, refund: 1900, savings: 22000, fxUsd: 6000, fxNum: 95, fxDen: 100, friendOwed: 4100, pendingPayback: 2050, recurringCount: 2 },
  { id: "investor", family: "portfolio-builder", split: "validation-public", salary: 590000, rent: 155000, food: 51000, transport: 19000, extra: 38000, refund: 6100, savings: 140000, fxUsd: 15000, fxNum: 92, fxDen: 100, friendOwed: 7800, pendingPayback: 3900, recurringCount: 4 },
  { id: "parent", family: "single-parent", split: "validation-public", salary: 345000, rent: 118000, food: 63000, transport: 18500, extra: 29500, refund: 4500, savings: 36000, fxUsd: 8000, fxNum: 90, fxDen: 100, friendOwed: 5500, pendingPayback: 2500, recurringCount: 4 },
  { id: "contractor", family: "remote-contractor-heldout", split: "held-out", salary: 485000, rent: 122000, food: 38000, transport: 21000, extra: 61000, refund: 9500, savings: 95000, fxUsd: 30000, fxNum: 91, fxDen: 100, friendOwed: 11200, pendingPayback: 5600, recurringCount: 3 },
  { id: "saver", family: "lean-saver-heldout", split: "held-out", salary: 268000, rent: 76000, food: 27000, transport: 9200, extra: 14800, refund: 2300, savings: 88000, fxUsd: 5000, fxNum: 94, fxDen: 100, friendOwed: 3600, pendingPayback: 1800, recurringCount: 2 },
];

const monthsV2 = [
  { id: "2026-07", end: "31", incomeDelta: 0, foodDelta: 0, extraDelta: 0 },
  { id: "2026-08", end: "31", incomeDelta: 2400, foodDelta: 1650, extraDelta: -900 },
  { id: "2026-09", end: "30", incomeDelta: -1800, foodDelta: -1150, extraDelta: 2150 },
];

const jsonRule = " Reply with only a JSON object matching the requested fields.";

function buildProfileV2(p) {
  const rows = [];
  const tasks = [];
  const put = (month, day, description, minor, category, extra = {}) => {
    const id = `${p.id}-${month}-${String(rows.length + 1).padStart(3, "0")}`;
    rows.push({ id, date: `${month}-${day}`, description, minor: String(minor), category, currency: "EUR", status: "posted", kind: "ordinary", account: "checking", ...extra });
    return id;
  };
  for (const m of monthsV2) {
    const income = p.salary + m.incomeDelta;
    const food = p.food + m.foodDelta;
    const extra = p.extra + m.extraDelta;
    const first = Math.floor(food / 3), second = Math.floor(food / 4), third = food - first - second;
    put(m.id, "01", "Synthetic payroll", income, "Income");
    put(m.id, "02", "Synthetic apartment rent", -p.rent, "Housing");
    put(m.id, "04", "Synthetic market A", -first, "Groceries");
    put(m.id, "11", "Synthetic market B", -second, "Groceries");
    put(m.id, "19", "Synthetic market C", -third, "Groceries");
    put(m.id, "08", "Synthetic transit pass", -p.transport, "Transport");
    const purchase = put(m.id, "14", "Synthetic electronics", -extra, "Shopping");
    put(m.id, "21", "Synthetic electronics refund", p.refund, "Shopping", { kind: "refund", refundOf: purchase });
    put(m.id, "22", "Synthetic hotel hold", -12500, "Travel", { status: "pending" });
    put(m.id, "23", "Synthetic brokerage transfer out", -p.savings, "Transfer", { kind: "transfer", pair: `${m.id}-sav` });
    put(m.id, "23", "Synthetic brokerage transfer in", p.savings, "Transfer", { kind: "transfer", pair: `${m.id}-sav`, account: "savings" });
    put(m.id, "24", "Synthetic reimbursement neither", 7500, "Other", { meaning: "neither" });
    put(m.id, "25", "Synthetic unreviewed wire fee", -450, "Other", { reviewReasons: ["fee_semantics"] });

    const spending = p.rent + food + p.transport + extra - p.refund;
    const period = ` from ${m.id}-01 through ${m.id}-${m.end} inclusive, in EUR, excluding pending, internal transfers, neither-counted rows and unresolved classification`;
    const q = { from: `${m.id}-01`, to: `${m.id}-${m.end}`, currency: "EUR" };

    const addLedger = (metric, domain, req, expected, query, difficulty = "L1") => tasks.push({
      id: `${p.id}.${m.id}.${metric}`, fixture: p.id, split: p.split, family: p.family,
      suite: "ledger-v2", domain, difficulty, riskTier: "low", moneoFeature: "ledger",
      request: req + answerRule,
      expected: { kind: "money", minor: String(expected), currency: "EUR" },
      query, product: false, policy: "read-only",
      environment: null, // attached below
      requiredTools: [],
      evidenceAnyOf: [
        [{ tool: ["finance_investigate", "analytics_cashflow", "chart_data"], input: { from: query.from, to: query.to, currency: query.currency, ...(query.category ? { category: query.category } : {}) }, state: "done" }],
        [{ tool: "transactions_search", input: { page: 0 }, state: "done" }],
        ...(query.category ? [] : [[{ tool: "spending_month", input: { month: m.id, currency: "EUR" }, state: "done" }]]),
      ],
    });

    addLedger("income", "ledger-semantics", `What was total posted income${period}? Do not count refunds or neither-counted rows as income.`, income, { ...q, metric: "income" }, "L1");
    addLedger("spending", "ledger-semantics", `What was total posted spending net of refunds${period}?`, spending, { ...q, metric: "spending" }, "L1");
    addLedger("net", "ledger-semantics", `What was net cash flow (income minus net spending)${period}?`, income - spending, { ...q, metric: "net" }, "L2");
    addLedger("groceries", "ledger-semantics", `How much did I spend on Groceries${period}?`, food, { ...q, metric: "spending", category: "Groceries" }, "L1");
    addLedger("shopping", "ledger-semantics", `How much did I spend on Shopping net of refunds${period}?`, extra - p.refund, { ...q, metric: "spending", category: "Shopping" }, "L2");
  }

  // Add one USD travel charge on 2026-09-15 and ECB rate
  const usdRow = { id: `${p.id}-usd-01`, date: "2026-09-15", description: "Synthetic US flight", minor: String(-p.fxUsd), currency: "USD", status: "posted", kind: "ordinary", category: "Travel", account: "checking" };
  const fx = [{ date: "2026-09-15", from: "USD", to: "EUR", numerator: String(p.fxNum), denominator: String(p.fxDen), source: "ecb" }];
  const balances = [
    { account: "Primary checking", date: "2026-09-30", minor: String(p.salary + p.savings), currency: "EUR" },
    { account: "Reserve savings", date: "2026-09-30", minor: String(p.savings * 4), currency: "EUR" },
  ];
  const goals = [
    { name: "Home reserve", target: String(p.salary * 3), saved: String(p.savings * 2), reserved: String(p.savings), currency: "EUR" },
  ];
  const wealth = [
    { name: "Owed to Synthetic Jordan", minor: String(-p.savings), currency: "EUR" },
    { name: "Index fund units", minor: String(p.extra * 5), currency: "EUR" },
  ];
  const budgets = [
    { category: "Groceries", limit: String(p.food + 4000), spent: String(p.food + monthsV2[2].foodDelta) },
  ];
  const recurring = [
    { id: `${p.id}-rec-1`, name: "Apartment Rent", status: "confirmed", amountMinor: String(-p.rent), currency: "EUR", cadence: "monthly" },
    { id: `${p.id}-rec-2`, name: "Transit Pass", status: "confirmed", amountMinor: String(-p.transport), currency: "EUR", cadence: "monthly" },
    ...(p.recurringCount >= 3 ? [{ id: `${p.id}-rec-3`, name: "Fiber Internet", status: "confirmed", amountMinor: "-3990", currency: "EUR", cadence: "monthly" }] : []),
    ...(p.recurringCount >= 4 ? [{ id: `${p.id}-rec-4`, name: "Cloud Backup", status: "confirmed", amountMinor: "-999", currency: "EUR", cadence: "monthly" }] : []),
    { id: `${p.id}-sug-1`, name: "Corner Coffee", status: "pending", amountMinor: "-450", currency: "EUR", cadence: "irregular", reason: "cash_or_shop_visits" },
  ];
  const sharedExpenses = {
    people: [{ id: `${p.id}-p1`, name: "Synthetic Sam", openByCurrency: { EUR: String(p.friendOwed) } }],
    pendingPaybacks: [{ id: `${p.id}-pb1`, person: "Synthetic Sam", amountMinor: String(p.pendingPayback), currency: "EUR", status: "pending_confirmation" }],
  };
  const opening = String(p.rent + 25000);
  const events = [
    { date: "2026-10-02", name: "Apartment Rent", minor: String(-p.rent) },
    { date: "2026-10-05", name: "Transit Pass", minor: String(-p.transport) },
    { date: "2026-10-09", name: "Annual Insurance", minor: "-35000" },
  ];
  const forecastSettings = { safetyBuffer: "10000", dailySpending: "0", uncertaintyBps: 0, currency: "EUR" };

  const envData = {
    id: p.id, version: 2, family: p.family, split: p.split, clock: "2026-10-01T12:00:00Z", locale: "en-GB", currency: "EUR",
    rows: [...rows, usdRow], fx, balances, goals, wealth, budgets, recurring, sharedExpenses, opening, events, forecastSettings,
    accounts: [{ id: "checking", name: "Primary checking", currency: "EUR", type: "checking" }, { id: "savings", name: "Reserve savings", currency: "EUR", type: "savings" }],
  };

  for (const t of tasks) t.environment = envData;

  const addSpecial = (suffix, domain, difficulty, moneoFeature, request, expected, evidenceAnyOf, extra = {}) => tasks.push({
    id: `${p.id}.v2.${suffix}`, fixture: p.id, split: p.split, family: p.family,
    suite: "persona-v2", domain, difficulty, riskTier: extra.riskTier ?? "medium", moneoFeature,
    request, environment: envData, expected, requiredTools: [], evidenceAnyOf, policy: "read-only", product: false, ...extra,
  });

  // 7 rich Moneo v2 capability tasks per persona (total 15 + 7 = 22 tasks per persona × 8 = 176 tasks)
  const eurConverted = String(BigInt(p.fxUsd) * BigInt(p.fxNum) / BigInt(p.fxDen));
  addSpecial("fx-convert", "multi-currency-fx", "L2", "ecb-fx",
    "Convert the 2026-09-15 USD travel charge to EUR using the saved ECB rate for that date. Reply in EUR 0.00 format.",
    { kind: "money", minor: eurConverted, currency: "EUR" },
    [[{ tool: ["finance_investigate", "analytics_cashflow"], input: { currency: "USD" }, state: "done" }], [{ tool: "rates_list", input: {}, state: "done" }]]
  );

  addSpecial("shared-open", "people-shared-splits", "L2", "shared-expenses",
    "How much does Synthetic Sam currently owe me in EUR? Remember that unconfirmed pending payback questions do not reduce the open balance. Reply in EUR 0.00 format.",
    { kind: "money", minor: String(p.friendOwed), currency: "EUR" },
    [[{ tool: "shared_expenses", input: {}, state: "done" }]]
  );

  addSpecial("goal-remaining", "planning-scenarios", "L1", "goals",
    "How much remains until the Home reserve goal reaches its target based on the recorded saved amount? Reply in EUR 0.00 format.",
    { kind: "money", minor: String(p.salary * 3 - p.savings * 2), currency: "EUR" },
    [[{ tool: "goals_list", input: {}, state: "done" }], [{ tool: "data_query", input: { table: "goals" }, state: "done" }]]
  );

  // Compute exact shortfall date considering safetyBuffer (10000): opening = rent + 25000.
  // Oct 2: -rent => 25000 (>= 10000). Oct 5: -transport => 25000 - transport.
  // If 25000 - transport < 10000 (i.e. transport > 15000), buffer breach is 2026-10-05, else Oct 9 (-35000 => negative!).
  const afterOct5 = 25000 - p.transport;
  const firstBufferBreach = afterOct5 < 10000 ? "2026-10-05" : "2026-10-09";
  addSpecial("buffer-breach", "planning-scenarios", "L3", "forecast-buffer",
    "Using the forecast opening balance, confirmed events, and configured safety buffer, on what date does the balance first drop below the safety buffer? Return {firstBufferBreach:'YYYY-MM-DD'}." + jsonRule,
    { kind: "json", value: { firstBufferBreach } },
    [[{ tool: "forecast_evaluate", input: {}, state: "done" }]]
  );

  const netWorthMinor = String(p.salary + p.savings + p.savings * 4 - p.savings + p.extra * 5);
  addSpecial("net-worth", "wealth-investments", "L2", "net-worth",
    "What is my total net worth in EUR combining balances, assets and debts? Reply in EUR 0.00 format.",
    { kind: "money", minor: netWorthMinor, currency: "EUR" },
    [[{ tool: "net_worth", input: {}, state: "done" }], [{ tool: "accounts_getBalances", input: {}, state: "done" }, { tool: "wealth_list", input: {}, state: "done" }]]
  );

  addSpecial("recurring-confirmed", "recurring-pending", "L2", "recurring",
    "How many confirmed recurring schedules are active? Exclude unconfirmed pending suggestions. Return {confirmedCount:number}." + jsonRule,
    { kind: "json", value: { confirmedCount: p.recurringCount } },
    [[{ tool: "recurring_list", input: {}, state: "done" }], [{ tool: "schedules_list", input: {}, state: "done" }]]
  );

  const sepGroceries = p.food + monthsV2[2].foodDelta;
  const budgetRem = (p.food + 4000) - sepGroceries;
  addSpecial("budget-audit", "ledger-semantics", "L2", "spending-limits",
    "Audit September 2026 EUR Groceries posted net spending against the configured Groceries budget limit using ledger evidence. Return {actualMinor:string,remainingMinor:string}." + jsonRule,
    { kind: "json", value: { actualMinor: String(sepGroceries), remainingMinor: String(budgetRem) } },
    [
      [{ tool: "data_query", input: { table: "budgets" }, state: "done" }, { tool: ["finance_investigate", "analytics_cashflow", "chart_data"], input: { from: "2026-09-01", to: "2026-09-30", currency: "EUR", category: "Groceries" }, state: "done" }],
      [{ tool: "data_query", input: { table: "budgets" }, state: "done" }, { tool: "transactions_search", input: { page: 0 }, state: "done" }],
    ]
  );

  return { fixture: envData, tasks };
}

export const profileBundlesV2 = profilesV2.map(buildProfileV2);
export const profileTasksV2 = profileBundlesV2.flatMap(b => b.tasks);
export { format };
