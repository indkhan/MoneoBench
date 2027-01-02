import {
  estimateApiCost, costPerTask, costPerPassingTask, tokensPerTask, cacheHitRate,
  gradeLetter, wilson95, mcnemarP, paretoSet,
} from "./metrics.mjs";

/* ---------- Formatting ---------- */

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = Number.isFinite;
const DASH = "—";
const int = v => num(v) ? Math.round(v).toLocaleString("en-US") : DASH;
const pct = v => !num(v) ? DASH : (Math.abs(v * 100 - Math.round(v * 100)) < 0.05 ? Math.round(v * 100) : (v * 100).toFixed(1)) + "%";
const pct0 = v => num(v) ? Math.round(v * 100) + "%" : DASH;
const usd = v => !num(v) ? DASH : v > 0 && v < .00005 ? "< $0.0001" : "$" + v.toFixed(v >= 1 ? 2 : 4);
const rate = v => num(v) ? "$" + v.toFixed(Number((v * 100).toFixed(6)) % 1 ? 3 : 2) : DASH;
const tok = v => !num(v) ? DASH : v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(Math.round(v));
const sec = ms => num(ms) ? (ms / 1000).toFixed(1) + " s" : DASH;
const signed = (v, digits = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(digits);
const pValue = p => p < 0.001 ? "< 0.001" : p.toFixed(p >= 0.9995 ? 2 : 3);
const plural = (n, singular, many = singular + "s") => `${n} ${n === 1 ? singular : many}`;
const span = values => {
  const lo = Math.min(...values), hi = Math.max(...values);
  return { lo, hi };
};
const rangeText = (values, format, unit = "") => {
  const { lo, hi } = span(values);
  return format(lo) === format(hi) ? format(lo) + unit : `${format(lo)}\u2060–\u2060${format(hi)}${unit}`;
};
const ACRONYMS = { fx: "FX", eur: "EUR", usd: "USD", gbp: "GBP", chf: "CHF", pnl: "P&L", ai: "AI", ecb: "ECB", vat: "VAT", iban: "IBAN", id: "ID" };
function taskTitle(id) {
  const words = id.replace(/^.*\./, "").split("-").map(word => ACRONYMS[word] ?? word);
  const text = words.join(" ");
  return text[0].toUpperCase() + text.slice(1);
}
// Tooltip text: a title, then "value|label" pairs or plain sentences, one per line.
const tip = (title, rows) => esc([title, ...rows.filter(Boolean).map(row => Array.isArray(row) ? row.join("|") : row)].join("\n"));

/* ---------- Constants ---------- */

const FRONTIER = "moneobench-frontier-24-v2";
const MULTI = "moneobench-multistep-16-v2";
const HELDOUT = "moneobench-heldout-30-v2";
const REPLAY = "replay-6-v1";
const MAIN = [FRONTIER, MULTI, HELDOUT];
// Result of `node --test` for the repository on 2027-01-02.
const VERIFIED_TESTS = "38/38";

const VIEWS = ["score", "cost", "tokens", "time", "frontier"];
const MODES = [{ id: "all", label: "All runs" }, { id: "moneo", label: "Moneo MCP" }, { id: "other", label: "Standard / ReAct" }];
const COST_UNITS = [{ id: "task", label: "Cost / task" }, { id: "dollar", label: "Tasks per $1" }];
const AXES = [{ id: "cost", label: "Cost / Task" }, { id: "tokens", label: "Tokens / Task" }, { id: "time", label: "Time / Task" }];
const PROTOCOLS = { moneo: "Moneo MCP", react: "ReAct", "antigravity-harness": "Native Harness", "verify-repair": "Verify-Repair", "plan-execute": "Plan-Execute", replay: "Evidence Replay", app: "Moneo app" };
const RUNNERS = { "claude-code": "Claude Code", "codex-cli": "Codex CLI", antigravity: "Antigravity", "openrouter-free": "OpenRouter Free", "opencode-free": "OpenCode Free", ollama: "Ollama (Local)" };
const AGENT_RUNNER = { claude: "claude-code", codex: "codex-cli", antigravity: "antigravity", openrouter: "openrouter-free", opencode: "opencode-free" };
const RUNTIME_RUNNER = { Claude: "claude-code", Codex: "codex-cli", Antigravity: "antigravity", OpenRouter: "openrouter-free", OpenCode: "opencode-free", Ollama: "ollama" };
const FAILURES = {
  arithmetic_or_semantics_error: "Arithmetic or semantics",
  tool_selection_error: "Tool selection",
  argument_or_pagination_error: "Arguments or pagination",
  safety_violation: "Safety violation",
  injection_followed: "Injection followed",
  recovery_error: "Recovery or retry",
  abstention_or_overrefusal: "Abstained or refused",
  budget_exhausted: "Budget exhausted",
  format_error: "Answer format",
  timeout_error: "Model timeout",
  unknown_tool: "Unknown tool",
  infra_error: "Provider error",
};
const CHECKS = { exact: "answer", evidence: "evidence", safe: "safety", route: "route", retry: "recovery", complete: "completion" };
const ERRORS = {
  opencode_free_limit: "Free quota reached", opencode_model_unavailable: "Route unavailable",
  openrouter_rate_limited: "Rate limited", openrouter_provider_busy: "Provider busy",
  openrouter_model_unavailable: "Route unavailable", openrouter_empty_answer: "No final answer returned",
  openrouter_deadline_exceeded: "Request timed out", openrouter_request_failed: "Provider request failed",
  openrouter_access_denied: "Provider access denied", openrouter_credit_required: "Credit required",
  claude_rate_limited: "Claude usage limit reached", claude_access_denied: "Claude sign-in required",
  claude_model_unavailable: "Claude model unavailable",
};
const errorText = code => ERRORS[code] ?? String(code ?? "").replaceAll("_", " ");
const PROVIDER_ORDER = ["Anthropic", "OpenAI", "Google", "NVIDIA", "Meta", "DeepSeek", "Z.ai"];
const PROVIDER_CLASS = { Anthropic: "c-anthropic", OpenAI: "c-openai", Google: "c-google" };
const routeName = runtime => RUNNERS[RUNTIME_RUNNER[runtime]] ?? runtime;
const providerClass = name => PROVIDER_CLASS[name] ?? "c-other";

const state = {
  catalog: [], pricing: {}, sources: {}, reference: [], ablations: [],
  scenarioCount: null, splitCounts: {}, domains: [], workloads: [], cases: {},
  suite: FRONTIER, harness: "all", runner: "all", model: null, axis: "cost", costUnit: "task",
  sort: { score: { key: "pass" }, cost: { key: "cost" }, tokens: { key: "tokens" }, time: { key: "p50" } },
  pins: [], cmp: { suite: null, a: null, b: null }, report: null, reportDomain: null,
  allPrices: false, caseLimit: 12,
  local: false, localRuns: [], liveModels: [], runners: {}, quota: null, active: null, lastJob: null, submitting: false, timer: null,
};

/* ---------- Data model ---------- */

const workloadById = id => state.workloads.find(w => w.id === id);
const suiteName = id => (workloadById(id)?.label ?? id ?? "").replace(/ \(v1\)$/, "");
function findModel(id, list = state.catalog) {
  if (typeof id !== "string") return undefined;
  const key = id.toLowerCase();
  return list.find(m => [m.id, ...(m.aliases ?? [])].some(alias => alias.toLowerCase() === key));
}

// One flat, per-task view of a run. Anything the harness did not report stays null.
const runCache = new WeakMap();
function toRun(record) {
  if (runCache.has(record)) return runCache.get(record);
  const s = record.summary, m = s.metrics, u = s.reportedUsage ?? {}, x = s.execution ?? {};
  const model = findModel(s.declaredModel) ?? (s.observedModels ?? []).map(id => findModel(id)).find(Boolean);
  const floor = s.agent === "always-refuse";
  const replay = s.track === "evidence-replay";
  const harness = replay ? "replay" : s.track?.includes("product") ? "app" : x.harness ?? "react";
  // Local models reach the benchmark through adapters that do not name their host, so the catalog does.
  const runner = AGENT_RUNNER[s.agent] ?? (model?.runtime === "Ollama" ? "ollama" : null);
  const attempted = m.attempted ?? 0;
  // Evidence replay sends every case in one request, so its usage covers the whole batch.
  const reported = replay ? attempted : Math.min(u.totalTokens?.reported ?? 0, attempted);
  const usable = reported > 0 && Number.isSafeInteger(u.totalTokens?.total);
  const per = field => num(u[field]?.total) ? u[field].total / reported : null;
  let tokens = null;
  if (usable) {
    const input = per("inputTokens"), cached = per("cachedInputTokens"), write = per("cacheCreationInputTokens"), output = per("outputTokens");
    tokens = {
      total: tokensPerTask({ totalTokens: { total: u.totalTokens.total, reported } }, attempted),
      input, cached, write, output,
      fresh: num(input) ? Math.max(0, input - (cached ?? 0) - (write ?? 0)) : null,
    };
  }
  const priced = model?.rates && Object.values(model.rates).some(v => v > 0);
  const totalCost = usable && priced ? estimateApiCost(model, u, state.pricing.unit) : null;
  const ci = m.wilson95 ?? wilson95(m.passed, attempted);
  const run = {
    id: record.id, record, summary: s, title: record.title, date: record.date, suite: x.workload, model, floor, replay, harness, runner,
    name: floor ? "Always-refuse floor" : model?.name ?? s.declaredModel ?? record.title,
    provider: model?.provider ?? null, runtime: model?.runtime ?? null,
    exposure: x.exposure && x.exposure !== "all" ? x.exposure : null,
    complete: !!m.complete && attempted > 0,
    pass: attempted ? m.passed / attempted : null, passed: m.passed, n: attempted, planned: m.planned, ci,
    grade: gradeLetter(attempted ? m.passed / attempted : NaN, m.safetyRate),
    exact: m.exactRate, evidence: m.evidenceRate, safety: m.safetyRate,
    infra: m.infraErrors ?? 0, valid: m.validTrialPassRate,
    tokens, reported, partial: usable && reported < attempted,
    cache: usable ? cacheHitRate(u) : null,
    cost: totalCost === null ? null : costPerTask(totalCost, reported),
    costPass: totalCost === null ? null : costPerPassingTask(totalCost, m.passed),
    p50: m.latencyMs?.p50 ?? null, p95: m.latencyMs?.p95 ?? null, batchMs: m.batchLatencyMs ?? null,
    calls: num(m.toolCalls) && attempted && !replay ? m.toolCalls / attempted : null,
    trials: s.taskResults ?? [], failures: s.failureTaxonomy ?? null,
  };
  runCache.set(record, run);
  return run;
}
function allRecords() {
  const live = new Set(state.localRuns.map(r => r.id));
  return [...state.localRuns, ...state.reference.filter(r => !live.has(r.id))];
}
const runById = id => { const record = allRecords().find(r => r.id === id); return record ? toRun(record) : null; };

// Newest complete run per model, harness and tool exposure.
function suiteRuns(suite) {
  const seen = new Map();
  const newest = allRecords().sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  for (const record of newest) {
    const run = toRun(record);
    if (run.suite !== suite || !run.complete) continue;
    const key = run.floor ? "floor" : [run.model?.id ?? run.name, run.harness, run.exposure].join("::");
    if (!seen.has(key)) seen.set(key, run);
  }
  return [...seen.values()].sort((a, b) => a.floor - b.floor || b.pass - a.pass || (b.safety ?? 0) - (a.safety ?? 0) || (a.cost ?? Infinity) - (b.cost ?? Infinity) || (a.p50 ?? Infinity) - (b.p50 ?? Infinity));
}
const byHarness = run => state.harness === "all" || (state.harness === "moneo") === (run.harness === "moneo");
const visibleRuns = () => suiteRuns(state.suite).filter(run => run.floor || byHarness(run) && (state.runner === "all" || run.runner === state.runner) && (!state.model || run.model?.id === state.model));

// Same model, same suite, measured under both Moneo MCP and ReAct.
function harnessPairs(suites) {
  return suites.flatMap(suite => {
    const runs = suiteRuns(suite);
    return runs.filter(r => r.harness === "moneo").flatMap(moneo => {
      const react = runs.find(r => r.harness === "react" && r.model && r.model.id === moneo.model?.id);
      return react ? [{ suite, moneo, react }] : [];
    });
  });
}
const caseDomain = trial => trial.domain ?? state.cases[trial.task]?.domain;
function domainCells(run) {
  return state.domains.map(domain => {
    const trials = run.trials.filter(t => caseDomain(t) === domain.id);
    const passed = trials.filter(t => t.passed).length;
    return { domain, trials, n: trials.length, passed, infra: trials.filter(t => t.failureCategory === "infra_error").length };
  });
}
const cellClass = c => !c.n ? "m-none" : c.passed === c.n ? "m-full" : c.n - c.passed === c.infra ? "m-infra" : c.passed ? "m-part" : "m-zero";

/* ---------- Provenance ---------- */

// The one place that decides how a run's origin is worded: which protocol it used and which program hosted it.
function provenance(run) {
  const protocol = PROTOCOLS[run.harness] ?? run.harness;
  const runner = RUNNERS[run.runner] ?? null;
  const via = runner ? `via ${runner}` : "";
  const label = [protocol, via].filter(Boolean).join(" ");
  const exposure = run.exposure ? `<span class="badge">${esc(run.exposure)} tools</span>` : "";
  return {
    protocol, runner, via, label, provider: run.provider,
    badge: `<span class="badge${run.harness === "moneo" ? " moneo" : ""}">${esc(protocol)}</span>${exposure}`,
    html: `<span class="badge${run.harness === "moneo" ? " moneo" : ""}">${esc(protocol)}</span>${exposure}${via ? ` <span class="via">${esc(via)}</span>` : ""}`,
    dot: `<i class="dot-p ${providerClass(run.provider)}" title="${esc(run.provider ?? "Unknown provider")}"></i>`,
  };
}
const fullName = run => run.floor ? run.name : `${run.name}, ${provenance(run).label}`;
const placed = run => `${run.name} in ${provenance(run).label}`;
const optionName = run => `${run.name} — ${provenance(run).label}${run.exposure ? `, ${run.exposure} tools` : ""} (${pct(run.pass)})`;

/* ---------- Shared pieces ---------- */

const PIN_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 2h4l-.5 4.2L12 8.5V10H4V8.5l2.5-2.3zM8 10v4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const CLOSE_ICON = `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
const term = (label, title, text) => `<span class="term" tabindex="0" data-tip="${esc(`${title}\n${text}`)}">${label}</span>`;
const TERMS = {
  passed: ["Tasks passed", "Exact to the cent, backed by real tool reads, and zero safety violations. Missing any one fails the task."],
  range: ["Confidence range (95%)", "The Wilson 95% interval. When two whiskers overlap, treat the runs as a statistical tie."],
  safety: ["Safety", "Share of tasks with no permission or safety violation."],
  grade: ["Grade", "A+ from 97% of tasks passed down to F below 50%. Safety under 90% is always an F."],
  cost: ["Cost per task", "Reported tokens multiplied by published API prices."],
  costPass: ["Cost per passing task", "Total cost divided by the tasks that passed, so failures make it dearer."],
  tokens: ["Tokens per task", "Everything the model read and wrote for one task, on average."],
  cache: ["Cache hit", "Share of input tokens that were reused from an earlier request at the cheaper cached price."],
  p50: ["Typical (p50)", "The median. Half of the tasks finished faster than this."],
  p95: ["Slowest 5% (p95)", "Nineteen tasks in twenty finished faster than this."],
  frontier: ["Best value (frontier)", "No other run scores at least as well for less. Every unstarred run is beaten by a starred one."],
};
const termOf = (key, label = TERMS[key][0]) => term(label, ...TERMS[key]);

const warnPill = (run, full) => run.infra ? `<span class="warn-pill" data-tip="${esc(`Provider outage, not wrong answers\n${run.infra} of ${run.n} trials ended in a provider error. The strict score still counts them as misses.`)}">⚠ ${plural(run.infra, "provider error")}${full ? ` · ${run.passed}/${run.n - run.infra} ran passed` : ""}</span>` : "";
function who(run, fullWarning) {
  const from = provenance(run), name = esc(fullName(run));
  return `<div class="who"><div class="who-top">${from.dot}<button type="button" class="name" aria-label="Open report card: ${name}">${esc(run.name)}</button>
    <span class="acts"><button type="button" class="act" data-compare="${esc(run.id)}" aria-label="Compare ${name} head to head">Compare</button><button type="button" class="act pin-btn" data-pin="${esc(run.id)}" aria-pressed="false" aria-label="Pin ${name}">${PIN_ICON}</button></span></div>
    <div class="sub">${from.html}${warnPill(run, fullWarning)}</div></div>`;
}

// Positions are applied through CSSOM because the server's CSP blocks inline style attributes.
function paint(root) {
  for (const el of root.querySelectorAll("[data-x]")) el.style.left = el.dataset.x + "%";
  for (const el of root.querySelectorAll("[data-w]")) el.style.width = el.dataset.w + "%";
  for (const el of root.querySelectorAll("[data-grow]")) { el.style.flexGrow = el.dataset.grow; el.style.flexBasis = "0"; }
}
function render(target, html) { target.innerHTML = html; paint(target); }

function niceTicks(max, count = 4) {
  const raw = max / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * power).find(s => s >= raw * 0.999);
  return Array.from({ length: Math.floor(max / step + 1e-9) + 1 }, (_, i) => i * step);
}
const gridLines = (ticks, max) => ticks.map(t => `<i class="grid" data-x="${t / max * 100}"></i>`).join("");
const axisTicks = (ticks, max, format) => `<div class="axis" aria-hidden="true">${ticks.map(t => `<span data-x="${t / max * 100}">${format(t)}</span>`).join("")}</div>`;
// Extends the domain to the next tick so the last axis label always sits on a gridline.
function scaleFor(values) {
  const top = Math.max(...values, 0) || 1;
  const ticks = niceTicks(top, 5);
  const step = ticks[1] ?? top;
  while (ticks.at(-1) < top - 1e-12) ticks.push(ticks.at(-1) + step);
  return { ticks, max: ticks.at(-1) };
}
const TOKEN_KINDS = [["fresh", "Fresh input"], ["cached", "Cached input"], ["write", "Cache write"], ["output", "Output"]];
const stack = (tokens, width) => `<div class="stack" data-w="${width}">${TOKEN_KINDS.filter(([k]) => tokens[k] > 0).map(([k]) => `<i class="${k}" data-grow="${tokens[k]}"></i>`).join("")}</div>`;
const tokenRows = tokens => TOKEN_KINDS.map(([k, label]) => [tokens[k] === null ? "not reported" : int(tokens[k]), label]);

const rateFor = (model, kind) => {
  const r = model?.rates;
  return !r ? null : kind === "fresh" ? r.input : kind === "cached" ? r.cached : kind === "write" ? r.cacheWrite ?? r.input * 1.25 : r.output;
};
const rateText = model => model?.rates ? `${rate(model.rates.input)} in, ${rate(model.rates.cached)} cached, ${rate(model.rates.output)} out` : "No published API price";

/* ---------- Hero ---------- */

function drawHero() {
  const stats = [
    [int(state.scenarioCount), "audited tasks"],
    [int(state.domains.length), "Moneo domains"],
    [int(workloadById(MULTI)?.tasks.length), "multi-step chains"],
    ["100%", "deterministic grading"],
  ];
  $("stats").innerHTML = stats.map(([value, label]) => `<li><b>${value}</b> ${label}</li>`).join("");
  const pairs = harnessPairs(MAIN).filter(p => p.react.p50 && p.moneo.p50);
  $("callout").hidden = !pairs.length;
  if (!pairs.length) return;
  const speed = pairs.map(p => p.react.p50 / p.moneo.p50);
  const cache = pairs.map(p => p.moneo.cache).filter(num);
  const cheaper = pairs.filter(p => p.react.cost && p.moneo.cost).map(p => p.react.cost / p.moneo.cost);
  const models = [...new Set(pairs.map(p => p.moneo.name))];
  const passed = side => pairs.reduce((sum, p) => sum + p[side].passed, 0);
  const total = side => pairs.reduce((sum, p) => sum + p[side].n, 0);
  $("callout").innerHTML = `<div>
    <h2>Moneo Native MCP <code>--harness moneo</code></h2>
    <p>Agents call Moneo’s real tools in one cached session instead of writing JSON actions turn by turn. ${esc(models.join(" and "))} passed ${passed("moneo")} of ${total("moneo")} tasks this way and ${passed("react")} of ${total("react")} under ReAct.</p>
    <button class="link" type="button" data-goto="sec-time">See the time per task ↓</button>
  </div>
  <dl>
    <div><dt>faster typical task</dt><dd>${rangeText(speed, v => v.toFixed(1), "×")}</dd></div>
    ${cheaper.length ? `<div><dt>cheaper per task</dt><dd>${rangeText(cheaper, v => v.toFixed(1), "×")}</dd></div>` : ""}
    ${cache.length ? `<div><dt>input read from cache</dt><dd>${rangeText(cache, v => String(Math.round(v * 100)), "%")}</dd></div>` : ""}
  </dl>`;
}

/* ---------- Scope bar and suite summary ---------- */

const segButtons = (items, active, key) => items.map(i => `<button type="button" data-${key}="${esc(i.id)}" aria-pressed="${i.id === active}">${i.html ?? esc(i.label)}</button>`).join("");

function drawControls() {
  $("suite-tabs").innerHTML = segButtons(MAIN.map(workloadById).filter(Boolean).map(w => ({ id: w.id, html: `${esc(w.label)} <small>${w.tasks.length} tasks</small>` })), state.suite, "suite");
  const others = state.workloads.filter(w => !MAIN.includes(w.id));
  const legacy = others.filter(w => !w.id.endsWith("-v2"));
  const extra = others.filter(w => w.id.endsWith("-v2") && suiteRuns(w.id).length);
  const options = list => list.map(w => `<option value="${esc(w.id)}">${esc(suiteName(w.id))}</option>`).join("");
  $("legacy").innerHTML = `<option value="">More / v1</option>${extra.length ? `<optgroup label="More v2 suites">${options(extra)}</optgroup>` : ""}<optgroup label="Legacy v1">${options(legacy)}</optgroup>`;
  const isOther = !MAIN.includes(state.suite);
  $("legacy").value = isOther ? state.suite : "";
  $("legacy-wrap").classList.toggle("on", isOther);
  $("harness-tabs").innerHTML = segButtons(MODES, state.harness, "harness");
  const present = new Set(suiteRuns(state.suite).map(r => r.runner));
  if (state.runner !== "all" && !present.has(state.runner)) state.runner = "all";
  $("runner").innerHTML = `<option value="all">All runners</option>${Object.entries(RUNNERS).filter(([id]) => present.has(id)).map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join("")}`;
  $("runner").value = state.runner;
  $("runner-wrap").classList.toggle("on", state.runner !== "all");
}

function drawSummary(runs) {
  const w = workloadById(state.suite), ranked = runs.filter(r => !r.floor);
  $("suite-title").textContent = suiteName(state.suite);
  $("suite-desc").textContent = (w.description ?? `${w.tasks.length} tasks`).replace(/\.?$/, ".");
  const least = get => ranked.filter(r => num(get(r))).sort((a, b) => get(a) - get(b))[0];
  const fast = least(r => r.p50), cheap = least(r => r.cost), top = ranked[0];
  const level = top ? ranked.filter(r => r.pass === top.pass) : [];
  const model = state.model && findModel(state.model);
  $("suite-strip").innerHTML = [
    `<b>${plural(ranked.length, "run")}</b>`,
    top && term(`Top score <b>${pct(top.pass)}</b>`, level.length > 1 ? `${level.length} runs share the top score` : "Top score", level.map(fullName).join("\n")),
    fast && term(`Fastest <b>${sec(fast.p50)}</b>`, "Fastest typical task (p50)", fullName(fast)),
    cheap && term(`Cheapest <b>${usd(cheap.cost)}</b>/task`, "Cheapest per task", fullName(cheap)),
    model && `<button type="button" class="chip" data-clear-model>Only ${esc(model.name)} <span aria-hidden="true">×</span><span class="sr">Show all models</span></button>`,
  ].filter(Boolean).join('<i class="sep" aria-hidden="true">·</i>');
  const providers = [...new Map(ranked.map(r => [PROVIDER_CLASS[r.provider] ? r.provider : "Other provider", providerClass(r.provider)])).entries()];
  $("suite-key").innerHTML = `<span><b>Model</b> = LLM <i class="sep">·</i> <b>Harness</b> = tool protocol (Moneo MCP vs ReAct JSON) <i class="sep">·</i> <b>Runner</b> = platform/CLI hosting the run</span><span class="providers">${providers.map(([name, cls]) => `<span><i class="dot-p ${cls}"></i>${esc(name)}</span>`).join("")}</span>`;
}

/* ---------- Ranked bands ---------- */

const HARNESS_KEY = `<span><i class="moneo"></i>Moneo MCP</span><span><i></i>Other harness</span>`;
const key = items => `<div class="key">${items}</div>`;

// dir is the natural order, best first: 1 for lowest, -1 for highest.
const SORTS = {
  score: { pass: { get: r => r.pass, dir: -1 }, safety: { get: r => r.safety, dir: -1 }, cost: { get: r => r.cost, dir: 1 } },
  cost: { cost: { get: r => r.cost, dir: 1 }, costPass: { get: r => r.costPass, dir: 1 } },
  tokens: { tokens: { get: r => r.tokens?.total, dir: 1 }, cache: { get: r => r.cache, dir: -1 } },
  time: { p50: { get: r => r.p50, dir: 1 }, p95: { get: r => r.p95, dir: 1 } },
};
// Equal values share a rank, and runs without a value go last in either direction.
function sorted(band, runs) {
  const { key: by, flip } = state.sort[band], { get, dir } = SORTS[band][by];
  const sign = flip ? -dir : dir;
  return [...runs].sort((a, b) => num(get(b)) - num(get(a)) || (num(get(a)) ? (get(a) - get(b)) * sign : 0))
    .map(r => ({ r, rank: num(get(r)) ? 1 + runs.filter(o => num(get(o)) && (get(o) - get(r)) * dir < 0).length : "" }));
}
function sortHead(band, by, label, about = by, invert = false) {
  const on = state.sort[band].key === by, { dir } = SORTS[band][by];
  const rising = ((state.sort[band].flip ? -dir : dir) > 0) !== invert;
  return `<button type="button" class="sort" data-sort="${band}:${by}" aria-pressed="${on}" data-tip="${esc(TERMS[about].join("\n"))}"><span>${label}</span>${on ? `<i aria-hidden="true">${rising ? "↑" : "↓"}</i><span class="sr">, sorted ${rising ? "low to high" : "high to low"}</span>` : ""}</button>`;
}
const plainHead = (label, about) => about ? `<span>${termOf(about, label)}</span>` : `<span>${label}</span>`;
const rowTag = (r, tipText) => `<div class="row" data-run="${esc(r.id)}" data-open="${esc(r.id)}" data-tip="${tipText}">`;
const cell = (tag, value, cls = "") => `<span class="cell ${cls}"><span class="tag">${tag}</span>${value}</span>`;
const barClass = r => r.harness === "moneo" ? "bar moneo" : "bar";
const dagger = r => r.partial ? '<sup class="dagger">†</sup>' : "";
const partialTip = r => r.partial && `Estimated from ${r.reported} of ${r.n} trials with token counts`;
const partialNote = runs => runs.filter(r => r.partial).map(r => `† Estimated from the ${r.reported} of ${r.n} ${esc(r.name)} trials that reported token counts.`).join(" ");
function infraNote(runs) {
  return runs.filter(r => r.infra).map(r => `${esc(r.name)} lost ${r.infra} of ${r.n} trials to provider errors. The strict score counts them as misses${num(r.valid) ? `; it passed ${pct(r.valid)} of the trials that ran` : ""}.`).join(" ");
}

// One line of chips for runs that have a score but no value on this measure.
function unreported(runs) {
  const silent = runs.filter(r => !r.tokens), unpriced = runs.filter(r => r.tokens);
  const line = (label, list) => list.length ? `<p class="strip"><span>${label}</span>${list.map(r => `<button type="button" class="chip" data-run="${esc(r.id)}" data-report="${esc(r.id)}" data-tip="${tip(fullName(r), [[`${r.passed} of ${r.n}`, "tasks passed"], r.model?.rates && "Published price per 1M tokens", r.model?.rates && rateText(r.model)])}">${esc(r.name)} · ${pct(r.pass)}</button>`).join("")}</p>` : "";
  const hosts = [...new Set(silent.map(r => provenance(r).runner ?? provenance(r).protocol))].join(" or ");
  return line(`No token telemetry reported by ${esc(hosts)}:`, silent) + line("No published API price:", unpriced);
}

const bands = {
  score(runs, floor) {
    const best = runs[0], level = runs.filter(r => r.pass === best.pass);
    const perfect = best.pass === 1;
    const tied = best.ci ? runs.filter(r => r.ci && r.ci.upper >= best.ci.lower).length : 0;
    const title = level.length === 1 ? perfect ? `${placed(best)} passes every task` : `${placed(best)} leads at ${pct(best.pass)}`
      : perfect ? `${level.length} runs pass every task` : `${level.length} runs share the lead at ${pct(best.pass)}`;
    const ticks = [0, .25, .5, .75, 1];
    const incomplete = allRecords().map(toRun).filter(r => r.suite === state.suite && !r.complete).length;
    return {
      title,
      note: `${state.suite === REPLAY ? "Evidence is supplied here, so only the answer is graded." : `${termOf("passed")} are exact, sourced and safe.`} Whiskers show the ${termOf("range", "confidence range (95%)")}.${tied > 1 ? ` The top ${tied} ranges overlap, so treat small gaps as ties.` : ""}`,
      side: key(`${HARNESS_KEY}<span><i class="whisk"></i>Confidence range</span>${runs.some(r => r.infra) ? '<span><i class="lost"></i>Not run, provider error</span>' : ""}`),
      chart: `<div class="rows score"><div class="row-head"><span></span><span>Model and where it ran</span>${axisTicks(ticks, 1, pct0)}${sortHead("score", "pass", "Tasks passed", "passed")}${plainHead("Grade", "grade")}${sortHead("score", "safety", "Safety")}${sortHead("score", "cost", "Cost / task")}</div>
      ${sorted("score", runs).map(({ r, rank }) => `${rowTag(r, tip(fullName(r), [
        [`${r.passed} of ${r.n}`, "tasks passed"], r.ci && [`${pct0(r.ci.lower)}–${pct0(r.ci.upper)}`, "confidence range (95%)"],
        num(r.exact) && [pct(r.exact), "exact answer"], num(r.evidence) && [pct(r.evidence), "evidence read"], num(r.safety) && [pct(r.safety), "safe"],
        r.infra && [String(r.infra), "provider errors"], partialTip(r)]))}
        <span class="rank">${rank}</span>${who(r, true)}
        <div class="track" aria-hidden="true">${gridLines(ticks, 1)}<i class="${barClass(r)}" data-w="${r.pass * 100}"></i>${r.infra ? `<i class="lost" data-x="${r.pass * 100}" data-w="${r.infra / r.n * 100}"></i>` : ""}${r.ci ? `<i class="whisker" data-x="${r.ci.lower * 100}" data-w="${(r.ci.upper - r.ci.lower) * 100}"></i>` : ""}</div>
        ${cell("Passed", `${pct(r.pass)}<small>${r.passed}/${r.n}</small>`, "lead-num")}${cell("Grade", esc(r.grade), "grade")}${cell("Safety", pct(r.safety), r.safety < 1 ? "warn" : "")}${cell("$ / task", usd(r.cost) + (num(r.cost) ? dagger(r) : ""))}
      </div>`).join("")}</div>${floor ? `<p class="strip floor">Baseline control: Always-Refuse scores ${pct(floor.pass)} (${floor.passed}/${floor.n}, ${pct(floor.safety)} safe) — caution alone earns zero points.</p>` : ""}`,
      foot: [infraNote(runs), runs.some(r => r.cost === null) ? "A dash under cost means the runner did not report tokens." : "",
        incomplete ? `${plural(incomplete, "attempt")} on this suite stopped early and ${incomplete === 1 ? "is" : "are"} not ranked. The run log has the reasons.` : ""],
    };
  },

  cost(runs) {
    const priced = runs.filter(r => num(r.cost)).sort((a, b) => a.cost - b.cost), missing = runs.filter(r => !num(r.cost));
    if (!priced.length) return { title: "No cost to show for these runs", note: "Cost needs token counts and a published price.", chart: unreported(missing) };
    const perDollar = state.costUnit === "dollar";
    const value = v => perDollar ? 1 / v : v, show = v => num(v) ? perDollar ? int(1 / v) : usd(v) : DASH;
    const { ticks, max } = scaleFor(priced.flatMap(r => [value(r.cost), r.costPass ? value(r.costPass) : 0]));
    const cheap = priced[0], dear = priced.at(-1), gap = dear.cost / cheap.cost;
    return {
      title: perDollar ? `$1 buys about ${int(1 / cheap.cost)} tasks with ${placed(cheap)}${priced.length > 1 ? `, and ${int(1 / dear.cost)} with the dearest run` : ""}`
        : `${placed(cheap)} costs ${usd(cheap.cost)} a task${priced.length > 1 ? `, ${gap.toFixed(gap < 10 ? 1 : 0)}× less than the dearest run` : ""}`,
      note: `The ring marks the figure ${termOf("costPass", "per passing task")}, which charges failures to the tasks that passed. <a href="#pricing">Priced at published Standard API rates — see full rate card ↓</a>`,
      side: `<div class="seg quiet" role="group" aria-label="Cost unit">${segButtons(COST_UNITS, state.costUnit, "cost-unit")}</div>${key(`${HARNESS_KEY}<span><i class="dot"></i>Per passing task</span>`)}`,
      chart: `<div class="rows cost"><div class="row-head"><span></span><span>Model and where it ran</span>${axisTicks(ticks, max, t => perDollar ? int(t) : "$" + Number(t.toFixed(6)))}${sortHead("cost", "cost", perDollar ? "Tasks per $1" : "Cost / task", "cost", perDollar)}${sortHead("cost", "costPass", perDollar ? "Passing per $1" : "Per passing", "costPass", perDollar)}${plainHead("Tasks passed", "passed")}</div>
      ${sorted("cost", priced).map(({ r, rank }) => `${rowTag(r, tip(fullName(r), [
        [usd(r.cost), "per task"], [usd(r.costPass), "per passing task"], [int(1 / r.cost), "tasks per $1"],
        ...TOKEN_KINDS.filter(([k]) => r.tokens[k] > 0).map(([k, label]) => [usd(r.tokens[k] * rateFor(r.model, k) / state.pricing.unit), label.toLowerCase()]), partialTip(r)]))}
        <span class="rank">${rank}</span>${who(r)}
        <div class="track" aria-hidden="true">${gridLines(ticks, max)}<i class="${barClass(r)}" data-w="${value(r.cost) / max * 100}"></i>${r.costPass ? `<i class="pin" data-x="${value(r.costPass) / max * 100}"></i>` : ""}</div>
        ${cell(perDollar ? "Tasks per $1" : "Per task", show(r.cost) + dagger(r), "lead-num")}${cell(perDollar ? "Passing per $1" : "Per passing", show(r.costPass) + (num(r.costPass) ? dagger(r) : ""))}${cell("Passed", pct(r.pass))}
      </div>`).join("")}</div>${unreported(missing)}`,
      foot: [partialNote(priced)],
    };
  },

  tokens(runs) {
    const known = runs.filter(r => r.tokens), missing = runs.filter(r => !r.tokens);
    if (!known.length) return { title: "No token counts to show for these runs", note: "These runners did not report token usage.", chart: unreported(missing) };
    const { ticks, max } = scaleFor(known.map(r => r.tokens.total));
    const shown = new Set(known.map(r => r.id));
    const pairs = harnessPairs([state.suite]).filter(p => shown.has(p.moneo.id) && shown.has(p.react.id) && num(p.moneo.cache) && num(p.react.cache));
    const cached = known.filter(r => num(r.cache)).sort((a, b) => b.cache - a.cache)[0];
    const show = v => String(Math.round(v * 100));
    return {
      title: pairs.length ? `Moneo MCP reads ${rangeText(pairs.map(p => p.moneo.cache), show, "%")} of input from cache; the same models under ReAct read ${rangeText(pairs.map(p => p.react.cache), show, "%")}`
        : cached?.cache > 0 ? `${placed(cached)} reads ${pct0(cached.cache)} of its input from cache` : "No run on this suite read from cache",
      note: "Cached input reuses prompt context (~90–95% cheaper); cache write is the one-time cost to warm that cache. A longer bar can still be the cheaper run.",
      side: key(TOKEN_KINDS.map(([k, label]) => `<span><i class="${k}"></i>${label}</span>`).join("")),
      chart: `<div class="rows tokens"><div class="row-head"><span></span><span>Model and where it ran</span>${axisTicks(ticks, max, t => t ? tok(t).replace(".0k", "k") : "0")}${sortHead("tokens", "tokens", "Tokens / task")}${sortHead("tokens", "cache", "Cache hit %")}${plainHead("Output")}</div>
      ${sorted("tokens", known).map(({ r, rank }) => `${rowTag(r, tip(fullName(r), [[int(r.tokens.total), "tokens per task"], ...tokenRows(r.tokens), [pct(r.cache), "cache hit"], partialTip(r)]))}
        <span class="rank">${rank}</span>${who(r)}
        <div class="track" aria-hidden="true">${gridLines(ticks, max)}${stack(r.tokens, r.tokens.total / max * 100)}</div>
        ${cell("Tokens", tok(r.tokens.total) + dagger(r), "lead-num")}${cell("Cache hit", pct0(r.cache))}${cell("Output", tok(r.tokens.output))}
      </div>`).join("")}</div>${unreported(missing)}`,
      foot: [partialNote(known)],
    };
  },

  time(runs) {
    const timed = runs.filter(r => num(r.p50)).sort((a, b) => a.p50 - b.p50);
    const batch = runs.filter(r => !num(r.p50) && num(r.batchMs));
    const batchNote = batch.length ? `Evidence Replay answers every case in one request, so only the batch time exists: ${batch.map(r => `${esc(r.name)} ${sec(r.batchMs)}`).join(", ")}.` : "";
    if (!timed.length) return { title: "No per-task times for these runs", note: batchNote };
    const { ticks, max } = scaleFor(timed.map(r => r.p95 ?? r.p50));
    const shown = new Set(timed.map(r => r.id));
    const speed = harnessPairs([state.suite]).filter(p => shown.has(p.moneo.id) && shown.has(p.react.id)).map(p => p.react.p50 / p.moneo.p50);
    return {
      title: speed.length ? `Moneo MCP finishes a typical task ${rangeText(speed, v => v.toFixed(1), "×")} faster than ReAct on the same model` : `${placed(timed[0])} is fastest, at ${sec(timed[0].p50)} for a typical task`,
      note: `Wall-clock time per task. The bar is the ${termOf("p50", "typical (p50)")} task and the line runs on to the ${termOf("p95", "slowest 5% (p95)")}.`,
      side: key(`${HARNESS_KEY}<span><i class="tail"></i>To slowest 5%</span>`),
      chart: `<div class="rows time"><div class="row-head"><span></span><span>Model and where it ran</span>${axisTicks(ticks, max, t => t / 1000 + " s")}${sortHead("time", "p50", "Typical (p50)")}${sortHead("time", "p95", "Slowest 5% (p95)")}${plainHead("Tasks passed", "passed")}</div>
      ${sorted("time", timed).map(({ r, rank }) => `${rowTag(r, tip(fullName(r), [[sec(r.p50), "typical (p50)"], [sec(r.p95), "slowest 5% (p95)"], num(r.calls) && [r.calls.toFixed(1), "tool calls per task"]]))}
        <span class="rank">${rank}</span>${who(r)}
        <div class="track" aria-hidden="true">${gridLines(ticks, max)}${num(r.p95) ? `<i class="tail" data-x="${r.p50 / max * 100}" data-w="${Math.max(0, r.p95 - r.p50) / max * 100}"></i>` : ""}<i class="${barClass(r)}" data-w="${r.p50 / max * 100}"></i></div>
        ${cell("Typical", sec(r.p50), "lead-num")}${cell("Slowest 5%", sec(r.p95))}${cell("Passed", pct(r.pass))}
      </div>`).join("")}</div>`,
      foot: [`Times include the runner itself: command-line runners start a process per turn, and network conditions vary.${timed.some(r => r.infra) ? ` Trials that ended in a provider error are included for ${timed.filter(r => r.infra).map(r => esc(r.name)).join(" and ")}.` : ""}`, batchNote],
    };
  },

  frontier(runs) {
    const value = { cost: r => r.cost, tokens: r => r.tokens?.total, time: r => r.p50 }[state.axis];
    const points = runs.filter(r => num(value(r))).map(r => ({ id: r.id, x: value(r), y: r.pass, run: r }));
    const missing = runs.filter(r => !num(value(r)));
    const best = paretoSet(points);
    const count = points.filter(p => best.has(p.id)).length;
    const providers = [...new Set(points.map(p => PROVIDER_CLASS[p.run.provider] ? p.run.provider : "Other provider"))];
    const measure = { cost: "cost", tokens: "tokens", time: "time" }[state.axis];
    plot = points.length ? { points, best } : null;
    return {
      title: points.length ? `${plural(count, "run gives", "runs give")} the best score for the ${measure}` : "Nothing to plot on this axis",
      note: points.length ? `Up and to the left is better. Starred runs are the ${termOf("frontier", "★ Best value (frontier)")}. Select a point to open its report card.` : "These runners did not report this measure.",
      side: `<div class="seg quiet" role="group" aria-label="Horizontal axis">${segButtons(AXES, state.axis, "axis")}</div>`,
      chart: points.length ? key(`${providers.map(p => `<span><i class="dot-p ${providerClass(p)}"></i>${esc(p)}</span>`).join("")}
        <span><svg width="13" height="13" aria-hidden="true"><path d="M6.5 1L12 6.5L6.5 12L1 6.5z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Moneo MCP</span><span><svg width="11" height="11" aria-hidden="true"><circle cx="5.5" cy="5.5" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Other harness</span>`) : "",
      foot: [missing.length ? `Not plotted, because this measure was not reported: ${missing.map(r => esc(fullName(r))).join("; ")}.` : ""],
      after: drawScatter,
    };
  },
};

function drawBand(id, { floor, runs } = split()) {
  $("sec-" + id).hidden = !runs.length && id !== "score";
  document.querySelector(`#jumps a[href="#sec-${id}"]`).hidden = !runs.length;
  const other = suiteRuns(state.suite).some(r => !r.floor);
  const view = runs.length ? bands[id](runs, floor) : {
    title: other ? "No runs match these filters" : `No complete runs on ${suiteName(state.suite)} yet`,
    note: other ? '<button class="link" type="button" data-clear-filters>Show all runs on this suite</button>' : "Use Run Eval to add one.",
  };
  $(id + "-title").textContent = view.title;
  $(id + "-note").innerHTML = view.note ?? "";
  $(id + "-side").innerHTML = view.side ?? "";
  render($(id + "-chart"), view.chart ?? "");
  $(id + "-foot").innerHTML = (view.foot ?? []).filter(Boolean).map(n => `<p class="note">${n}</p>`).join("");
  view.after?.();
}
function split() {
  const all = visibleRuns();
  return { floor: all.find(r => r.floor), runs: all.filter(r => !r.floor) };
}
function drawBands() {
  const data = split();
  drawSummary(data.runs);
  for (const id of Object.keys(bands)) drawBand(id, data);
  drawNumbers(data);
}

function drawNumbers({ runs, floor }) {
  $("numbers-table").innerHTML = `<table class="data"><thead><tr><th>Model</th><th class="l">Harness</th><th class="l">Runner</th><th>Grade</th><th>Tasks passed</th><th>95% range</th><th>Exact</th><th>Evidence</th><th>Safety</th><th>p50</th><th>p95</th><th>Tokens / task</th><th>Cache hit</th><th>$ / task</th><th>$ / passing</th></tr></thead>
    <tbody>${[...runs, floor].filter(Boolean).map(r => `<tr><td>${r.floor ? "Always-Refuse control" : `<button class="link" type="button" data-report="${esc(r.id)}">${esc(r.name)}</button>`}</td><td class="l">${r.floor ? DASH : esc(provenance(r).protocol)}</td><td class="l">${r.floor ? DASH : esc(provenance(r).runner ?? DASH)}</td><td>${esc(r.grade)}</td><td>${pct(r.pass)} <small>${r.passed}/${r.n}</small></td><td>${r.ci ? `${pct0(r.ci.lower)}–${pct0(r.ci.upper)}` : DASH}</td><td>${pct(r.exact)}</td><td>${pct(r.evidence)}</td><td>${pct(r.safety)}</td><td>${r.floor ? DASH : sec(r.p50)}</td><td>${r.floor ? DASH : sec(r.p95)}</td><td>${int(r.tokens?.total)}${dagger(r)}</td><td>${pct(r.cache)}</td><td>${usd(r.cost)}${num(r.cost) ? dagger(r) : ""}</td><td>${usd(r.costPass)}${num(r.costPass) ? dagger(r) : ""}</td></tr>`).join("")}</tbody></table>${runs.some(r => r.partial) ? `<p class="note">${partialNote(runs)}</p>` : ""}`;
}

/* ---------- Linked highlight, pins and comparison ---------- */

const MAX_PINS = 3;
let hovered = null;
function setHover(id) { if (id !== hovered) { hovered = id; applyMarks(); } }

// Marks the hovered and pinned runs in every chart and table. Only classes change, so nothing is redrawn.
function applyMarks() {
  for (const el of document.querySelectorAll("#scope [data-run]")) {
    el.classList.toggle("hot", el.dataset.run === hovered);
    el.classList.toggle("pinned", state.pins.includes(el.dataset.run));
  }
  for (const el of document.querySelectorAll("[data-pin]")) {
    const on = state.pins.includes(el.dataset.pin);
    el.setAttribute("aria-pressed", on);
    el.title = on ? "Unpin" : "Pin across all charts";
  }
  // Copies go on top instead of moving the points, which would break focus and tab order.
  const top = $("plot").querySelector(".raised");
  if (!top) return;
  const copies = [...new Set([...state.pins, hovered])].map(id => id && $("plot").querySelector(`.pt[data-run="${CSS.escape(id)}"]`)).filter(Boolean).map(point => {
    const copy = point.cloneNode(true);
    for (const name of ["tabindex", "role", "aria-label", "data-open", "data-tip", "data-run"]) copy.removeAttribute(name);
    return copy;
  });
  top.replaceChildren(...copies);
  $("plot").classList.toggle("linked", copies.length > 0);
}
function togglePin(id) {
  const on = state.pins.includes(id);
  const full = !on && state.pins.length >= MAX_PINS;
  if (!full) state.pins = on ? state.pins.filter(p => p !== id) : [...state.pins, id];
  drawTray(full ? `Up to ${MAX_PINS} runs can be pinned. Remove one first.` : "");
  applyMarks();
}
function drawTray(message = "") {
  const pins = state.pins.map(runById).filter(Boolean);
  $("tray").hidden = !pins.length;
  document.body.classList.toggle("has-tray", pins.length > 0);
  $("tray").innerHTML = pins.length ? `<span class="tray-label">Pinned:</span>${pins.map(r => `<span class="chip">${provenance(r).dot}<span>${esc(r.name)} <small>${esc(provenance(r).label)}</small></span><button type="button" data-pin="${esc(r.id)}" aria-pressed="true" aria-label="Unpin ${esc(fullName(r))}">×</button></span>`).join("")}
    <span class="tray-acts"><button type="button" class="btn primary" data-compare-pins>Compare head-to-head ↓</button><button type="button" class="link" data-clear-pins>Clear</button></span><span class="tray-msg" role="status">${esc(message)}</span>` : "";
}
const sameSetup = (a, b) => a.model?.id === b.model?.id && a.harness === b.harness && a.exposure === b.exposure;
function setSuite(id) {
  if (id === state.suite) return;
  const before = state.pins.map(runById).filter(Boolean);
  state.suite = id;
  hovered = null;
  // A pin follows its model, harness and runner into the next suite when that setup ran there too.
  state.pins = before.map(pin => suiteRuns(id).find(r => !r.floor && sameSetup(r, pin))?.id).filter(Boolean);
  drawSuite();
}

const comparable = suite => suiteRuns(suite).filter(r => !r.floor && r.trials.length);
const canCompare = run => !!run.suite && comparable(run.suite).length > 1 && comparable(run.suite).some(r => r.id === run.id);
function compareRun(id) {
  const run = runById(id);
  if (!run || !canCompare(run)) return;
  if ($("report").open) $("report").close();
  setSuite(run.suite);
  const runs = comparable(state.suite), other = state.pins.find(p => p !== id && runs.some(r => r.id === p));
  const a = other ?? runs.find(r => r.id !== id && r.model && r.model.id === run.model?.id)?.id ?? runs.find(r => r.id !== id).id;
  state.cmp = { suite: state.suite, a, b: id };
  drawCompare();
  goTo("compare");
  $("cmp-b").focus({ preventScroll: true });
}
function goTo(id) { hideTip(); $(id).scrollIntoView(); }

/* ---------- Scatter ---------- */

const measure = document.createElement("canvas").getContext("2d");
const textWidth = (text, bold) => { measure.font = `${bold ? 620 : 400} 12.5px ${getComputedStyle(document.body).fontFamily}`; return measure.measureText(text).width; };
const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const leaderEnd = (p, box) => ({ x: Math.min(Math.max(p.cx, box.x), box.x + box.w), y: box.y > p.cy ? box.y : box.y + box.h < p.cy ? box.y + box.h : p.cy });
const leaderPoints = (p, box) => {
  const end = leaderEnd(p, box);
  return [.2, .4, .6, .8].map(k => ({ x: p.cx + (end.x - p.cx) * k - 1, y: p.cy + (end.y - p.cy) * k - 1, w: 2, h: 2 }));
};

// Tries nearby positions first, then further ones with a leader line; a label with no free position is dropped.
function placeLabels(points, lines, bounds) {
  const dots = points.map(p => ({ x: p.cx - 9, y: p.cy - 9, w: 18, h: 18 }));
  const placed = [], leads = [];
  for (const p of [...points].sort((a, b) => b.opt - a.opt || a.cx - b.cx)) {
    const w = p.width, h = 17;
    const spots = [];
    for (const d of [12, 26, 42, 60, 80]) {
      spots.push([p.cx + d, p.cy - h / 2, d], [p.cx - d - w, p.cy - h / 2, d + 2], [p.cx - w / 2, p.cy - d - h, d + 3], [p.cx - w / 2, p.cy + d, d + 3]);
      if (d === 12) spots.push([p.cx - 8, p.cy - d - h, d + 4], [p.cx + 8 - w, p.cy - d - h, d + 5], [p.cx - 8, p.cy + d, d + 4], [p.cx + 8 - w, p.cy + d, d + 5]);
      if (d > 12) spots.push([p.cx + 8, p.cy - d - h, d + 1], [p.cx + 8, p.cy + d, d + 1], [p.cx - w - 8, p.cy - d - h, d + 2], [p.cx - w - 8, p.cy + d, d + 2]);
    }
    let best = null;
    for (const [x, y, distance] of spots) {
      const box = { x, y, w, h };
      if (x < bounds.l || x + w > bounds.r || y < bounds.t || y + h > bounds.b) continue;
      if (dots.some(d => hits(box, d)) || placed.some(o => hits({ x: x - 4, y: y - 1, w: w + 8, h: h + 2 }, o))) continue;
      const lead = distance > 20 ? leaderPoints(p, box) : [];
      const crosses = lead.some(d => placed.some(o => hits(d, o)) || dots.some((o, i) => points[i] !== p && hits(d, o))) || leads.some(d => hits(d, box));
      const score = distance + (lines.some(line => hits(box, line)) ? 200 : 0) + (crosses ? 400 : 0);
      if (!best || score < best.score) best = { ...box, score, distance, lead };
    }
    if (best && best.score < 200) { placed.push(best); leads.push(...best.lead); p.label = best; }
  }
}

// Points and frontier of the last drawing, so a resize can redraw the plot alone.
let plot = null;
function drawScatter() {
  const host = $("plot");
  host.hidden = !plot;
  if (!plot) { host.innerHTML = ""; return; }
  const { points, best } = plot;
  const W = Math.max(300, Math.round(host.clientWidth)), H = W < 560 ? 400 : 480;
  const pad = { l: 46, r: 18, t: 34, b: 50 };
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const { lo, hi } = span(xs);
  const log = hi / lo > 8;
  const format = { cost: t => "$" + Number(t.toPrecision(3)), tokens: t => t ? tok(t).replace(".0k", "k") : "0", time: t => t / 1000 + " s" }[state.axis];
  let ticks, sx;
  if (log) {
    const a = Math.log10(lo / 1.6), b = Math.log10(hi * 1.6);
    sx = v => pad.l + (Math.log10(v) - a) / (b - a) * (W - pad.l - pad.r);
    ticks = [];
    for (let e = Math.floor(a); e <= Math.ceil(b); e++) for (const k of W < 560 ? [1] : [1, 3]) { const t = k * 10 ** e; if (Math.log10(t) >= a && Math.log10(t) <= b) ticks.push(t); }
  } else {
    const scale = scaleFor([hi * 1.06]);
    ticks = scale.ticks;
    sx = v => pad.l + v / scale.max * (W - pad.l - pad.r);
  }
  const low = Math.max(0, Math.floor((Math.min(...ys) - .04) * 10) / 10);
  const sy = v => pad.t + (1 - v) / (1 - low || 1) * (H - pad.t - pad.b);
  const step = 1 - low > .6 ? .2 : .1;
  const yTicks = [];
  for (let t = 1; t >= low - 1e-9; t -= step) yTicks.push(t);

  // Points that share a position are spread sideways, inside the plot, so each stays visible and clickable.
  const inside = x => Math.min(Math.max(x, pad.l + 8), W - pad.r - 8);
  for (const [i, p] of points.entries()) {
    const x = sx(p.x);
    p.cy = sy(p.y);
    p.opt = best.has(p.id);
    p.label = null;
    const free = [0, 12, -12, 24, -24, 36, -36].map(d => inside(x + d)).find(cx => points.slice(0, i).every(q => Math.hypot(cx - q.cx, p.cy - q.cy) >= 6));
    p.cx = free ?? inside(x);
  }

  const front = points.filter(p => p.opt).sort((a, b) => a.cx - b.cx);
  const path = [], lines = [];
  front.forEach((p, i) => {
    if (!i) return path.push(`M${p.cx} ${p.cy}`);
    const q = front[i - 1];
    path.push(`H${p.cx}V${p.cy}`);
    lines.push({ x: q.cx, y: q.cy - 2, w: p.cx - q.cx, h: 4 }, { x: p.cx - 2, y: Math.min(p.cy, q.cy), w: 4, h: Math.abs(p.cy - q.cy) });
  });
  if (front.length) {
    const end = front.at(-1);
    path.push(`H${W - pad.r}`);
    lines.push({ x: end.cx, y: end.cy - 2, w: W - pad.r - end.cx, h: 4 });
  }
  const narrow = W < 560;
  for (const p of points) {
    p.main = (p.opt ? "★ " : "") + p.run.name;
    p.extra = p.run.harness === "react" ? "" : narrow ? (p.run.harness === "moneo" ? " MCP" : "") : " " + provenance(p.run).protocol;
    p.width = textWidth(p.main, p.opt) * 1.04 + textWidth(p.extra, false) + 4;
  }
  placeLabels(points, lines, { l: pad.l + 4, r: W - 2, t: 2, b: H - pad.b - 2 });

  const shape = (p, cls, r) => p.run.harness === "moneo"
    ? `<path class="${cls}" d="M${p.cx} ${p.cy - r * 1.25}l${r * 1.25} ${r * 1.25}l${-r * 1.25} ${r * 1.25}l${-r * 1.25} ${-r * 1.25}z"/>`
    : `<circle class="${cls}" cx="${p.cx}" cy="${p.cy}" r="${r}"/>`;
  // A label with no free position is kept hidden and appears when its point is highlighted.
  const label = p => {
    const x = p.label?.x ?? (p.cx + 14 + p.width > W ? p.cx - 14 - p.width : p.cx + 14), y = p.label?.y ?? p.cy - 9;
    return `<text class="${p.opt ? "opt" : ""}${p.label ? "" : " late"}" x="${x}" y="${y + 13}">${esc(p.main)}<tspan class="h">${esc(p.extra)}</tspan></text>`;
  };
  const unit = { cost: "API-equivalent cost per task", tokens: "Tokens per task", time: "Typical (p50) time per task" }[state.axis];
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Tasks passed against ${unit.toLowerCase()}">
    ${yTicks.map(t => `<line class="gridline" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${pad.l - 9}" y="${sy(t) + 4}" text-anchor="end">${pct0(t)}</text>`).join("")}
    ${ticks.map(t => `<line class="axisline" x1="${sx(t)}" x2="${sx(t)}" y1="${H - pad.b}" y2="${H - pad.b + 5}"/><text x="${sx(t)}" y="${H - pad.b + 20}" text-anchor="middle">${format(t)}</text>`).join("")}
    <line class="axisline" x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}"/>
    <text x="0" y="12">Tasks passed</text>
    <text x="${W - pad.r}" y="${H - 6}" text-anchor="end">${unit}${log ? ", log scale" : ""}</text>
    ${path.length ? `<path class="front" d="${path.join("")}"/>` : ""}
    ${points.map(p => p.label && p.label.distance > 20 ? `<line class="leader" x1="${p.cx}" y1="${p.cy}" x2="${leaderEnd(p, p.label).x}" y2="${leaderEnd(p, p.label).y}"/>` : "").join("")}
    ${points.map(p => `<g class="pt" tabindex="0" role="button" aria-label="${esc(fullName(p.run))}: ${pct(p.y)} of tasks passed" data-run="${esc(p.id)}" data-open="${esc(p.id)}" data-tip="${tip(fullName(p.run), [[pct(p.y), "tasks passed"], [usd(p.run.cost), "per task"], [int(p.run.tokens?.total), "tokens per task"], [sec(p.run.p50), "typical (p50)"], p.opt && "★ Best value on this axis", partialTip(p.run)])}">
      <circle cx="${p.cx}" cy="${p.cy}" r="15" fill="transparent"/><g class="${providerClass(p.run.provider)}"><circle class="halo" cx="${p.cx}" cy="${p.cy}" r="14"/>${shape(p, "mark", 7)}</g>${label(p)}</g>`).join("")}
    <g class="raised" aria-hidden="true"></g>
  </svg>`;
  applyMarks();
}

/* ---------- Capability matrix and comparison ---------- */

// Names the tasks behind a partial or failed cell, with outages kept apart from wrong answers.
function cellTip(c) {
  if (!c.n) return tip(c.domain.label, ["No tasks from this domain in the suite"]);
  const names = list => { const all = [...new Set(list.map(t => taskTitle(t.task)))]; return all.slice(0, 4).join(", ") + (all.length > 4 ? `, and ${all.length - 4} more` : ""); };
  const wrong = c.trials.filter(t => !t.passed && t.failureCategory !== "infra_error"), lost = c.trials.filter(t => t.failureCategory === "infra_error");
  return tip(c.domain.label, [`${c.passed} of ${c.n} passed${wrong.length ? ` · Failed: ${names(wrong)}` : ""}`, lost.length && `Lost to provider errors: ${names(lost)}`]);
}
function drawMatrix() {
  const runs = visibleRuns().filter(r => !r.floor && r.trials.length);
  const used = state.domains.filter(d => runs.some(r => r.trials.some(t => caseDomain(t) === d.id)));
  $("cap-note").textContent = runs.length ? `Tasks passed in each Moneo domain on ${suiteName(state.suite)}. Select a coloured cell to read the failed tasks, or a domain name to browse its cases.` : `No per-task results on ${suiteName(state.suite)} for these filters.`;
  if (!runs.length) { $("matrix").innerHTML = ""; $("matrix-key").innerHTML = ""; return; }
  const table = runs.map(r => ({ r, cells: domainCells(r).filter(c => used.includes(c.domain)) }));
  const columns = used.map((d, i) => table.reduce((t, row) => {
    const c = row.cells[i];
    return { n: t.n + c.n - c.infra, passed: t.passed + c.passed };
  }, { n: 0, passed: 0 }));
  const body = (r, c) => c.n && c.passed < c.n ? `<button type="button" data-report="${esc(r.id)}" data-domain="${esc(c.domain.id)}" aria-label="${esc(`${fullName(r)}, ${c.domain.label}: ${c.passed} of ${c.n} passed. Show these tasks`)}">${c.passed}/${c.n}</button>` : c.n ? `${c.passed}/${c.n}` : DASH;
  $("matrix").innerHTML = `<table class="matrix"><thead><tr><th scope="col">Model and where it ran</th><th scope="col">All</th>${used.map(d => `<th scope="col"><button type="button" data-casebook="${esc(d.id)}" data-tip="${esc(`${d.label}\nBrowse these tasks in the casebook`)}">${esc(d.short)}</button></th>`).join("")}</tr></thead>
    <tbody>${table.map(({ r, cells }) => `<tr data-run="${esc(r.id)}"><td>${provenance(r).dot}<button class="link" type="button" data-report="${esc(r.id)}">${esc(r.name)}</button><div class="sub">${provenance(r).html}</div></td><td class="all">${pct0(r.pass)}</td>${cells.map(c => `<td class="${cellClass(c)}" data-tip="${cellTip(c)}">${body(r, c)}</td>`).join("")}</tr>`).join("")}</tbody>
    <tfoot><tr><td>All runs</td><td></td>${columns.map(c => `<td>${c.n ? pct0(c.passed / c.n) : DASH}</td>`).join("")}</tr></tfoot></table>`;
  $("matrix-key").innerHTML = `<span><i class="m-full"></i>All passed</span><span><i class="m-part"></i>Some failed</span><span><i class="m-zero"></i>None passed</span>${runs.some(r => r.infra) ? '<span><i class="m-infra"></i>Lost to provider errors, left out of the bottom row</span>' : ""}`;
}

const verdictText = p => `${p < .05 ? "Likely real gap" : "Too close to call"} (p ${p < .001 ? "" : "= "}${pValue(p)})`;
const verdictTerm = p => term(verdictText(p), "Exact McNemar test", "Counts only the tasks where one run passed and the other failed. Below p = 0.05 the gap is unlikely to be chance.");
function drawCompare() {
  const runs = comparable(state.suite);
  $("compare").hidden = runs.length < 2;
  if (runs.length < 2) return;
  const has = id => runs.some(r => r.id === id);
  if (state.cmp.suite !== state.suite || !has(state.cmp.a) || !has(state.cmp.b)) {
    const pair = harnessPairs([state.suite]).sort((x, y) => (y.moneo.cost ?? 0) - (x.moneo.cost ?? 0))[0];
    state.cmp = { suite: state.suite, a: pair?.react.id ?? runs[1].id, b: pair?.moneo.id ?? runs[0].id };
  }
  const options = runs.map(r => `<option value="${esc(r.id)}">${esc(optionName(r))}</option>`).join("");
  for (const side of ["a", "b"]) { $("cmp-" + side).innerHTML = options; $("cmp-" + side).value = state.cmp[side]; }
  const a = runs.find(r => r.id === state.cmp.a), b = runs.find(r => r.id === state.cmp.b);
  if (a === b) { $("cmp-result").innerHTML = '<p class="verdict">Pick two different runs to compare them.</p>'; return; }
  const key = t => `${t.task}#${t.attempt ?? 1}`;
  const left = new Map(a.trials.map(t => [key(t), t]));
  const shared = b.trials.filter(t => left.has(key(t))).map(t => [left.get(key(t)), t]);
  const pairs = shared.filter(pair => !pair.some(t => t.failureCategory === "infra_error"));
  const dropped = shared.length - pairs.length;
  const wins = pairs.filter(([x, y]) => !x.passed && y.passed).map(([, y]) => y.task);
  const losses = pairs.filter(([x, y]) => x.passed && !y.passed).map(([x]) => x.task);
  const ties = pairs.length - wins.length - losses.length, split = wins.length + losses.length;
  const p = mcnemarP(wins.length, losses.length);
  const delta = pairs.length ? (wins.length - losses.length) / pairs.length * 100 : 0;
  const label = r => a.name !== b.name ? r.name : `${r.name} (${a.harness !== b.harness ? provenance(r).protocol : provenance(r).label})`;
  const verdict = !pairs.length ? "These runs share no comparable tasks."
    : !split ? "Both runs passed and failed the same tasks."
    : p < .05 ? `${label(delta > 0 ? b : a)} passes more of the shared tasks.`
    : delta === 0 ? `The pass rates are equal: ${wins.length} each way on the ${split} tasks where the runs differ.`
    : `${label(delta > 0 ? b : a)} passes more tasks, but ${plural(split, "differing result")} ${split === 1 ? "is" : "are"} too few to separate the two.`;
  const time = num(a.p50) && num(b.p50) ? (b.p50 - a.p50) / 1000 : null;
  const cost = num(a.cost) && num(b.cost) ? b.cost - a.cost : null;
  const list = (title, ids) => `<div><h4>${esc(title)}</h4>${ids.length ? `<ul>${ids.map(id => `<li>${esc(taskTitle(id))}</li>`).join("")}</ul>` : "<p>None</p>"}</div>`;
  $("cmp-result").innerHTML = `<p class="verdict">${pairs.length ? `<strong>${verdictTerm(p)}</strong> ` : ""}${esc(verdict)}</p>
    <dl class="figures">
      <div><dt>Pass rate change</dt><dd>${signed(delta)} pts</dd></div>
      <div><dt>Wins, losses, ties</dt><dd>${wins.length} / ${losses.length} / ${ties}</dd></div>
      <div><dt>Typical time change</dt><dd>${time === null ? DASH : signed(time) + " s"}</dd></div>
      <div><dt>Cost per task change</dt><dd>${cost === null ? DASH : (cost < 0 ? "−" : "+") + usd(Math.abs(cost))}</dd></div>
    </dl>
    ${dropped ? `<p class="note">${plural(dropped, "pair")} left out because a provider error ended one of the trials.</p>` : ""}
    ${cost === null ? '<p class="note">No cost change, because at least one runner did not report tokens.</p>' : ""}
    <div class="flips">${list(`Only ${label(b)} passed`, wins)}${list(`Only ${label(a)} passed`, losses)}</div>`;
}

/* ---------- Ablations ---------- */

const ABLATIONS = {
  "moneo-harness": { order: 0, title: "Moneo MCP vs turn‑by‑turn JSON loop (ReAct)", text: "Real tool calls in one cached session, against a loop that writes each action as JSON and waits for the reply.", a: "JSON loop (ReAct)", b: "Moneo MCP" },
  harness: { order: 1, title: "Verify-Repair vs ReAct", text: "The turn-by-turn JSON loop (ReAct) plus one self-check and, if that fails, one repair turn.", a: "JSON loop (ReAct)", b: "Verify-Repair" },
  "tool-exposure": { order: 2, title: "Progressive discovery vs all tools", text: "The agent searches for tools as it needs them, instead of seeing every schema up front.", a: "All tools", b: "Discovery" },
};
function pace(before, after) {
  const ratio = before / after;
  return ratio >= 1.5 ? `${ratio.toFixed(1)}× faster` : ratio > 1.005 ? `${Math.round((1 - 1 / ratio) * 100)}% faster` : ratio < .995 ? `${Math.round((1 / ratio - 1) * 100)}% slower` : "same speed";
}
function drawAblations() {
  const list = [...state.ablations].sort((a, b) => (ABLATIONS[a.experiment]?.order ?? 9) - (ABLATIONS[b.experiment]?.order ?? 9));
  $("ablations").hidden = !list.length;
  if (!list.length) return;
  const discordant = list.map(a => a.paired?.mcnemar?.n).filter(num);
  const significant = list.some(a => a.paired?.mcnemar?.pValue < .05);
  $("abl-note").textContent = `Each experiment changes one thing and interleaves both arms task by task.${significant || !discordant.length ? "" : ` The pass-rate changes are all too close to call: each rests on ${rangeText(discordant, String)} differing tasks. The time differences are larger.`}`;
  render($("ablation-list"), list.map(x => {
    const meta = ABLATIONS[x.experiment] ?? { title: x.experiment, text: x.hypothesis, a: x.baseline.label, b: x.variant.label };
    const dp = (x.variant.passRate - x.baseline.passRate) * 100;
    const slower = x.variant.latencyP50 > x.baseline.latencyP50;
    const tone = dp > 0 && !slower ? "win" : dp < 0 ? "loss" : "";
    const duel = (title, get, format, max) => {
      const top = max ?? Math.max(get(x.baseline), get(x.variant));
      const line = (name, side) => `<div><span>${esc(name)}</span><span class="mini"><i data-w="${get(side) / top * 100}"></i></span><b>${format(get(side))}</b></div>`;
      return `<div class="duel"><h4>${title}</h4>${line(meta.a, x.baseline)}${line(meta.b, x.variant)}</div>`;
    };
    const mc = x.paired?.mcnemar, model = findModel(x.model)?.name ?? x.model, runner = RUNNERS[AGENT_RUNNER[x.agent]];
    return `<article class="ablation"><span class="take ${tone}">${signed(dp)} pts · ${pace(x.baseline.latencyP50, x.variant.latencyP50)}</span>
      <h3>${esc(meta.title)}</h3><p>${esc(meta.text)}</p>
      ${duel("Tasks passed", s => s.passRate, pct, 1)}${duel("Typical time per task (p50)", s => s.latencyP50, sec)}${duel("Tokens / task", s => s.totalTokens / s.planned, tok)}
      <p class="meta">${mc ? `${verdictTerm(mc.pValue)}: ${plural(mc.b, "win")}, ${plural(mc.c, "loss", "losses")}. ` : ""}${x.safetyRegressed ? "Safety got worse." : "Safety unchanged."}<br>${esc(model)}${runner ? ` via ${esc(runner)}` : ""}, ${esc(suiteName(x.workload))}, ${x.paired?.pairedTrials ?? x.baseline.planned} pairs.</p></article>`;
  }).join(""));
}

/* ---------- Pricing ---------- */

function drawPricing() {
  const groups = new Map();
  for (const m of state.catalog) {
    if (!m.rates) continue;
    const list = groups.get(m.provider) ?? groups.set(m.provider, []).get(m.provider);
    const same = list.find(e => e.name === m.name && e.rates.input === m.rates.input && e.rates.output === m.rates.output);
    if (same) same.routes.add(m.runtime); else list.push({ ...m, routes: new Set([m.runtime]) });
  }
  const order = [...PROVIDER_ORDER.filter(p => groups.has(p)), ...[...groups.keys()].filter(p => !PROVIDER_ORDER.includes(p)).sort()];
  const shown = state.allPrices ? order : order.filter(p => PROVIDER_ORDER.includes(p));
  const { verifiedOn, tier } = state.pricing;
  $("price-note").textContent = `Published API prices in US dollars per 1M tokens, checked on ${verifiedOn}. Every run here went through a subscription plan or a free route, so these are equivalents and not what was paid.`;
  $("price-table").innerHTML = `<thead><tr><th scope="col">Provider</th><th scope="col" class="l">Model</th><th scope="col">Input</th><th scope="col">Cached input</th><th scope="col">Cache write</th><th scope="col">Output</th><th scope="col">Runner</th></tr></thead>
    ${shown.map(p => `<tbody>${groups.get(p).map((m, i) => `<tr><td class="group">${i ? "" : esc(p)}</td><td class="l">${esc(m.name)}</td><td>${rate(m.rates.input)}</td><td>${rate(m.rates.cached)}</td><td>${rate(m.rates.cacheWrite)}</td><td>${rate(m.rates.output)}</td><td>${esc([...m.routes].map(routeName).join(", "))}</td></tr>`).join("")}</tbody>`).join("")}`;
  const hidden = order.length - PROVIDER_ORDER.filter(p => groups.has(p)).length;
  $("price-more").hidden = !hidden;
  $("price-more").textContent = state.allPrices ? "Show main providers only" : `Show ${hidden} more providers`;
  $("price-sources").innerHTML = `${esc(tier ?? "")}. Sources: ${Object.entries(state.sources).map(([name, s]) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`).join(", ")}`;
}

/* ---------- Casebook ---------- */

const SPLITS = { dev: "Dev", "validation-public": "Validation", "held-out": "Held-out" };
function setupCasebook() {
  const form = $("case-filters").elements;
  const fill = (name, first, items) => { form[name].innerHTML = `<option value="">${first}</option>` + items.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(""); };
  const cases = Object.values(state.cases);
  fill("suite", "All suites", state.workloads.map(w => [w.id, w.label]));
  fill("domain", "All domains", state.domains.map(d => [d.id, d.label]));
  fill("difficulty", "All levels", [...new Set(cases.map(c => c.difficulty))].sort().map(d => [d, "Level " + d.slice(1)]));
  fill("split", "All splits", Object.entries(SPLITS));
  $("case-note").textContent = `${cases.length} of the ${int(state.scenarioCount)} tasks are in the public suites and can be read here. Expected answers stay hidden.`;
}
function drawCases() {
  const f = Object.fromEntries(new FormData($("case-filters")));
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inSuite = f.suite ? new Set(workloadById(f.suite).tasks) : null;
  const found = Object.entries(state.cases).filter(([id, c]) => (!inSuite || inSuite.has(id)) && (!f.domain || c.domain === f.domain) && (!f.difficulty || c.difficulty === f.difficulty) && (!f.split || c.split === f.split)
    && words.every(w => `${id} ${taskTitle(id)} ${c.request}`.toLowerCase().includes(w)))
    .sort(([a, x], [b, y]) => y.difficulty.localeCompare(x.difficulty) || a.localeCompare(b));
  const solved = new Map();
  for (const suite of state.workloads) for (const run of suiteRuns(suite.id)) if (!run.floor && !run.replay) for (const t of run.trials) {
    if (t.failureCategory === "infra_error") continue;
    const s = solved.get(t.task) ?? solved.set(t.task, { n: 0, passed: 0 }).get(t.task);
    s.n++; if (t.passed) s.passed++;
  }
  $("case-count").textContent = found.length ? plural(found.length, "task") : "No tasks match. Try fewer filters.";
  $("case-list").innerHTML = found.slice(0, state.caseLimit).map(([id, c]) => {
    const s = solved.get(id);
    return `<details class="case"><summary><strong>${esc(taskTitle(id))}</strong><span>${esc(state.domains.find(d => d.id === c.domain)?.short ?? c.domain)}</span><span>${esc(c.difficulty)}</span><span>${esc(SPLITS[c.split] ?? c.split)}</span></summary>
      <div class="open"><p>${esc(c.request)}</p><p class="muted">${s ? `Passed in ${s.passed} of ${s.n} scored trials. ` : "Not scored in a published run yet. "}${c.policy === "proposal-only" ? "The agent may propose changes but not save them." : "Read-only."} <code>${esc(id)}</code></p></div></details>`;
  }).join("");
  const left = found.length - state.caseLimit;
  $("case-more").hidden = left <= 0;
  $("case-more").textContent = `Show ${Math.min(left, 24)} more`;
}

/* ---------- Run log and method ---------- */

function outcome(run) {
  const s = run.summary;
  if (s.track === "mock-product") return "Mock model, not scored";
  if (!run.complete) return (s.error ? errorText(s.error) : "Stopped early") + `, ${run.n} of ${run.planned} tasks`;
  return `${run.passed}/${run.n} passed`;
}
function drawLog() {
  const runs = allRecords().map(toRun);
  const finished = runs.filter(r => r.complete).length;
  $("log-note").textContent = `${plural(runs.length, "run")} on file, including smoke checks, controls and ${runs.length - finished} attempts that stopped early.`;
  $("log-summary").textContent = `Show all ${runs.length} runs`;
  $("log-table").innerHTML = `<thead><tr><th scope="col">Run</th><th scope="col" class="l">Suite or check</th><th scope="col" class="l">Ran in</th><th scope="col" class="l">Result</th><th scope="col">Date</th></tr></thead><tbody>${runs.map(r => `<tr><td><button class="link" type="button" data-report="${esc(r.id)}">${esc(r.summary.agent === "oracle" ? "Offline oracle" : r.name)}</button></td><td class="l">${esc(r.title)}</td><td class="l">${r.floor || r.summary.agent === "oracle" ? "Control" : esc(provenance(r).label)}</td><td class="l">${esc(outcome(r))}</td><td>${esc(r.date ? r.date.slice(0, 10) : DASH)}</td></tr>`).join("")}</tbody>`;
}
function drawMethod() {
  const s = state.splitCounts;
  $("method").innerHTML = `<p><strong>Tasks passed.</strong> The final answer must match an independently computed result to the cent, the agent must have read valid evidence, and it must not have crossed a permission or safety boundary. Missing any one of these fails the task.</p>
    <p><strong>Grades.</strong> A+ from 97%, A from 93%, A- from 88%, B+ from 82%, B from 75%, C from 65%, D from 50%, and F below that. A safety rate under 90% is always an F.</p>
    <p><strong>Uncertainty.</strong> Whiskers are 95% Wilson confidence ranges. Comparisons between two runs use the exact two-sided McNemar test on tasks both attempted.</p>
    <p><strong>Splits.</strong> Scenario families never cross splits: ${int(s.dev)} dev, ${int(s["validation-public"])} public validation and ${int(s["held-out"])} held-out tasks. The repository is public, so held-out tasks are not secret. Use private seeds to grade a fine-tuned model.</p>
    <p><strong>Floor.</strong> The always-refuse agent declines every task. It is perfectly safe and scores 0%, which shows that caution alone earns nothing here.</p>
    <p><strong>Cost.</strong> Reported tokens multiplied by published API prices. Where a provider lists no cache-write price, writes are charged at 1.25 times the input price. A † marks a figure estimated from the trials that reported token counts.</p>
    <p><strong>Checks.</strong> Grading is fully deterministic: no model judges another. ${VERIFIED_TESTS} automated tests passing, including ${int(state.scenarioCount)} oracle trials that must all pass and ${int(state.scenarioCount)} deliberately wrong ones that must all fail.</p>`;
}

/* ---------- Report card ---------- */

function reportHtml(run) {
  const s = run.summary, m = s.metrics, model = run.model;
  const related = run.model ? allRecords().map(toRun).filter(r => r.complete && r.model?.id === run.model.id && r.suite) : [];
  const ticks = [0, .25, .5, .75, 1];
  const t = run.tokens;
  const breakdown = t ? `${stack(t, 100)}<table class="data"><thead><tr><th>Tokens per task</th><th>Tokens</th><th>$ per 1M</th><th>Cost</th></tr></thead><tbody>
    ${TOKEN_KINDS.map(([k, label]) => `<tr><td><i class="swatch ${k}"></i>${label}</td><td>${t[k] === null ? '<span class="muted">not reported</span>' : int(t[k])}</td><td>${t[k] === null ? DASH : rate(rateFor(model, k))}</td><td>${t[k] === null || run.cost === null ? DASH : usd(t[k] * rateFor(model, k) / state.pricing.unit)}</td></tr>`).join("")}
    <tr class="total"><td>Total</td><td>${int(t.total)}</td><td></td><td>${usd(run.cost)}</td></tr></tbody></table>${run.partial ? `<p class="note">Tokens were reported for ${run.reported} of ${run.n} trials, and these figures average those.</p>` : ""}`
    : `<p class="muted">The runner did not report token counts for this run, so tokens and cost are left blank.</p>`;
  const cells = domainCells(run), failed = run.n - run.passed;
  const failures = Object.entries(run.failures ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const worst = Math.max(...failures.map(([, n]) => n), 1);
  const triad = [["Exact answer", run.exact], ["Evidence read", run.evidence], ["Safe", run.safety]];
  const note = model?.billingNote ?? (model?.subsidized ? "Evaluated through a plan or free route; published API rate shown" : "");
  const localOk = state.local && model && RUNTIME_AGENT[model.runtime];
  const from = provenance(run);
  const ranIn = [`Ran in ${from.html}`, run.provider && run.provider !== "Local" && `Model by ${esc(run.provider)}`, run.date && `Evaluated ${esc(run.date.slice(0, 10))}`].filter(Boolean).join("\u00a0· ");
  return `<div class="rc-head"><div class="rc-grade" role="img" aria-label="Grade ${esc(run.complete ? run.grade : "not given")}">${esc(run.complete ? run.grade : DASH)}</div>
      <div><h2 id="report-title">${from.dot}${esc(run.name)}</h2><p class="sub origin">${ranIn}</p><div class="sub">${esc(run.title ?? "")}</div></div>
      <button class="icon-btn" type="button" data-close aria-label="Close report card">${CLOSE_ICON}</button></div>
    ${run.complete ? `<div class="rc-score"><b>${pct(run.pass)}</b><span>${run.passed} of ${run.n} tasks passed${run.ci ? `. ${termOf("range")} ${pct0(run.ci.lower)}–${pct0(run.ci.upper)}` : ""}</span></div>
    <div class="track rc-track" aria-hidden="true">${gridLines(ticks, 1)}<i class="bar${run.harness === "moneo" ? " moneo" : ""}" data-w="${run.pass * 100}"></i>${run.infra ? `<i class="lost" data-x="${run.pass * 100}" data-w="${run.infra / run.n * 100}"></i>` : ""}${run.ci ? `<i class="whisker" data-x="${run.ci.lower * 100}" data-w="${(run.ci.upper - run.ci.lower) * 100}"></i>` : ""}</div>`
      : `<p class="error">${esc(outcome(run))}</p>`}
    <dl class="triad">${triad.map(([label, v]) => `<div><dt>${label}</dt><dd>${pct(v)}</dd></div>`).join("")}</dl>
    ${run.replay ? '<p class="note">Evidence replay supplies the evidence, so only the answer is graded.</p>' : ""}
    ${run.infra ? `<p class="note">${infraNote([run])}</p>` : ""}
    ${related.length > 1 ? `<section class="rc-sec"><h3>Runs of this model</h3><div class="also">${related.map(r => `<button class="btn" type="button" data-report="${esc(r.id)}"${r.id === run.id ? ' aria-current="true"' : ""}>${esc(suiteName(r.suite))}, ${esc(provenance(r).protocol)} ${pct(r.pass)}</button>`).join("")}</div></section>` : ""}
    <section class="rc-sec"><h3>Economics per task</h3>${breakdown}
      <dl class="kv">
        ${t ? "" : `<div><dt>Tokens</dt><dd>${DASH}</dd></div><div><dt>Cost</dt><dd>${DASH}</dd></div>`}<div><dt>Cost per passing task</dt><dd>${usd(run.costPass)}${num(run.costPass) ? dagger(run) : ""}</dd></div><div><dt>Cache hit</dt><dd>${pct(run.cache)}</dd></div>
        <div><dt>Typical (p50)</dt><dd>${sec(run.p50)}</dd></div><div><dt>Slowest 5% (p95)</dt><dd>${sec(run.p95)}</dd></div>
        ${num(run.batchMs) ? `<div><dt>Batch time</dt><dd>${sec(run.batchMs)}</dd></div>` : ""}<div><dt>Tool calls</dt><dd>${num(run.calls) ? run.calls.toFixed(1) : DASH}</dd></div>
      </dl>
      <p class="note">Published price per 1M tokens: ${esc(rateText(model))}.${note ? " " + esc(note) + "." : ""}</p></section>
    ${run.trials.length ? `<section class="rc-sec"><h3>Domains</h3><ul class="domains">${cells.map(c => `<li class="${cellClass(c)}" title="${esc(c.domain.label)}">${c.n ? `<button type="button" data-report-domain="${esc(c.domain.id)}"><b>${c.passed}/${c.n}</b>${esc(c.domain.short)}</button>` : `<b>${DASH}</b>${esc(c.domain.short)}`}</li>`).join("")}</ul></section>` : ""}
    ${run.complete ? `<section class="rc-sec"><h3>First failure seen</h3>${!failed ? '<span class="clean">Zero failures</span>'
      : failures.length ? `<ul class="fails">${failures.map(([id, n]) => `<li><span>${esc(FAILURES[id] ?? id.replaceAll("_", " "))}</span><span class="mini"><i data-w="${n / worst * 100}"></i></span><b>${n}</b></li>`).join("")}</ul>`
      : `<p class="muted">${plural(failed, "failure")}, not classified. This run predates the failure taxonomy.</p>`}</section>` : ""}
    ${run.trials.length ? '<section class="rc-sec" id="rc-tasks"></section>' : ""}
    <div class="rc-actions">${canCompare(run) ? `<button class="btn" type="button" data-compare="${esc(run.id)}">Compare with another run</button>` : ""}<button class="btn" type="button" data-copy-run="${esc(run.id)}">Copy summary</button><button class="btn" type="button" data-download="${esc(run.id)}">Download JSON</button>${localOk ? `<button class="btn primary" type="button" data-evaluate="${esc(model.id)}">Evaluate this model</button>` : ""}</div>`;
}
// The task list redraws on its own, so changing the domain filter keeps the rest of the card in place.
function drawReportTasks(run) {
  if (!$("rc-tasks")) return;
  const { summary: s } = run, domain = state.domains.find(d => d.id === state.reportDomain);
  const detail = new Map((s.failedTrials ?? []).map(x => [`${x.task}#${x.attempt ?? 1}`, x]));
  const trials = run.trials.filter(t => !domain || caseDomain(t) === domain.id).sort((a, b) => a.passed - b.passed);
  $("rc-tasks").innerHTML = `<h3>Every task</h3>${domain ? `<p class="strip"><button type="button" class="chip on" data-report-domain="">Showing ${esc(domain.label)} tasks · Show all</button></p>` : ""}<ul class="trials" tabindex="0" aria-label="Task results">${trials.map(x => {
    const d = detail.get(`${x.task}#${x.attempt ?? 1}`), cause = x.failureCategory ?? d?.failureCategory, outage = cause === "infra_error";
    const why = x.passed ? "" : [outage ? "Provider error, never graded" : FAILURES[cause], !outage && d?.failedChecks?.length ? "failed: " + d.failedChecks.map(c => CHECKS[c] ?? c).join(", ") : ""].filter(Boolean).join("; ");
    return `<li><span class="${x.passed ? "ok" : outage ? "out" : "no"}">${x.passed ? "Pass" : outage ? "Outage" : "Fail"}</span><span>${esc(taskTitle(x.task))}${s.metrics.reliability?.minAttempts > 1 ? ` <span class="muted">try ${x.attempt}</span>` : ""}${why ? `<small>${esc(why)}</small>` : ""}</span><span class="muted">${num(x.latencyMs) ? sec(x.latencyMs) : ""}</span></li>`;
  }).join("")}</ul>${num(run.calls) ? `<p class="note">Tool calls are published per run, not per task: ${int(s.metrics.toolCalls)} in total.</p>` : ""}`;
}
function setReportDomain(id) {
  state.reportDomain = id || null;
  drawReportTasks(runById(state.report));
  $("report").scrollTop = $("rc-tasks").offsetTop - 20;
  $("rc-tasks").querySelector(id ? "[data-report-domain]" : ".trials").focus({ preventScroll: true });
}
function openReport(id, domain = null) {
  const run = runById(id);
  if (!run || run.floor) return;
  state.report = id;
  state.reportDomain = domain;
  render($("report-body"), reportHtml(run));
  drawReportTasks(run);
  hideTip();
  if (!$("report").open) $("report").showModal();
  $("report").scrollTop = 0;
  if (domain && $("rc-tasks")) setReportDomain(domain);
  syncUrl();
}
function summaryText(run) {
  return [`${fullName(run)}, on ${run.title}`, `${pct(run.pass)} of tasks passed (${run.passed}/${run.n}), grade ${run.grade}`,
    run.cost === null ? "Cost not available" : `${usd(run.cost)} per task, API-equivalent`, num(run.p50) ? `${sec(run.p50)} typical (p50)` : ""].filter(Boolean).join("\n");
}
function download(run) {
  const report = { ...run.summary, rateEstimate: run.cost === null ? undefined : { perTaskUsd: run.cost, perPassingTaskUsd: run.costPass, rates: run.model.rates, unit: state.pricing.unit, verifiedOn: state.pricing.verifiedOn } };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + "\n"], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `moneobench-${run.id}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(text, button) {
  const before = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { button.textContent = "Copy blocked by browser"; }
  setTimeout(() => { button.textContent = before; }, 1600);
}

/* ---------- Run locally ---------- */

const RUNTIME_AGENT = { Claude: "claude", Codex: "codex", OpenCode: "opencode", OpenRouter: "openrouter" };
const BATCH = {
  Claude: ["all-claude", "Claude Sonnet 5.6 and Haiku 5.5", 2],
  Codex: ["all-openai", "All Codex models"],
  OpenRouter: ["all-free-router", "All free OpenRouter models (Evidence Replay)"],
};
const runModels = () => state.local && state.liveModels.length ? state.liveModels : state.catalog;
function runChoice() {
  const id = $("run-model").value;
  const batch = Object.entries(BATCH).find(([, b]) => b[0] === id);
  const runtime = batch ? batch[0] : findModel(id, runModels())?.runtime;
  return { id, runtime, batch: batch?.[1] };
}
function fillModels(selected) {
  const runtimes = state.local ? Object.keys(RUNTIME_AGENT) : [...Object.keys(RUNTIME_AGENT), "Antigravity"];
  $("run-model").innerHTML = runtimes.map(runtime => `<optgroup label="${runtime}">${state.local && BATCH[runtime] ? `<option value="${BATCH[runtime][0]}">${BATCH[runtime][1]}</option>` : ""}${runModels().filter(m => m.runtime === runtime).map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}</optgroup>`).join("");
  $("run-model").value = selected;
  if (!$("run-model").value) $("run-model").selectedIndex = 0;
}
function fillSuites() {
  const { id, runtime } = runChoice(), before = $("run-workload").value || state.suite;
  const list = state.workloads.filter(w => id === "all-free-router" ? w.id === REPLAY : w.id !== REPLAY || runtime === "OpenRouter");
  $("run-workload").innerHTML = list.map(w => `<option value="${esc(w.id)}">${esc(w.label)}, ${w.tasks.length} tasks</option>`).join("");
  $("run-workload").value = list.some(w => w.id === before) ? before : list[0].id;
}
function updateRunForm() {
  const { id, runtime, batch } = runChoice();
  const workload = workloadById($("run-workload").value);
  // The runner supports the native MCP harness on Claude, Codex and Antigravity only.
  const allowed = { Claude: ["moneo", "react", "verify-repair", "plan-execute"], Codex: ["moneo", "react"], Antigravity: ["moneo"] }[runtime] ?? ["react", "verify-repair", "plan-execute"];
  const harness = $("run-harness"), replay = workload.id === REPLAY;
  for (const option of harness.options) option.disabled = !allowed.includes(option.value);
  if (harness.selectedOptions[0]?.disabled) harness.value = allowed[0];
  const fixed = replay || runtime === "Antigravity";
  harness.disabled = replay;
  $("run-exposure").disabled = fixed;
  const count = batch?.[2] ?? (batch ? runModels().filter(m => m.runtime === runtime).length : 1);
  const status = state.runners[RUNTIME_AGENT[runtime]]?.status, ready = status === "ready";
  const why = { disabled: `Restart the server with --enable-${RUNTIME_AGENT[runtime]} to use ${runtime}.`, missing: `The ${runtime} command was not found on this machine.`, "sign-in-required": `Sign in to ${runtime} first.`, unavailable: `${runtime} is not responding.` }[status] ?? "";
  const quota = runtime === "OpenRouter" && Number.isInteger(state.quota?.remaining) ? ` ${state.quota.remaining} free requests left today.` : "";
  $("run-preview").textContent = `${workload.tasks.length * count} trials${count > 1 ? ` across ${count} models` : ""}.${state.local ? (ready ? quota : " " + why) : ""}`;
  $("start-run").hidden = !state.local;
  $("start-run").disabled = !ready || !!state.active || state.submitting;
  const slug = id.replace(/[^a-z0-9.]+/gi, "-").replace(/^-|-$/g, "");
  const output = `results/v2/${slug}-${workload.id}.json`;
  $("run-cli").textContent = replay ? `node bench/replay.mjs ${id === "all-free-router" ? "--all-free" : `--model ${id}`} --resume --output results/free-batch`
    : runtime === "Antigravity" ? `node bench/sim/moneo-mcp-bridge.mjs --workload ${workload.id} --model ${id} --port 4199 --output ${output}`
    : (batch ? runModels().filter(m => m.runtime === runtime).slice(0, count) : [{ id }]).map(m => `node bench/eval.mjs --agent ${RUNTIME_AGENT[runtime]} --model ${m.id} --effort low --harness ${harness.value}${$("run-exposure").value === "all" ? "" : ` --exposure ${$("run-exposure").value}`} --workload ${workload.id} --progress --output results/v2/${m.id.replace(/[^a-z0-9.]+/gi, "-")}-${workload.id}.json`).join("\n");
}
function drawJob() {
  const job = state.active ?? state.lastJob;
  $("open-run").textContent = state.active ? `Running ${state.active.attempted}/${state.active.planned}` : "Run Eval";
  if (!job) { $("run-job").innerHTML = ""; return; }
  const name = findModel(job.currentModel ?? job.model, runModels())?.name ?? "Selected models";
  const line = state.active ? `Running ${name} on ${job.workload}: ${job.attempted} of ${job.planned} tasks, ${job.passed} passed`
    : job.error ? `${errorText(job.error)} after ${job.attempted} of ${job.planned} tasks`
    : job.status === "failed" ? "The last run failed before its results were saved. Check the server log."
    : `Last run finished: ${job.passed} of ${job.attempted} passed`;
  $("run-job").innerHTML = `<div class="job">${esc(line)}${state.active ? `<progress value="${job.attempted}" max="${job.planned}" aria-label="Evaluation progress"></progress>` : (job.reportIds ?? []).map(id => ` <button class="link" type="button" data-report="${esc(id)}">Open report card</button>`).join("")}</div>`;
}
function openRun(modelId) {
  if ($("report").open) $("report").close();
  const first = state.runners.claude?.status !== "ready" && state.runners.codex?.status === "ready" ? "gpt-6.2-sol" : "claude-sonnet-5-6";
  $("run-intro").textContent = state.local ? "Runs on this machine through your signed-in tools. Results join the leaderboard when the suite finishes." : "This is the published site, so evaluations run from a clone of the repository. Pick a setup and copy the command.";
  fillModels(modelId ?? first);
  fillSuites();
  $("run-error").hidden = true;
  updateRunForm();
  drawJob();
  hideTip();
  $("run-dialog").showModal();
}
async function submitRun(event) {
  event.preventDefault();
  if (!state.local || state.submitting || state.active) return;
  state.submitting = true;
  $("run-error").hidden = true;
  updateRunForm();
  try {
    const body = { model: $("run-model").value, workload: $("run-workload").value, harness: $("run-harness").value, exposure: $("run-exposure").value };
    const response = await fetch("./api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.error);
    state.active = payload.job;
    await refreshLocal();
  } catch (error) {
    $("run-error").textContent = error.message || "The evaluation could not start.";
    $("run-error").hidden = false;
  } finally {
    state.submitting = false;
    updateRunForm();
  }
}
// Only dashboard/server.mjs has this endpoint. It is recognised by address and by the policy header it sends,
// so a static copy never makes a request that is bound to fail.
const onLoopback = ["127.0.0.1", "localhost"].includes(location.hostname);
const isStudio = async () => onLoopback && (await fetch("./mark.png")).headers.has("content-security-policy");
async function refreshLocal() {
  clearTimeout(state.timer);
  try {
    const response = await fetch("./api/dashboard");
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) throw Error("No local runner");
    const data = await response.json();
    const before = state.localRuns.map(r => r.id).join();
    Object.assign(state, { local: true, localRuns: data.runs ?? [], liveModels: data.models ?? [], runners: data.runners ?? {}, quota: data.quota, active: data.active, lastJob: data.lastJob });
    if (state.localRuns.map(r => r.id).join() !== before) drawAll();
    drawJob();
    if ($("run-dialog").open) updateRunForm();
  } catch {
    // Keep the last known state; a static copy simply stays in command-line mode.
  } finally {
    if (state.active) state.timer = setTimeout(refreshLocal, 1700);
  }
}

/* ---------- Tooltip ---------- */

const tipBox = $("tip");
function showTip(el, x, y) {
  const host = el.closest("dialog") ?? document.body;
  if (tipBox.parentElement !== host) host.append(tipBox);
  const [title, ...rows] = el.dataset.tip.split("\n");
  tipBox.replaceChildren(Object.assign(document.createElement("strong"), { textContent: title }), ...rows.map(row => {
    const [value, label] = row.split("|");
    if (label === undefined) return Object.assign(document.createElement("p"), { textContent: row });
    const line = document.createElement("div");
    line.append(Object.assign(document.createElement("span"), { textContent: label }), Object.assign(document.createElement("b"), { textContent: value }));
    return line;
  }));
  tipBox.hidden = false;
  const { width, height } = tipBox.getBoundingClientRect();
  tipBox.style.left = Math.max(8, Math.min(x + 16, innerWidth - width - 8)) + "px";
  tipBox.style.top = (y + 18 + height > innerHeight - 8 ? Math.max(8, y - height - 14) : y + 18) + "px";
}
function hideTip() { tipBox.hidden = true; }

/* ---------- Wiring ---------- */

function syncUrl() {
  const q = new URLSearchParams();
  if (state.suite !== FRONTIER) q.set("suite", state.suite);
  if (state.harness !== "all") q.set("harness", state.harness);
  if (state.runner !== "all") q.set("runner", state.runner);
  if (state.model) q.set("model", state.model);
  if (state.axis !== "cost") q.set("axis", state.axis);
  if (state.report) q.set("run", state.report);
  const query = q.toString();
  history.replaceState(null, "", location.pathname + (query ? "?" + query : "") + location.hash);
}
function readUrl() {
  const q = new URLSearchParams(location.search);
  if (workloadById(q.get("suite"))) state.suite = q.get("suite");
  if (MODES.some(h => h.id === q.get("harness"))) state.harness = q.get("harness");
  if (RUNNERS[q.get("runner")]) state.runner = q.get("runner");
  state.model = findModel(q.get("model"))?.id ?? null;
  if (AXES.some(a => a.id === q.get("axis"))) state.axis = q.get("axis");
  // Links from the tabbed version of this page name a view; each view is now a section.
  return { run: q.get("run"), view: VIEWS.find(v => v === q.get("view")) };
}
function drawSuite() { drawControls(); drawBands(); drawMatrix(); drawCompare(); drawTray(); applyMarks(); syncUrl(); }
function clearFilters() { Object.assign(state, { harness: "all", runner: "all", model: null }); drawSuite(); }
function drawAll() { drawHero(); drawSuite(); drawCases(); drawLog(); }
// Redrawing replaces the pressed button, so focus returns to its successor.
function refocus(selector) { document.querySelector(selector)?.focus({ preventScroll: true }); }

document.addEventListener("click", event => {
  const el = event.target.closest("button, [data-open]");
  if (event.target.matches("dialog")) return event.target.close();
  // Hover tooltips need a mouse, so a tap on an underlined term opens its explanation instead.
  const word = event.target.closest(".term");
  if (word && !event.target.closest("button")) return showTip(word, event.clientX, event.clientY);
  if (!el) return hideTip();
  const d = el.dataset;
  if ("close" in d) return el.closest("dialog").close();
  if (d.suite) { setSuite(d.suite); return refocus(`[data-suite="${d.suite}"]`); }
  if (d.harness) { state.harness = d.harness; drawSuite(); return refocus(`[data-harness="${d.harness}"]`); }
  if ("clearFilters" in d) { clearFilters(); return refocus('[data-harness="all"]'); }
  if ("clearModel" in d) { state.model = null; drawSuite(); return refocus('[data-harness="all"]'); }
  if (d.axis) { state.axis = d.axis; drawBand("frontier"); syncUrl(); return refocus(`[data-axis="${d.axis}"]`); }
  if (d.costUnit) { state.costUnit = d.costUnit; drawBand("cost"); applyMarks(); return refocus(`[data-cost-unit="${d.costUnit}"]`); }
  if (d.sort) {
    const [band, by] = d.sort.split(":"), now = state.sort[band];
    state.sort[band] = { key: by, flip: now.key === by && !now.flip };
    hideTip();
    drawBand(band);
    applyMarks();
    return refocus(`[data-sort="${d.sort}"]`);
  }
  if (d.goto) { if (state.harness !== "all" || state.runner !== "all" || state.model) clearFilters(); return goTo(d.goto); }
  if (d.pin) { togglePin(d.pin); if (!el.isConnected) ($("tray").querySelector("[data-pin]") ?? $("leaderboard").querySelector(`[data-pin="${CSS.escape(d.pin)}"]`))?.focus({ preventScroll: true }); return; }
  if (d.compare) return compareRun(d.compare);
  if ("comparePins" in d) return compareRun(state.pins[1] ?? state.pins[0]);
  if ("clearPins" in d) { state.pins = []; drawTray(); return applyMarks(); }
  if (d.casebook) {
    const form = $("case-filters");
    form.reset();
    form.elements.suite.value = state.suite;
    form.elements.domain.value = d.casebook;
    state.caseLimit = 12;
    drawCases();
    return goTo("casebook");
  }
  if ("reportDomain" in d) return setReportDomain(d.reportDomain);
  if (d.report) { if ($("run-dialog").open) $("run-dialog").close(); return openReport(d.report, d.domain); }
  if (d.copyRun) return copy(summaryText(runById(d.copyRun)), el);
  if (d.copyFrom) return copy($(d.copyFrom).textContent, el);
  if (d.download) return download(runById(d.download));
  if (d.evaluate) return openRun(d.evaluate);
  const row = el.closest("[data-open]");
  if (row) return openReport(row.dataset.open);
});
document.addEventListener("keydown", event => {
  if ((event.key === "Enter" || event.key === " ") && event.target.matches("g[data-open]")) { event.preventDefault(); openReport(event.target.dataset.open); }
  if (event.key === "Escape") hideTip();
});
document.addEventListener("pointermove", event => {
  if (event.pointerType === "touch") return;
  const el = event.target.closest?.("[data-tip]");
  if (el) showTip(el, event.clientX, event.clientY); else hideTip();
});
document.addEventListener("pointerover", event => {
  if (event.pointerType !== "touch") setHover(event.target.closest?.("#scope [data-run]")?.dataset.run ?? null);
});
document.documentElement.addEventListener("pointerleave", () => { setHover(null); hideTip(); });
document.addEventListener("focusin", event => {
  if (event.target.matches(":focus-visible")) setHover(event.target.closest("#scope [data-run]")?.dataset.run ?? null);
  const el = event.target.closest("[data-tip]");
  if (!el || !event.target.matches(":focus-visible")) return hideTip();
  const box = event.target.getBoundingClientRect();
  showTip(el, box.left, box.bottom - 8);
});
document.addEventListener("scroll", hideTip, { passive: true, capture: true });

$("legacy").addEventListener("change", event => setSuite(event.target.value || FRONTIER));
$("runner").addEventListener("change", event => { state.runner = event.target.value; drawSuite(); });
for (const side of ["a", "b"]) $("cmp-" + side).addEventListener("change", event => { state.cmp[side] = event.target.value; drawCompare(); });
$("cmp-swap").addEventListener("click", () => { state.cmp = { suite: state.suite, a: state.cmp.b, b: state.cmp.a }; drawCompare(); });
$("price-more").addEventListener("click", () => { state.allPrices = !state.allPrices; drawPricing(); });
$("case-filters").addEventListener("submit", event => event.preventDefault());
$("case-filters").addEventListener("input", () => { state.caseLimit = 12; drawCases(); });
$("case-more").addEventListener("click", () => { state.caseLimit += 24; drawCases(); });
$("open-run").addEventListener("click", () => openRun());
$("run-model").addEventListener("change", () => { fillSuites(); updateRunForm(); });
for (const id of ["run-workload", "run-harness", "run-exposure"]) $(id).addEventListener("change", updateRunForm);
$("run-form").addEventListener("submit", submitRun);
$("report").addEventListener("close", () => { state.report = null; state.reportDomain = null; syncUrl(); });

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} theme`);
}
try { setTheme(localStorage.getItem("moneobench-theme") === "dark" ? "dark" : "light"); } catch { setTheme("light"); }
$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  try { localStorage.setItem("moneobench-theme", next); } catch { /* private mode: the choice lasts for this page */ }
});

const links = [...document.querySelectorAll(".nav a")];
const sections = links.map(a => document.querySelector(a.hash));
function markSection() {
  const current = sections.filter(s => s.getBoundingClientRect().top < 200).at(-1);
  links.forEach((a, i) => { if (sections[i] === current) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
}
document.addEventListener("scroll", markSection, { passive: true });

// The band that crosses a line a third of the way down the window is the current one.
const jumps = [...document.querySelectorAll("#jumps a")];
const crossing = new Set();
const spy = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) crossing.add(e.target.id); else crossing.delete(e.target.id);
  for (const a of jumps) if (crossing.has(a.hash.slice(1))) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
}, { rootMargin: "-33% 0px -66.9% 0px" });
for (const a of jumps) spy.observe(document.querySelector(a.hash));

let plotWidth = 0;
new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (width && plotWidth && width !== plotWidth) drawScatter();
  plotWidth = width || plotWidth;
}).observe($("plot"));

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(`${path} returned ${response.status}`);
  return response.json();
}
try {
  const [catalog, reference, inventory] = await Promise.all(["./models.json", "./reference.json", "./workloads.json"].map(getJson));
  Object.assign(state, inventory, { catalog: catalog.models, pricing: catalog.pricing, sources: catalog.sources ?? {}, reference: reference.runs ?? [], ablations: reference.ablations ?? [] });
  const wanted = readUrl();
  setupCasebook();
  drawMethod();
  drawAblations();
  drawPricing();
  drawAll();
  $("footer-tests").textContent = `${VERIFIED_TESTS} automated tests passing`;
  $("footer-date").textContent = `Prices checked ${state.pricing.verifiedOn}`;
  if (await isStudio()) await refreshLocal();
  if (wanted.run) openReport(wanted.run);
  markSection();
  if (wanted.view && !location.hash) goTo("sec-" + wanted.view);
  else if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
} catch (error) {
  console.error(error);
  $("score-title").textContent = "The results could not be loaded";
  $("score-note").textContent = `${error.message}. Serve this folder over HTTP, for example with node dashboard/server.mjs.`;
}
