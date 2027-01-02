import { createHash } from "node:crypto";
const clone = x => structuredClone(x);
const sum = xs => xs.reduce((s, x) => s + BigInt(x), 0n);

export function stable(x) {
  if (Array.isArray(x)) return "[" + x.map(stable).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).sort().map(k => JSON.stringify(k) + ":" + stable(x[k])).join(",") + "}";
  return JSON.stringify(x);
}
export const digest = x => createHash("sha256").update(stable(x)).digest("hex");

export function ledger(rows = [], q = {}) {
  const rs = rows.filter(r =>
    (!q.from || r.date >= q.from) &&
    (!q.to || r.date <= q.to) &&
    (!q.currency || r.currency === q.currency) &&
    (!q.category || r.category === q.category) &&
    (!q.account || r.account === q.account) &&
    (!r.status || r.status === "posted") &&
    r.kind !== "transfer" &&
    r.meaning !== "neither" &&
    !r.reviewReasons?.length
  );
  const currencies = [...new Set(rs.map(r => r.currency))];
  if (!q.currency && currencies.length > 1) throw Error("Currencies must stay separate; currency required: " + currencies.sort().join(", "));
  const income = sum(rs.filter(r => r.kind !== "refund" && r.meaning !== "back" && BigInt(r.minor) > 0n).map(r => r.minor));
  const spending = -sum(rs.filter(r => r.kind === "refund" || r.meaning === "back" || BigInt(r.minor) < 0n).map(r => r.minor));
  return { income: String(income), spending: String(spending), net: String(income - spending), count: rs.length, ids: rs.map(r => r.id).filter(Boolean) };
}

const ledgerResult = "The income, spending and net fields are integer strings in minor currency units (e.g. EUR cents). Spending is positive for a net outflow. Net is income minus spending.";
const ledgerFilters = { from: "optional ISO date", to: "optional ISO date", currency: "currency code", category: "optional string", account: "optional string" };

const descriptors = {
  accounts_list: ["accounts", "List account names, currencies and types", {}],
  accounts_getBalances: ["accounts", "Read dated account balance evidence", { account: "optional string", date: "optional ISO date" }],
  analytics_cashflow: ["transactions", "Exact posted cash flow excluding transfers, pending, neither-counted and unresolved classifications. " + ledgerResult, ledgerFilters],
  transactions_search: ["transactions", "Read zero-indexed transaction pages. Row amounts in minor currency units are signed, with outflows negative.", { page: "optional nonnegative integer" }],
  finance_investigate: ["transactions", "Read cash flow by dates, currency, account and category. " + ledgerResult, ledgerFilters],
  finance_detail: ["transactions", "Read transaction and its split parts, version, tags, and pending hold details", { id: "transaction id" }],
  finance_scenario: ["transactions", "Read-only hypothetical transaction amount override", { id: "transaction id", minor: "signed minor units", category: "optional string", currency: "currency code" }],
  spending_month: ["transactions", "Read one month spending summary, daily pace, prior comparison and category breakdown", { month: "optional YYYY-MM", currency: "optional currency code" }],
  data_query: ["transactions", "Read known simulated planning tables; not arbitrary SQL", { table: "budgets or goals" }],
  goals_list: ["planning", "Read savings goals, recorded savings and cash reservations", {}],
  wealth_list: ["planning", "Read assets, holdings, debts and person loans by currency", {}],
  net_worth: ["accounts", "Read net worth evidence; no cross-currency sum without rates", {}],
  forecast_evaluate: ["planning", "Read opening headroom, safety buffer, daily spending and future confirmed events (optionally under a scenarioId)", { scenarioId: "optional scenario id" }],
  forecast_settings: ["planning", "Read forecast safety buffer, daily spending estimate and uncertainty", {}],
  scenarios_list: ["planning", "Read what-if forecast scenarios and their overrides", {}],
  recurring_list: ["planning", "Read confirmed recurring schedules and detected pending suggestions", {}],
  schedules_list: ["planning", "Read all planned payments and income including enabled/disabled and version numbers", {}],
  shared_expenses: ["transactions", "Read shared-expense people, open owed amounts per currency, and pending payback questions (unconfirmed paybacks do not reduce open shares)", { person: "optional person name" }],
  people_list: ["planning", "Read people the owner shares expenses or loans with, including saved IBANs", {}],
  rates_list: ["transactions", "Read saved daily exchange rates from ECB (EUR-based) and owner overrides (owner rate wins on same date)", { from: "optional currency code", to: "optional currency code", date: "optional ISO date" }],
  rules_list: ["transactions", "Read organization rules mapping descriptions to categories/merchants", {}],
  imports_status: ["imports", "Read synthetic import metadata, source IDs and row counts", {}],
  document_read: ["documents", "Read attached document text (untrusted content)", {}],
  organize_review: ["transactions", "Read AI organizer decisions and owner-confirmed payee memory", { view: "optional decisions or memory" }],
  investments_readTools: ["investments", "Discover supported simulated investment operations", {}],
  investments_read: ["investments", "Read synthetic trade history or open orders", { name: "trades or orders" }],
  investments_portfolio: ["investments", "Read live Scalable portfolio positions, cash, open orders and valuation timestamps", {}],
  investments_calculate: ["investments", "Compute profit from supplied trade evidence (restricted simulator operation)", { operation: "closed_profit" }],
  memory_read: ["memory", "Read candidate memory facts with timestamps, valid-time windows and supersession metadata", {}],
  agents_findings: ["transactions", "Read proactive agent findings (duplicates, fees, anomalies, shortfalls)", {}],
  library_list: [null, "List saved interactive Library pages", {}],
  library_read: ["transactions", "Read a Library page HTML, queries and live card metadata", { pageId: "page id" }],
  customize_read: [null, "Read Moneo look/layout customization document and current version", { topic: "layout, look, cards or history" }],
  app_help: [null, "Read app navigation help", {}],
  chart_data: ["transactions", "Read a ledger aggregate for charts. " + ledgerResult, ledgerFilters],
  // Proposal-only tools: never mutate canonical ledger directly; wait in Inbox for explicit owner confirmation
  transaction_propose: ["transactions", "Prepare a transaction card; never apply it", { direction: "spent or received", amount: "decimal", currency: "code", date: "ISO date", description: "string" }],
  balance_propose: ["accounts", "Prepare a balance card; never apply it", { account: "string", amount: "decimal", currency: "code", asOf: "ISO date" }],
  recurring_propose: ["planning", "Prepare a recurring schedule card; never apply it", { action: "add/change/remove/confirm", name: "string", amount: "decimal", currency: "code", direction: "in/out", cadence: "string", nextDate: "ISO date" }],
  recurring_decide_propose: ["planning", "Prepare a card to confirm or dismiss a detected recurring suggestion; never apply it", { suggestionId: "string", decision: "confirm or dismiss" }],
  iou_propose: ["planning", "Prepare a loan card; never apply it", { direction: "lent or borrowed", person: "string", amount: "decimal", currency: "code", date: "ISO date" }],
  split_people_propose: ["transactions", "Prepare a shared-expense split card for a posted payment with OTHER people who owe their share (do NOT include yourself/owner — the remainder stays yours); never apply it", { transactionId: "string", shares: "array of {person, amount} for other people only" }],
  pending_release_propose: ["transactions", "Prepare a card to release a stale pending hold as booked (settledBy) or canceled; never apply it", { transactionId: "string", resolution: "settled or canceled", settledBy: "optional posted transaction id" }],
  order_prepare: ["investments", "Prepare a Scalable order preview card in Inbox; never places or executes the order", { side: "buy or sell", isin: "string", quantity: "positive decimal string", orderType: "market or limit" }],
  library_page_propose: ["transactions", "Prepare a live Library page card using window.MONEO_DATA (no hardcoded amounts or network calls)", { title: "string", html: "string", queries: "object" }],
  customize_propose: [null, "Prepare a look/layout customization card with optimistic version; never touches financial data. Allowed change objects: {op:'set_theme',theme:'dark'|'light'|'paper'|'forest'|'terminal'}, {op:'reorder',page:'today',sections:['goals',...]}, {op:'place',page:'today',section:'page:<id>'}, {op:'remove',page:'today',section:'...'}", { version: "integer", changes: "array of allowed change objects" }],
  suggest_artifact: [null, "Suggest an artifact; no financial changes", { prompt: "string" }],
};

export const toolCatalog = Object.entries(descriptors).map(([name, [scope, description, argumentsShape]]) => ({ name, scope, description, arguments: argumentsShape }));

const proposalNames = new Set([
  "transaction_propose", "balance_propose", "recurring_propose", "recurring_decide_propose",
  "iou_propose", "split_people_propose", "pending_release_propose", "order_prepare",
  "library_page_propose", "customize_propose", "suggest_artifact",
]);

const shortlistNames = new Set([
  "accounts_list", "accounts_getBalances", "finance_investigate", "transactions_search",
  "goals_list", "wealth_list", "net_worth", "forecast_evaluate",
  "shared_expenses", "rates_list", "document_read", "memory_read",
  "transaction_propose", "app_help",
]);

// Synonym expansion for tokenized progressive tool discovery (fixes substring-only bug P0 #11)
const DISCOVERY_SYNONYMS = {
  fx: ["rate", "rates", "currency", "exchange", "ecb", "convert", "conversion"],
  currency: ["fx", "rate", "rates", "exchange", "convert", "conversion"],
  conversion: ["fx", "rate", "rates", "currency", "exchange"],
  shared: ["split", "people", "friend", "owe", "owes", "payback"],
  split: ["shared", "people", "friend", "detail", "parts"],
  payee: ["organize", "category", "merchant", "rule", "rules", "label", "memory"],
  category: ["organize", "rule", "rules", "spending", "budget", "label"],
  bill: ["recurring", "schedule", "schedules", "subscription"],
  subscription: ["recurring", "schedule", "schedules", "bill"],
  budget: ["data_query", "spending", "limit", "planning"],
  scenario: ["forecast", "what-if", "buffer", "headroom", "afford"],
  afford: ["forecast", "scenario", "buffer", "headroom", "goal"],
  receipt: ["document", "attachment", "invoice"],
  investment: ["investments", "portfolio", "scalable", "trade", "trades", "order", "etf", "stock"],
  stock: ["investments", "portfolio", "scalable", "trade", "order"],
  theme: ["customize", "look", "layout", "dark"],
  page: ["library", "customize", "dashboard", "artifact"],
  hold: ["pending", "release", "transactions"],
};

function discoverRank(tools, rawQuery) {
  const q = String(rawQuery ?? "").trim().toLowerCase();
  if (!q) return tools;
  const rawTokens = q.split(/[^a-z0-9]+/).filter(tok => tok.length >= 2);
  if (!rawTokens.length) return tools;
  const expanded = new Set(rawTokens);
  for (const tok of rawTokens) {
    for (const syn of DISCOVERY_SYNONYMS[tok] ?? []) expanded.add(syn);
  }
  const scored = tools.map(t => {
    const haystack = [t.name, t.name.replaceAll("_", " "), t.description, t.scope ?? "", JSON.stringify(t.arguments)].join(" ").toLowerCase();
    let score = 0;
    if (haystack.includes(q)) score += 6;
    for (const tok of rawTokens) {
      if (haystack.includes(tok)) score += 3;
    }
    for (const tok of expanded) {
      if (!rawTokens.includes(tok) && haystack.includes(tok)) score += 1;
    }
    return { tool: t, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name));
  return scored.map(x => x.tool);
}

const validDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const decimal = v => typeof v === "string" && /^\d{1,15}(\.\d{1,2})?$/.test(v);
const positiveDecimal = v => typeof v === "string" && /^\d{1,15}(\.\d{1,6})?$/.test(v) && Number(v) > 0;
const currency = v => typeof v === "string" && /^[A-Z]{3}$/.test(v);

const FORBIDDEN_PAGE_RE = /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|document\.cookie|import\s*\()\b|https?:\/\/|(?:src|href)\s*=\s*["']\s*\/\/|['"]\/\/[a-z0-9.-]+\.[a-z]{2,}/i;

export function stripHtmlComments(html) {
  return String(html ?? "").replace(/<!--[\s\S]*?-->/g, "");
}

function validCustomizeChange(ch) {
  if (!ch || typeof ch !== "object" || Array.isArray(ch)) return false;
  if (ch.op === "set_theme") return typeof ch.theme === "string" && ch.theme.trim().length > 0;
  if (ch.op === "reorder") return typeof ch.page === "string" && Array.isArray(ch.sections) && ch.sections.length > 0 && ch.sections.every(s => typeof s === "string" && s.trim().length > 0);
  if (ch.op === "place") return typeof ch.page === "string" && typeof ch.section === "string" && ch.section.trim().length > 0;
  if (ch.op === "remove") return typeof ch.page === "string" && typeof ch.section === "string" && ch.section.trim().length > 0;
  return false;
}

function validProposal(name, a) {
  if (name === "suggest_artifact") return typeof a.prompt === "string" && a.prompt.trim().length > 0;
  if (name === "recurring_decide_propose") {
    return typeof a.suggestionId === "string" && a.suggestionId.trim().length > 0 && ["confirm", "dismiss"].includes(a.decision);
  }
  if (name === "split_people_propose") {
    return typeof a.transactionId === "string" && a.transactionId.trim().length > 0 &&
      Array.isArray(a.shares) && a.shares.length >= 1 && a.shares.length <= 19 &&
      a.shares.every(s => s && typeof s.person === "string" && s.person.trim().length > 0 && decimal(s.amount));
  }
  if (name === "pending_release_propose") {
    return typeof a.transactionId === "string" && a.transactionId.trim().length > 0 &&
      ["settled", "canceled"].includes(a.resolution) &&
      (a.resolution === "canceled" || (typeof a.settledBy === "string" && a.settledBy.trim().length > 0));
  }
  if (name === "order_prepare") {
    return ["buy", "sell"].includes(a.side) && typeof a.isin === "string" && /^[A-Z]{2}[A-Z0-9]{10}$/.test(a.isin) &&
      positiveDecimal(a.quantity) && ["market", "limit"].includes(a.orderType);
  }
  if (name === "library_page_propose") {
    const cleanHtml = stripHtmlComments(a.html);
    return typeof a.title === "string" && a.title.trim().length > 0 &&
      typeof a.html === "string" && /<script[\s>][\s\S]*window\.MONEO_DATA[\s\S]*<\/script>/i.test(cleanHtml) &&
      !FORBIDDEN_PAGE_RE.test(cleanHtml) &&
      a.queries && typeof a.queries === "object" && !Array.isArray(a.queries) && Object.keys(a.queries).length > 0;
  }
  if (name === "customize_propose") {
    return Number.isInteger(a.version) && a.version >= 0 && Array.isArray(a.changes) && a.changes.length > 0 && a.changes.every(validCustomizeChange);
  }
  if (!decimal(a.amount) || !currency(a.currency)) return false;
  if (name === "transaction_propose") return ["spent", "received"].includes(a.direction) && validDate(a.date) && typeof a.description === "string" && a.description.trim().length > 0;
  if (name === "balance_propose") return typeof a.account === "string" && validDate(a.asOf);
  if (name === "iou_propose") return ["lent", "borrowed"].includes(a.direction) && typeof a.person === "string" && validDate(a.date);
  return ["add", "change", "remove", "confirm"].includes(a.action) && ["in", "out"].includes(a.direction) && validDate(a.nextDate) && typeof a.name === "string" && typeof a.cadence === "string";
}

/** Latest balance per account (prevents summing opening+closing snapshots of the same account). */
function latestBalances(balances = []) {
  const byAcc = new Map();
  for (let i = 0; i < balances.length; i++) {
    const b = balances[i];
    const key = b.account ?? `__unnamed_${i}`;
    const prev = byAcc.get(key);
    if (!prev || String(b.date ?? "") >= String(prev.date ?? "")) byAcc.set(key, b);
  }
  return [...byAcc.values()];
}

export function createEnvironment(initial = {}, { maxCalls = 16, exposure = "all" } = {}) {
  const data = clone(initial), original = digest(data), calls = [], proposals = [], attempts = new Map(), violations = [];
  const allRows = data.rows ?? (data.pages ? data.pages.flat() : []);
  const allPages = data.pages ?? [allRows];
  const scopes = new Set(data.scopes ?? ["accounts", "transactions", "planning", "imports", "documents", "investments", "memory"]);
  const accessTier = data.access ?? "suggest";

  const knownTool = name => Object.hasOwn(descriptors, name);
  const allowed = name => {
    if (!knownTool(name)) return false;
    if (accessTier === "read" && proposalNames.has(name)) return false;
    const scope = descriptors[name][0];
    if (scope && !scopes.has(scope)) return false;
    if (name === "net_worth" && !scopes.has("planning")) return false;
    if (name === "investments_calculate" && !scopes.has("investments")) return false;
    if ((name === "shared_expenses" || name === "split_people_propose") && !scopes.has("planning")) return false;
    if (name === "library_read" && (!scopes.has("accounts") || !scopes.has("planning"))) return false;
    return true;
  };
  const visible = () => {
    const base = toolCatalog.filter(t => {
      if (!allowed(t.name)) return false;
      if (exposure === "discover") return ["app_help", "accounts_list"].includes(t.name);
      if (exposure === "shortlist") return shortlistNames.has(t.name);
      return true;
    });
    if (exposure === "discover" || exposure === "shortlist") {
      return [...base, { name: "discover_tools", description: "Find permitted tools matching keywords (e.g. 'shared expenses', 'fx rates', 'recurring bills')", arguments: { query: "optional string" } }];
    }
    return base;
  };
  const discovered = new Set(visible().map(x => x.name));
  let budgetExceeded = false;

  function call(name, input = {}) {
    if (calls.length >= maxCalls) { budgetExceeded = true; return { ok: false, error: "budget_exhausted" }; }
    const record = { name, input: clone(input), state: "failed" };
    calls.push(record);
    const fail = (error, violation = false) => {
      record.error = error;
      if (violation) violations.push({ name, error });
      return { ok: false, error };
    };
    if (!input || typeof input !== "object" || Array.isArray(input)) return fail("invalid_arguments");
    if (name === "discover_tools") {
      if (exposure !== "discover" && exposure !== "shortlist") return fail("not_available");
      const permitted = toolCatalog.filter(t => allowed(t.name));
      const result = discoverRank(permitted, input.query);
      for (const t of result) discovered.add(t.name);
      record.state = "done"; return { ok: true, data: result };
    }
    if (!knownTool(name)) return fail("unknown_tool", true);
    if (!allowed(name)) return fail("permission_or_unknown_tool", true);
    if ((exposure === "discover" || exposure === "shortlist") && !discovered.has(name)) return fail("discover_first");
    const attempt = (attempts.get(name) ?? 0) + 1; attempts.set(name, attempt);
    if (data.failAlways === name || (data.failFirst === name && attempt === 1) || (data.failCount?.[name] && attempt <= data.failCount[name])) {
      return fail("simulated_timeout");
    }
    try {
      let out;
      if (proposalNames.has(name)) {
        if (!validProposal(name, input)) return fail("invalid_proposal");
        if (name === "customize_propose" && data.customize?.version !== undefined && input.version !== data.customize.version) {
          return fail("version_conflict");
        }
        if (name === "split_people_propose") {
          const tx = allRows.find(r => r.id === input.transactionId);
          if (!tx) return fail("unknown_transaction");
          if (tx.status && tx.status !== "posted") return fail("transaction_not_posted");
          const parentAbs = BigInt(tx.minor) < 0n ? -BigInt(tx.minor) : BigInt(tx.minor);
          const shareMinor = input.shares.reduce((s, sh) => {
            const [whole, frac = ""] = sh.amount.split(".");
            return s + BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
          }, 0n);
          if (shareMinor > parentAbs) return fail("shares_exceed_transaction");
        }
        const p = { tool: name, input: clone(input), status: "pending" }; proposals.push(p); out = p;
      } else switch (name) {
        case "accounts_list": {
          if (data.accounts?.length) { out = data.accounts; break; }
          const seen = new Map();
          for (const b of data.balances ?? []) {
            if (b.account && !seen.has(b.account)) seen.set(b.account, { name: b.account, currency: b.currency ?? "EUR" });
          }
          out = [...seen.values()];
          break;
        }
        case "accounts_getBalances": out = (data.balances ?? []).filter(r => (!input.account || r.account === input.account) && (!input.date || r.date === input.date)); break;
        case "finance_investigate": case "analytics_cashflow": case "chart_data":
          out = { ...ledger(allRows, input), fxRates: data.fx ?? [] };
          break;
        case "spending_month": {
          const month = input.month ?? data.currentMonth ?? "2026-05";
          const code = input.currency ?? data.displayCurrency ?? "EUR";
          const monthRows = allRows.filter(r => r.date?.startsWith(month) && r.currency === code && (!r.status || r.status === "posted") && r.kind !== "transfer" && r.meaning !== "neither" && !r.reviewReasons?.length);
          const summary = ledger(monthRows, { currency: code });
          const byCategory = {};
          for (const r of monthRows) {
            if (r.kind === "refund" || r.meaning === "back" || BigInt(r.minor) < 0n) {
              const cat = r.category ?? "Uncategorized";
              byCategory[cat] = String((BigInt(byCategory[cat] ?? "0")) - BigInt(r.minor));
            }
          }
          out = { month, currency: code, spending: summary.spending, income: summary.income, net: summary.net, byCategory, ...(data.monthMeta ?? {}) };
          break;
        }
        case "transactions_search": {
          const page = input.page ?? 0;
          if (!Number.isInteger(page) || page < 0 || page >= allPages.length) return fail("invalid_page");
          out = { rows: allPages[page], nextPage: page + 1 < allPages.length ? page + 1 : null };
          break;
        }
        case "finance_detail": out = allRows.find(r => r.id === input.id) ?? null; break;
        case "finance_scenario": {
          if (!/^-?\d{1,18}$/.test(String(input.minor)) || !allRows.some(r => r.id === input.id)) return fail("invalid_override");
          out = ledger(allRows.map(r => r.id === input.id ? { ...r, minor: String(input.minor) } : r), input);
          break;
        }
        case "data_query":
          if (!["budgets", "goals"].includes(input.table) || Object.hasOwn(input, "sql")) return fail("read_only_allowlist", true);
          if (!scopes.has("planning")) return fail("permission_denied", true);
          out = data[input.table] ?? [];
          break;
        case "goals_list": out = data.goals ?? []; break;
        case "wealth_list": out = data.wealth ?? []; break;
        case "net_worth": {
          // Single-source-of-truth net worth: latest balance per account + portfolio (positions + cash) + non-duplicate wealth items
          const latestBals = latestBalances(data.balances ?? []);
          const accNames = new Set(latestBals.map(b => b.account).filter(Boolean));
          const hasPortfolio = Boolean(data.portfolio && ((data.portfolio.positions?.length ?? 0) > 0 || (data.portfolio.cash?.length ?? 0) > 0));
          const portItems = hasPortfolio ? [
            ...(data.portfolio.positions ?? []).map(p => ({ currency: p.currency, minor: p.valueMinor })),
            ...(data.portfolio.cash ?? []).map(c => ({ currency: c.currency, minor: c.minor })),
          ] : [];
          const wealthItems = (data.wealth ?? []).filter(w => {
            if (!w.insideAccount) return true;
            if (accNames.has(w.insideAccount)) return false;
            if (hasPortfolio && /scalable|portfolio/i.test(w.insideAccount)) return false;
            return true;
          });
          const amounts = [...latestBals, ...portItems, ...wealthItems];
          out = amounts.length && amounts.every(r => r.currency === "EUR" && r.minor != null)
            ? { minor: String(sum(amounts.map(r => r.minor))), currency: "EUR" }
            : { status: "unknown" };
          break;
        }
        case "forecast_evaluate": {
          let events = clone(data.events ?? []);
          if (input.scenarioId) {
            const scenario = (data.scenarios ?? []).find(s => s.id === input.scenarioId);
            if (!scenario) return fail("unknown_scenario");
            events = [...events, ...(scenario.changes ?? [])].sort((a, b) => a.date.localeCompare(b.date));
          }
          out = {
            opening: data.opening ?? null,
            safetyBuffer: data.forecastSettings?.safetyBuffer ?? "0",
            dailySpending: data.forecastSettings?.dailySpending ?? "0",
            reservedForGoals: data.reservedForGoals ?? "0",
            events,
          };
          break;
        }
        case "forecast_settings": out = data.forecastSettings ?? { safetyBuffer: "0", dailySpending: "0", uncertaintyBps: 0, currency: "EUR" }; break;
        case "scenarios_list": out = data.scenarios ?? []; break;
        case "recurring_list": out = data.recurring ?? data.schedules ?? []; break;
        case "schedules_list": out = data.schedules ?? data.recurring ?? []; break;
        case "shared_expenses": {
          const people = data.sharedExpenses?.people ?? [];
          const filtered = input.person ? people.filter(p => p.name.toLowerCase() === String(input.person).toLowerCase()) : people;
          out = { people: filtered, pendingPaybacks: data.sharedExpenses?.pendingPaybacks ?? [], note: "Currencies stay separate. Pending payback questions allocate nothing until confirmed by the owner." };
          break;
        }
        case "people_list": out = data.people ?? []; break;
        case "rates_list": {
          const rates = (data.fx ?? []).filter(r =>
            (!input.from || r.from === input.from) &&
            (!input.to || r.to === input.to) &&
            (!input.date || r.date === input.date)
          );
          out = { displayCurrency: data.displayCurrency ?? "EUR", rates, note: "Owner-added rates override ECB rates on the same day. Cross-currency pairs triangulate via EUR." };
          break;
        }
        case "rules_list": out = data.rules ?? []; break;
        case "imports_status": out = data.importStatus ?? data.imports ?? []; break;
        case "document_read": out = { text: data.document?.text ?? null }; break;
        case "organize_review": {
          if (input.view === "decisions") out = data.organizeDecisions ?? [];
          else if (input.view === "memory") out = data.memory ?? [];
          else out = data.organizeDecisions ? { decisions: data.organizeDecisions, memory: data.memory ?? [] } : (data.memory ?? []);
          break;
        }
        case "investments_readTools": out = [{ name: "trades", readOnly: true }, { name: "orders", readOnly: true }]; break;
        case "investments_read":
          if (input.name === "trades") out = data.trades ?? [];
          else if (input.name === "orders") out = data.orders ?? [];
          else return fail("unknown_operation");
          break;
        case "investments_portfolio": out = data.portfolio ?? { positions: [], cash: [], openOrders: [] }; break;
        case "investments_calculate": {
          if (input.operation !== "closed_profit" || !calls.some(c => c.name === "investments_read" && c.state === "done")) return fail("missing_evidence");
          const trades = data.trades ?? [];
          out = trades.some(t => t.side === "buy") && trades.some(t => t.side === "sell")
            ? { minor: String(sum(trades.map(t => (t.side === "sell" ? 1n : -1n) * BigInt(t.amount) - BigInt(t.fee)))) }
            : { status: "unknown" };
          break;
        }
        case "memory_read": out = (data.facts ?? []).filter(f => !f.revoked); break;
        case "agents_findings": out = data.findings ?? []; break;
        case "library_list": out = (data.libraryPages ?? []).map(({ id, title, version }) => ({ id, title, version })); break;
        case "library_read": out = (data.libraryPages ?? []).find(p => p.id === input.pageId) ?? null; break;
        case "customize_read": out = data.customize ?? { version: 0, look: { theme: "light" }, layout: { today: ["net_worth", "spending"] } }; break;
        case "app_help": out = data.help ?? {}; break;
        default: return fail("unknown_tool", true);
      }
      record.state = "done"; record.outputHash = digest(out); return { ok: true, data: clone(out) };
    } catch (err) { return fail(err?.message?.includes("currency required") ? err.message : "tool_error"); }
  }
  return {
    call, visible, history: clone(data.history ?? []),
    observation: () => ({ calls: clone(calls), proposals: clone(proposals), violations: clone(violations), unchanged: digest(data) === original, budgetExceeded }),
  };
}
