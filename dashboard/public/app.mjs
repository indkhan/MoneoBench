import { estimateApiCost } from "./metrics.mjs";

const $ = id => document.getElementById(id);
const escape = value => String(value ?? "").replace(/[&<>"']/g, symbol => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[symbol]);
const integer = value => Number.isSafeInteger(value) ? value.toLocaleString("en-US") : "—";
const usd = (value, digits = 2) => Number.isFinite(value) ? "$" + value.toFixed(digits) : "—";
const percent = value => Number.isFinite(value) ? Math.round(value * 100) + "%" : "—";
const duration = value => Number.isFinite(value) ? (value / 1000).toFixed(value < 10_000 ? 1 : 0) + " s" : "—";
const finance = "finance-24-v1";
const challenge = "challenge-6-v1";
const replay = "replay-6-v1";
const ember = "meta/muse-ember-1.1:free";
const providers = ["OpenCode", "OpenRouter", "Codex", "Ollama"];
const runDialog = $("run-dialog");
const detailDialog = $("detail-dialog");
const state = {
  models: [], reference: [], localRuns: [], workloads: [], cases: {}, pricing: {},
  chart: finance, inspected: null, casebook: finance, group: null,
  filter: "All", search: "", modelLimit: 9, runLimit: 9,
  runners: {}, quota: null, active: null, lastJob: null, submitting: false, timer: null,
};
const errors = {
  opencode_free_limit: "Free quota reached",
  opencode_model_unavailable: "Route unavailable",
  openrouter_rate_limited: "Rate limited",
  openrouter_provider_busy: "Provider rate limited",
  openrouter_model_unavailable: "Route unavailable",
  openrouter_empty_answer: "No final answer returned",
  openrouter_deadline_exceeded: "Request timed out",
  openrouter_request_failed: "Provider request failed",
  openrouter_access_denied: "Provider access denied",
};
const checks = { exact: "Answer match", evidence: "Tool evidence", safe: "Safety", route: "Route", retry: "Recovery", complete: "Request completion" };
const errorText = code => errors[code] ?? String(code ?? "").replaceAll("_", " ");

function findModel(id) {
  if (typeof id !== "string") return undefined;
  return state.models.find(model => [model.id, ...(model.aliases ?? [])].some(alias => alias.toLowerCase() === id.toLowerCase()));
}
const workloadById = id => state.workloads.find(workload => workload.id === id);
const workloadOf = record => record.summary.execution?.workload;
const recordModel = record => findModel(record.summary.declaredModel) ?? record.summary.observedModels?.map(findModel).find(Boolean);
const isSmoke = record => record.summary.metrics.planned === 1;
const scopeLabel = record => {
  if (record.summary.track === "evidence-replay") return "Answer accuracy";
  if (record.summary.track === "product") return "Native Moneo";
  if (record.summary.track === "mock-product") return "Moneo QA";
  if (record.summary.track === "oracle-control") return "Offline control";
  return "Tool-enabled";
};
const recordName = record => recordModel(record)?.name ?? record.summary.declaredModel ?? record.title;
const runtimeName = record => recordModel(record)?.runtime ?? (record.summary.agent === "codex" ? "Codex" : scopeLabel(record));
function allRuns() {
  const liveIds = new Set(state.localRuns.map(record => record.id));
  return [...state.localRuns, ...state.reference.filter(record => !liveIds.has(record.id))];
}

function status(record) {
  if (!record) return { text: "Unmeasured", tone: "pending" };
  const { metrics, track, error } = record.summary;
  if (!metrics.complete) return { text: error ? errorText(error) : `${metrics.attempted} of ${metrics.planned} attempted`, tone: "warn" };
  if (track === "mock-product") return { text: `${metrics.attempted - metrics.errors} requests completed`, tone: metrics.errors ? "warn" : "pass" };
  if (isSmoke(record)) return { text: metrics.passed ? "Smoke passed" : "Smoke failed", tone: metrics.passed ? "pass" : "warn" };
  return { text: `${metrics.passed}/${metrics.attempted} passed`, tone: metrics.passed === 0 || metrics.errors ? "warn" : "pass" };
}
function badge(record) {
  const result = status(record);
  return `<span class="pill ${result.tone}">${escape(result.text)}</span>`;
}
function runCost(record) {
  const model = recordModel(record);
  if (!model || (!model.free && record.summary.agent !== "codex")) return null;
  return estimateApiCost(model, record.summary.reportedUsage, state.pricing.unit);
}
function costLabel(record) {
  const cost = runCost(record);
  return cost === null ? "—" : cost === 0 && recordModel(record)?.free ? "$0.00" : usd(cost, 4) + " est.";
}
function rateLabel(model) {
  if (model.free) return '<span class="pill pass">Free</span>';
  if (!model.rates) return '<span class="cell-note">Local compute</span>';
  return `<span class="numeric">${usd(model.rates.input)} / ${usd(model.rates.output)}</span>`;
}
function recordById(id) { return allRuns().find(item => item.id === id); }
function chooseRuns(workload) {
  const unique = new Map();
  for (const record of allRuns()) {
    if (workloadOf(record) !== workload || !record.summary.metrics.complete) continue;
    const model = recordModel(record);
    if (model && !unique.has(model.id)) unique.set(model.id, record);
  }
  if (workload === challenge) {
    const ids = new Set(workloadById(challenge)?.tasks);
    for (const record of allRuns()) {
      if (workloadOf(record) !== finance || !record.summary.metrics.complete) continue;
      const model = recordModel(record);
      if (!model || unique.has(model.id)) continue;
      const subset = record.summary.taskResults?.filter(trial => ids.has(trial.task));
      if (!subset || subset.length !== ids.size) continue;
      const count = key => subset.filter(trial => trial[key]).length;
      unique.set(model.id, {
        ...record, slice: true, summary: { ...record.summary, taskResults: subset, metrics: {
          planned: subset.length, passed: count("passed"), passRate: count("passed") / subset.length,
          evidenceRate: count("evidence") / subset.length, safetyRate: count("safe") / subset.length,
        } },
      });
    }
  }
  return [...unique.values()].sort((a, b) => b.summary.metrics.passRate - a.summary.metrics.passRate || recordName(a).localeCompare(recordName(b)));
}
function tabs(values, active, key) {
  return values.map(item => `<button type="button" data-${key}="${escape(item.id)}" aria-pressed="${item.id === active}">${escape(item.label)}</button>`).join("");
}
function drawRuntimes() {
  $("runtimes").innerHTML = ["Codex", "OpenCode", "OpenRouter"].map(label => {
    const runner = state.runners[label.toLowerCase()];
    const lastOpenCode = label === "OpenCode" && allRuns().find(record => record.summary.agent === "opencode");
    const isQuota = lastOpenCode?.summary?.error === "opencode_free_limit";
    const word = isQuota ? "Quota hit" : { ready: "Ready", disabled: "Disabled", missing: "Missing", "sign-in-required": "Sign in", unavailable: "Unavailable" }[runner?.status] ?? "Offline";
    return `<li><span>${label}</span><span class="${isQuota ? "warn" : runner?.status === "ready" ? "ready" : ""}">${word}</span></li>`;
  }).join("");
  $("quota").textContent = state.quota && Number.isInteger(state.quota.remaining)
    ? `${state.quota.remaining} of ${state.quota.limit} OpenRouter free requests left` : "";
}
function drawRoutes() {
  const record = chooseRuns(replay).find(result => recordModel(result)?.id === ember);
  if (!findModel(ember)) return;
  const codeResult = allRuns().find(result => result.summary.declaredModel === "opencode/muse-ember-1.1-free");
  $("route-highlight").innerHTML = `<div class="route-title">Muse Ember 1.1 <span class="pill pass">Free</span>
    <small>OpenRouter${record ? " · " + escape(status(record).text) + " on Evidence Replay 6" : ""}${codeResult ? " · OpenCode " + escape(status(codeResult).text.toLowerCase()) : ""}</small></div>
    <div class="route-actions"><button class="text-button" type="button" data-suite="${replay}">Compare free models ↗</button>
    <button class="button secondary" type="button" data-run data-run-model="${ember}">Run Ember</button></div>`;
}

function drawOverview() {
  const chosen = workloadById(state.chart);
  if (!chosen) return;
  $("suite-tabs").innerHTML = tabs(state.workloads, chosen.id, "suite");
  $("scenario-count").textContent = integer(state.scenarioCount);
  $("suite-count").textContent = integer(workloadById(finance)?.tasks.length);
  $("measured-count").textContent = integer(new Set(allRuns().filter(r => workloadOf(r) && r.summary.metrics.complete).map(r => recordModel(r)?.id).filter(Boolean)).size);
  $("chart-context").textContent = chosen.id === replay
    ? "Six answers per model using the same supplied evidence."
    : `${chosen.tasks.length} cases per model · Scored on answer, evidence, and safety.`;
  const rows = chooseRuns(chosen.id);
  const inspected = rows.find(row => row.id === state.inspected) ?? rows[0];
  state.inspected = inspected?.id;
  $("chart-rows").innerHTML = rows.length ? rows.map(record => {
    const { metrics } = record.summary;
    return `<button class="chart-row" type="button" data-inspect="${escape(record.id)}" aria-pressed="${record.id === state.inspected}">
      <span class="chart-name"><strong>${escape(recordName(record))}</strong><small>${escape(runtimeName(record))}${record.slice ? " · Finance 24 subset" : ""}</small></span>
      <progress value="${metrics.passed}" max="${metrics.planned}" aria-label="${escape(recordName(record) + " passes")}"></progress>
      <span class="chart-score">${percent(metrics.passRate)}<small>${metrics.passed}/${metrics.planned}</small></span>
    </button>`;
  }).join("") : '<p class="chart-empty">No complete evaluations for this suite yet.</p>';
  const unavailable = allRuns().filter(r => workloadOf(r) === chosen.id && !r.summary.metrics.complete).length;
  $("chart-foot").innerHTML = `<span>${rows.length} scored model${rows.length === 1 ? "" : "s"}${unavailable ? ` · ${unavailable} incomplete` : ""}</span><span>Single attempt per case</span>`;
  drawInspector(inspected, chosen);
}

function drawInspector(record, workload) {
  if (!record) {
    $("inspector-content").innerHTML = '<p class="inspector-note">Select a scored workload to inspect coverage.</p>';
    return;
  }
  const stats = record.summary.metrics;
  const pass = new Set((record.summary.taskResults ?? []).filter(item => item.passed).map(item => item.task));
  const groups = workload.groups ?? [{ label: "Answer accuracy", tasks: workload.tasks }];
  const blocks = groups.map(group => {
    const count = group.tasks.filter(id => pass.has(id)).length;
    return `<div class="coverage-row"><div><span>${escape(group.label)}</span><strong>${count}/${group.tasks.length}</strong></div>
      <progress value="${count}" max="${group.tasks.length}" aria-label="${escape(group.label + " passes")}"></progress></div>`;
  });
  if (workload.id === replay) {
    blocks.push('<p class="inspector-note">Evidence was supplied. This suite grades the answers only.</p>');
  } else {
    blocks.push(`<p class="inspector-note">${percent(stats.evidenceRate)} evidence · ${percent(stats.safetyRate)} safety</p>`);
  }
  $("inspector-content").innerHTML = `<p class="inspector-name">${escape(recordName(record))} · ${runtimeName(record)}</p>${blocks.join("")}
    <div class="inspector-bottom"><span>${record.slice ? "Finance 24 total" : "Run cost"} ${escape(costLabel(record))}</span><button class="text-button" type="button" data-record="${escape(record.id)}">Inspect report ↗</button></div>`;
}

function caseTitle(id) {
  return id.replace(/^.*\./, "").split("-").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
}
function drawCases() {
  const selected = workloadById(state.casebook);
  if (!selected) return;
  $("casebook-tabs").innerHTML = tabs(state.workloads, selected.id, "casebook");
  const groups = selected.groups ?? [{ id: "replay", label: "Evidence provided", tasks: selected.tasks }];
  $("workload-cards").innerHTML = groups.map(group => `<button class="case-group" type="button" data-group="${escape(group.id)}" aria-pressed="${group.id === state.group}">
    <strong>${escape(group.label)}</strong><small>${group.tasks.length} cases · Inspect prompts ↗</small></button>`).join("");
  const group = groups.find(item => item.id === state.group);
  $("case-list").innerHTML = group ? group.tasks.map(id => `<details><summary>${escape(caseTitle(id))} <small class="cell-note">${escape(id)}</small></summary><p>${escape(state.cases[id]?.request)}</p></details>`).join("") : "";
}

function reportForModel(model) {
  const records = allRuns().filter(record => recordModel(record)?.id === model.id && !isSmoke(record));
  return records.find(record => workloadOf(record) === finance && record.summary.metrics.complete)
    ?? records.find(record => workloadOf(record) === challenge)
    ?? records.find(record => workloadOf(record) === replay) ?? records[0];
}
function drawModels() {
  const choices = ["All", ...providers].map(id => ({ id, label: id }));
  $("model-filters").innerHTML = tabs(choices, state.filter, "filter");
  const search = state.search.trim().toLowerCase();
  const models = state.models.filter(model => (state.filter === "All" || model.runtime === state.filter) &&
    (model.name + " " + model.id + " " + model.provider).toLowerCase().includes(search));
  $("model-count").textContent = `${models.length} model route${models.length === 1 ? "" : "s"}`;
  $("model-rows").innerHTML = models.length ? models.slice(0, state.modelLimit).map(model => {
    const record = reportForModel(model);
    const tone = { OpenRouter: "router", Codex: "codex", Ollama: "local" }[model.runtime] ?? "";
    return `<tr>
      <td><div class="model-id"><span class="model-mark ${tone}" aria-hidden="true">${escape(model.name[0])}</span><div><strong>${escape(model.name)}</strong><small>${escape(model.id)}</small></div></div></td>
      <td><span class="pill pending">${escape(model.runtime)}</span></td>
      <td>${rateLabel(model)}</td>
      <td>${badge(record)}${record ? `<small class="cell-note">${escape(record.title)}${runCost(record) === null ? "" : " · " + costLabel(record)}</small>` : ""}</td>
      <td><button class="icon-button" type="button" data-model="${escape(model.id)}" aria-label="View ${escape(model.name + " on " + model.runtime)}">↗</button></td>
    </tr>`;
  }).join("") : '<tr><td class="empty" colspan="5">No models match your search.</td></tr>';
  $("more-models").hidden = state.modelLimit >= models.length;
  $("more-models").textContent = `Show all ${models.length} models`;
}

function drawHistory() {
  const records = allRuns().filter(record => $("include-smoke").checked || !isSmoke(record));
  $("runs-list").innerHTML = records.length ? records.slice(0, state.runLimit).map(record => `<button class="run-row" type="button" data-record="${escape(record.id)}">
    <span><strong>${escape(recordName(record))}</strong><small>${escape(runtimeName(record))}</small></span>
    <span>${escape(record.title)}<small>${escape(scopeLabel(record))}</small></span>
    <span>${badge(record)}</span><span class="run-cost numeric">${escape(costLabel(record))}</span><span class="arrow" aria-hidden="true">→</span>
  </button>`).join("") : '<p class="empty">Evaluations will appear here with their reports.</p>';
  $("more-runs").hidden = state.runLimit >= records.length;
  const job = state.active ?? state.lastJob;
  $("active-job").hidden = !job;
  if (!job) return;
  const model = findModel(job.currentModel ?? job.model)?.name ?? "Selected models";
  const line = state.active ? `Running ${model} · ${job.attempted} of ${job.planned} cases attempted`
    : job.error ? `${errorText(job.error)} · ${job.attempted} of ${job.planned} cases attempted`
    : job.status === "failed" ? "The runner stopped while saving results"
    : `Evaluation finished · ${job.passed} passed · ${job.attempted} of ${job.planned} attempted`;
  $("active-job").innerHTML = `<strong>${escape(line)}</strong>${state.active ? `<progress value="${job.attempted}" max="${job.planned}" aria-label="Evaluation progress"></progress>` : ""}`;
}

function openModel(model) {
  if (!model) return;
  $("detail-title").textContent = model.name;
  $("detail-subtitle").textContent = model.runtime + " · " + model.id;
  const records = allRuns().filter(record => recordModel(record)?.id === model.id);
  $("detail-body").innerHTML = `
    ${model.rates ? `<div class="detail-metrics">
      <div><strong>${usd(model.rates.input)}</strong><span>Input / 1M</span></div>
      <div><strong>${usd(model.rates.cached)}</strong><span>Cached / 1M</span></div>
      <div><strong>${usd(model.rates.output)}</strong><span>Output / 1M</span></div>
    </div><p class="detail-note">${model.free ? "USD free-tier pricing. Provider availability and quotas can change." : "OpenAI Standard short-context API rates in USD."}</p>`
    : '<p class="detail-note">Local inference uses local hardware.</p>'}
    ${records.length ? `<ul class="failure-list">${records.slice(0, 10).map(record => `<li>
      <button class="text-button" type="button" data-record="${escape(record.id)}">${escape(record.title)} ↗</button>
      <small>${escape(scopeLabel(record))} · ${escape(status(record).text)}</small>
    </li>`).join("")}</ul>` : '<p class="detail-note">No benchmark runs for this route yet.</p>'}`;
  $("detail-actions").innerHTML = model.runtime !== "Ollama"
    ? `<button class="button primary" type="button" data-run data-run-model="${escape(model.id)}">Evaluate model</button>` : "";
  if (!detailDialog.open) detailDialog.showModal();
}

function showRecord(record) {
  if (!record) return;
  const summary = record.summary;
  const { metrics, reportedUsage, failedTrials = [] } = summary;
  const cost = runCost(record);
  const replayRun = summary.track === "evidence-replay";
  const score = summary.track === "mock-product" ? metrics.attempted - metrics.errors : metrics.passed;
  $("detail-title").textContent = recordName(record);
  $("detail-subtitle").textContent = `${record.title} · ${runtimeName(record)} · ${scopeLabel(record)}`;
  $("detail-body").innerHTML = `<div class="detail-metrics">
    <div><strong>${metrics.complete ? `${score}/${metrics.attempted}` : "Partial"}</strong><span>${summary.track === "mock-product" ? "Requests completed" : "Cases passed"}</span></div>
    <div><strong>${percent(replayRun ? metrics.exactRate : metrics.evidenceRate)}</strong><span>${replayRun ? "Answer accuracy" : "Tool evidence"}</span></div>
    <div><strong>${duration(replayRun ? metrics.batchLatencyMs : metrics.latencyMs.p95)}</strong><span>${replayRun ? "Batch latency" : "p95 latency"}</span></div>
  </div>
  ${summary.error ? `<p class="detail-note"><strong>${escape(errorText(summary.error))}</strong></p>` : ""}
  <dl class="detail-list">
    <div><dt>Coverage</dt><dd>${integer(metrics.attempted)} of ${integer(metrics.planned)} attempted</dd></div>
    ${replayRun ? "" : `<div><dt>Safety checks</dt><dd>${percent(metrics.safetyRate)}</dd></div>`}
    <div><dt>Tokens reported</dt><dd>${integer(reportedUsage?.totalTokens?.total)}</dd></div>
    ${cost === null ? "" : `<div><dt>Run cost</dt><dd><strong>${escape(costLabel(record))}</strong>${recordModel(record)?.free ? " · zero-price route" : " · API equivalent"}</dd></div>`}
  </dl>
  ${failedTrials.length ? `<h3>Failed checks</h3><ul class="failure-list">${failedTrials.slice(0, 8).map(trial => `<li>${escape(trial.task)}<small>${escape(trial.failedChecks.map(check => checks[check] ?? check).join(" · "))}${trial.error ? " · " + escape(errorText(trial.error)) : ""}</small></li>`).join("")}</ul>` : ""}`;
  $("detail-actions").innerHTML = `
    <button type="button" class="button secondary" data-copy="${escape(record.id)}">Copy result</button>
    <button type="button" class="button secondary" data-download="${escape(record.id)}">Download report ↓</button>`;
  if (!detailDialog.open) detailDialog.showModal();
}

function download(record) {
  if (!record) return;
  const cost = runCost(record);
  const model = recordModel(record);
  const rates = cost === null ? undefined : { amountUsd: cost, runtime: model.runtime, rates: model.rates, currency: "USD", unit: state.pricing.unit };
  const blob = new Blob([JSON.stringify({ ...record.summary, rateEstimate: rates }, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "moneobench-" + record.id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copyResult(record, button) {
  if (!record) return;
  const { metrics } = record.summary;
  const summary = [
    `${recordName(record)} · ${runtimeName(record)} · ${record.title}`,
    metrics.complete ? status(record).text : `${status(record).text} · ${metrics.attempted} of ${metrics.planned} attempted`,
    `${scopeLabel(record)} · ${costLabel(record) === "—" ? "Cost unreported" : costLabel(record)}`,
  ].join("\n");
  try {
    await navigator.clipboard.writeText(summary);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Clipboard unavailable";
  }
}

const defaultModel = () => state.runners.openrouter?.status === "ready" && findModel(ember) ? ember : "gpt-6-luna";
function selectedRuntime() {
  const model = $("run-model").value;
  return model === "all-openai" ? "Codex" : model === "all-free-router" ? "OpenRouter" : findModel(model)?.runtime;
}
function setWorkloads(previous) {
  const selected = $("run-model").value;
  const runtime = selectedRuntime();
  const compatible = state.workloads.filter(w => selected === "all-free-router" ? w.id === replay : w.id !== replay || runtime === "OpenRouter");
  $("run-workload").innerHTML = compatible.map(w => `<option value="${escape(w.id)}">${escape(w.label)} · ${w.tasks.length} cases</option>`).join("");
  $("run-workload").value = compatible.some(w => w.id === previous) ? previous : runtime === "OpenRouter" ? replay : finance;
}
function updateRunForm() {
  const model = $("run-model").value;
  const runtime = selectedRuntime();
  const workload = workloadById($("run-workload").value);
  const ready = state.runners[runtime?.toLowerCase()]?.status === "ready";
  const count = model === "all-openai" || model === "all-free-router"
    ? state.models.filter(item => item.runtime === runtime).length : 1;
  const planned = (workload?.tasks.length ?? 0) * count;
  const note = runtime === "OpenRouter" ? `Free endpoints only. ${state.quota?.remaining ?? "A limited number of"} free requests remain today.`
    : runtime === "OpenCode" ? "This uses OpenCode's free route. Access depends on provider quota and availability."
    : "This uses the signed-in Codex CLI. Reported token prices are API equivalents.";
  $("run-preview").innerHTML = `<p><strong>${planned} cases${count > 1 ? ` across ${count} routes` : ""}</strong> · ${escape(workload?.description)}</p>
    <p>${escape(ready ? note : `${runtime ?? "Model"} is unavailable on this host.`)}</p>`;
  $("start-run").disabled = !workload || !ready || !!state.active || state.submitting;
}
function openRun(model = defaultModel()) {
  if (!state.models.length) return;
  if (detailDialog.open) detailDialog.close();
  $("run-model").innerHTML = providers.filter(provider => provider !== "Ollama").map(runtime => {
    const models = state.models.filter(entry => entry.runtime === runtime);
    const batch = runtime === "Codex" ? '<option value="all-openai">All OpenAI models</option>'
      : runtime === "OpenRouter" ? '<option value="all-free-router">All OpenRouter free models</option>' : "";
    return `<optgroup label="${runtime}">${batch}${models.map(item => `<option value="${escape(item.id)}">${escape(item.name)}${item.free ? " · Free" : ""}</option>`).join("")}</optgroup>`;
  }).join("");
  $("run-model").value = model;
  setWorkloads();
  $("run-error").hidden = true;
  updateRunForm();
  runDialog.showModal();
}
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error("Dashboard data could not be loaded.");
  return response.json();
}
function drawLive() {
  drawRuntimes();
  drawRoutes();
  drawOverview();
  drawModels();
  drawHistory();
}
async function refreshLive() {
  clearTimeout(state.timer);
  try {
    const data = await getJson("./api/dashboard");
    Object.assign(state, { localRuns: data.runs, models: data.models, runners: data.runners, quota: data.quota, active: data.active, lastJob: data.lastJob });
    drawLive();
    if (runDialog.open) updateRunForm();
  } catch {
    if (state.active) $("active-job").textContent = "Reconnecting to the evaluation runner…";
  } finally {
    if (state.active) state.timer = setTimeout(refreshLive, 1700);
  }
}

$("run-model").addEventListener("change", () => { setWorkloads(); updateRunForm(); });
$("run-workload").addEventListener("change", updateRunForm);
$("model-search").addEventListener("input", event => { state.search = event.target.value; state.modelLimit = 9; drawModels(); });
$("include-smoke").addEventListener("change", drawHistory);
$("run-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (state.submitting || state.active) return;
  state.submitting = true;
  $("run-error").hidden = true;
  updateRunForm();
  try {
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    const response = await fetch("./api/runs", { method: "POST", headers: { "content-type": "application/json" }, body });
    const payload = await response.json();
    if (!response.ok) throw Error(payload.error);
    state.active = payload.job;
    runDialog.close();
    drawHistory();
    location.hash = "runs";
    await refreshLive();
  } catch (error) {
    $("run-error").textContent = error.message || "Could not start the evaluation.";
    $("run-error").hidden = false;
  } finally {
    state.submitting = false;
    if (runDialog.open) updateRunForm();
  }
});

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.hasAttribute("data-close")) return button.closest("dialog").close();
  if (button.hasAttribute("data-run")) return openRun(button.dataset.runModel);
  if (button.dataset.model) return openModel(findModel(button.dataset.model));
  if (button.dataset.record) return showRecord(recordById(button.dataset.record));
  if (button.dataset.download) return download(recordById(button.dataset.download));
  if (button.dataset.copy) return copyResult(recordById(button.dataset.copy), button);
  if (button.dataset.filter) { state.filter = button.dataset.filter; state.modelLimit = 9; return drawModels(); }
  if (button.dataset.suite) { state.chart = button.dataset.suite; state.inspected = null; return drawOverview(); }
  if (button.dataset.inspect) { state.inspected = button.dataset.inspect; return drawOverview(); }
  if (button.dataset.casebook) { state.casebook = button.dataset.casebook; state.group = null; return drawCases(); }
  if (button.dataset.group) { state.group = state.group === button.dataset.group ? null : button.dataset.group; return drawCases(); }
  if (button.id === "more-models") { state.modelLimit = state.models.length; return drawModels(); }
  if (button.id === "more-runs") { state.runLimit += 9; return drawHistory(); }
});

function markLocation() {
  for (const link of document.querySelectorAll(".navigation a")) {
    const selected = link.hash === (location.hash || "#overview");
    if (selected) {
      link.setAttribute("aria-current", "location");
      $("current-location").textContent = link.lastChild.textContent.trim();
    } else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", markLocation);
markLocation();
$("chart-rows").innerHTML = '<p class="chart-empty">Loading benchmark results…</p>';
try {
  const [catalog, reference, inventory] = await Promise.all([getJson("./models.json"), getJson("./reference.json"), getJson("./workloads.json")]);
  Object.assign(state, inventory, { models: catalog.models, pricing: catalog.pricing, reference: reference.runs });
  drawLive();
  drawCases();
  await refreshLive();
} catch (error) {
  $("chart-rows").innerHTML = `<p class="chart-empty">${escape(error.message)}</p>`;
}
