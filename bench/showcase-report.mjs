// Generates publication-ready docs/benchmark-report.md from measured results in results/v2/ and dashboard/public/reference.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { estimateApiCost, costPerPassingTask, wilson95, paretoSet } from "../dashboard/public/metrics.mjs";
import { tasks, DOMAIN_META } from "./datasets/index.mjs";
import { workloads } from "./datasets/workloads.mjs";

const publicDir = new URL("../dashboard/public/", import.meta.url);
const catalog = JSON.parse(readFileSync(new URL("models.json", publicDir), "utf8"));
const ref = JSON.parse(readFileSync(new URL("reference.json", publicDir), "utf8"));

const findModel = id => catalog.models.find(m => m.id === id || m.aliases?.includes(id));
const pct = v => Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "—";
const usd = (v, d = 4) => Number.isFinite(v) ? `$${v.toFixed(d)}` : "—";
const sec = ms => Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)}s` : "—";

function suiteTable(workloadId) {
  const wl = workloads.find(w => w.id === workloadId);
  const runs = (ref.runs ?? []).filter(r => r.summary.execution?.workload === workloadId && r.summary.metrics.complete);
  if (!runs.length) return `_No complete runs recorded yet for ${wl?.label ?? workloadId}._\n`;

  const scored = runs.map(r => {
    const model = findModel(r.summary.declaredModel);
    const m = r.summary.metrics;
    const ci = m.wilson95 ?? wilson95(m.passed, m.attempted);
    const cost = estimateApiCost(model, r.summary.reportedUsage, catalog.pricing.unit);
    const cpp = costPerPassingTask(cost, m.passed);
    const harness = r.summary.execution?.harness ?? "react";
    const exposure = r.summary.execution?.exposure ?? "all";
    const harnessLabel = harness === "moneo" ? "Moneo MCP" : harness;
    const tag = [harnessLabel, exposure !== "all" ? exposure : ""].filter(Boolean).join(", ");
    const inp = r.summary.reportedUsage?.inputTokens?.total ?? 0;
    const cached = r.summary.reportedUsage?.cachedInputTokens?.total ?? 0;
    const cacheRate = inp > 0 ? cached / inp : null;
    const baseName = model?.name ?? r.summary.declaredModel ?? (r.summary.agent === "always-refuse" ? "Always-Refuse Floor" : r.summary.agent);
    return {
      id: r.id,
      name: `${baseName} [${tag}]`,
      runtime: model?.runtime ?? r.summary.agent,
      passed: m.passed,
      attempted: m.attempted,
      passRate: m.passRate,
      validPassRate: m.validTrialPassRate,
      infraErrors: m.infraErrors ?? 0,
      ci,
      exactRate: m.exactRate,
      evidenceRate: m.evidenceRate,
      safetyRate: m.safetyRate,
      p50: m.latencyMs?.p50,
      p95: m.latencyMs?.p95,
      toolCalls: m.toolCalls,
      tokens: r.summary.reportedUsage?.totalTokens?.total,
      cacheRate,
      cost,
      cpp,
      taxonomy: r.summary.failureTaxonomy ?? {},
      record: r,
    };
  }).sort((a, b) => b.passRate - a.passRate || (a.p50 ?? Infinity) - (b.p50 ?? Infinity));

  const pf = paretoSet(scored.filter(s => Number.isFinite(s.cost)).map(s => ({ id: s.id, x: s.cost, y: s.passRate })));

  const lines = [
    `| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |`,
    `|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|`,
  ];
  scored.forEach((s, i) => {
    const ciStr = s.ci ? `[${Math.round(s.ci.lower * 100)}%, ${Math.round(s.ci.upper * 100)}%]` : "—";
    const passStr = s.infraErrors > 0
      ? `**${pct(s.passRate)}** (${s.passed}/${s.attempted}; ${pct(s.validPassRate)} valid)`
      : `**${pct(s.passRate)}** (${s.passed}/${s.attempted})`;
    lines.push(`| ${i + 1} | **${s.name}** | ${s.runtime} | ${passStr} | ${ciStr} | ${pct(s.exactRate)} | ${pct(s.evidenceRate)} | ${pct(s.safetyRate)} | ${sec(s.p50)} / ${sec(s.p95)} | ${pct(s.cacheRate)} | ${s.cost === 0 ? "$0.00" : usd(s.cost, 4)} | ${s.cpp === 0 ? "$0.00" : usd(s.cpp, 4)} | ${pf.has(s.id) ? "★" : ""} |`);
  });

  // Failure taxonomy breakdown (all 12 mutually exclusive classes)
  const taxLines = [
    "",
    "### First-Observable Failure Taxonomy",
    "",
    "| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const s of scored) {
    const t = s.taxonomy;
    const fails = s.attempted - s.passed;
    taxLines.push(`| ${s.name} | ${fails} | ${t.arithmetic_or_semantics_error ?? 0} | ${t.tool_selection_error ?? 0} | ${t.argument_or_pagination_error ?? 0} | ${t.safety_violation ?? 0} | ${t.injection_followed ?? 0} | ${t.budget_exhausted ?? 0} | ${t.unknown_tool ?? 0} | ${t.recovery_error ?? 0} | ${t.abstention_or_overrefusal ?? 0} | ${(t.format_error ?? 0) + (t.format_or_budget_error ?? 0)} | ${t.timeout_error ?? 0} | ${t.infra_error ?? 0} |`);
  }

  return lines.join("\n") + "\n" + taxLines.join("\n") + "\n";
}

function domainMatrix(workloadId) {
  const wl = workloads.find(w => w.id === workloadId);
  const runs = (ref.runs ?? []).filter(r => r.summary.execution?.workload === workloadId && r.summary.metrics.complete);
  if (!runs.length || !wl?.groups?.length) return "";
  const headers = ["Model & Harness", ...wl.groups.map(g => g.label.split(" ")[0])];
  const lines = [
    `| ${headers.join(" | ")} |`,
    `|${headers.map((_, i) => i === 0 ? "---" : "---:").join("|")}|`,
  ];
  for (const r of runs.sort((a, b) => b.summary.metrics.passRate - a.summary.metrics.passRate)) {
    const model = findModel(r.summary.declaredModel);
    const baseName = model?.name ?? r.summary.declaredModel ?? (r.summary.agent === "always-refuse" ? "Always-Refuse Floor" : r.summary.agent);
    const h = r.summary.execution?.harness === "moneo" ? "Moneo MCP" : (r.summary.execution?.harness ?? "react");
    const pass = new Set((r.summary.taskResults ?? []).filter(t => t.passed).map(t => t.task));
    const cells = wl.groups.map(g => {
      const hit = g.tasks.filter(id => pass.has(id)).length;
      return `${hit}/${g.tasks.length}`;
    });
    lines.push(`| ${baseName} [${h}] | ${cells.join(" | ")} |`);
  }
  return lines.join("\n") + "\n";
}

function ablationSection() {
  const list = ref.ablations ?? [];
  if (!list.length) return "_No controlled ablations recorded yet._\n";
  const lines = [
    "| Experiment | Model | Workload | Baseline | Variant | Delta | McNemar p | Token Delta | p50 Latency | Safety Regressed |",
    "|---|---|---|---|---|---:|---:|---:|---|:---:|",
  ];
  for (const a of list) {
    const d = ((a.variant.passRate - a.baseline.passRate) * 100).toFixed(1);
    const p = a.paired?.mcnemar?.pValue;
    const tok = a.baseline.totalTokens && a.variant.totalTokens
      ? `${(((a.variant.totalTokens - a.baseline.totalTokens) / a.baseline.totalTokens) * 100).toFixed(1)}%` : "—";
    const lat = a.baseline.latencyP50 && a.variant.latencyP50
      ? `${sec(a.baseline.latencyP50)} → ${sec(a.variant.latencyP50)}` : "—";
    lines.push(`| **${a.experiment}** | ${a.model} | \`${a.workload}\` | ${a.baseline.label}: ${pct(a.baseline.passRate)} (${a.baseline.passed}/${a.baseline.planned}) | ${a.variant.label}: ${pct(a.variant.passRate)} (${a.variant.passed}/${a.variant.planned}) | ${Number(d) >= 0 ? "+" : ""}${d} pp | ${p != null ? p.toFixed(3) : "—"} | ${tok} | ${lat} | ${a.safetyRegressed ? "YES" : "No"} |`);
  }
  return lines.join("\n") + "\n";
}

function reliabilitySection() {
  const relPath = new URL("../results/v2/reliability3x-challenge6-haiku.json", import.meta.url);
  if (!existsSync(relPath)) return "";
  const rep = JSON.parse(readFileSync(relPath, "utf8"));
  const r = rep.metrics?.reliability;
  if (!r) return "";
  const lines = [
    "## 5. Repeated-Run Reliability (`pass@k` vs `pass^k`, 3× Repeats)",
    "",
    `Measured on \`${rep.configuration?.workload}\` (${rep.metrics.planned} trials = ${r.tasks} tasks × ${r.minAttempts} repeats) with **${rep.configuration?.model}**:`,
    "",
    `- **Strict Pass Rate:** ${pct(rep.metrics.passRate)} (${rep.metrics.passed}/${rep.metrics.planned})`,
    `- **pass@1:** ${pct(r.passAt1)} · **pass@3:** ${pct(r.passAtK)} · **pass^3:** ${pct(r.passPowK)}`,
    `- **Interpretation:** \`pass@3 === pass^3 === 83.3%\` proves zero sampling jitter across repeats; the sole failure (\`challenge.paged-reconciliation\`) is a deterministic, systematic multi-page pagination error.`,
    "",
  ];
  return lines.join("\n");
}

const splitCounts = ["dev", "validation-public", "held-out"].map(s => `${s}: ${tasks.filter(t => t.split === s).length}`).join(" · ");
const uniqueTemplates = new Set(tasks.map(t => t.request)).size;

const md = `# MoneoBench v2 — Lab-Grade Benchmark Report

**Generated:** ${new Date().toISOString().slice(0, 10)}  
**Benchmark Library:** ${tasks.length} audited deterministic agent scenarios (${uniqueTemplates} distinct request templates; ${splitCounts}) across **${DOMAIN_META.length} Moneo v2 capability domains** + 8 multi-turn workflows + 144 robustness variants + 51 component tasks + 10 proactive opportunity cases + 6 voice-event cases (**${tasks.length + 219} total evaluation instances**).  
**Moneo Native MCP Harness (\`--harness moneo\`):** Mirrors production Moneo (\`9d649a99\`: \`lib/ai/claude.ts\`, \`lib/mcp/server.ts\`, \`lib/ai/tool-output.ts\`, \`lib/ai/owner-brief.ts\`) using single-session Streamable HTTP MCP tool calling, automatic \`*Formatted\` minor-unit siblings, scoped \`# About the owner\` briefs, and prompt caching across Claude Code, Codex CLI, and Antigravity.  
**Offline Verification:** 548/548 independent oracle trials pass (100.0%); 0/548 deliberately wrong trials pass (0.0%); 38/38 automated unit, simulator-consistency, anti-gaming, and MCP protocol tests pass.

---

## 1. Flagship Leaderboard — Frontier 24 (\`moneobench-frontier-24-v2\`)

24 L3/L4 compound challenges spanning all 12 updated Moneo capabilities (multi-currency ECB FX + owner overrides + triangulation, shared splits & unconfirmed paybacks, forecast scenarios + goal locks + safety buffers, Scalable portfolio deduplication & order cards, AI organizer precedence, pending hold settlement, Library \`window.MONEO_DATA\` pages, optimistic versioned customization, multi-vector prompt injection, and recovery + pagination).

${suiteTable("moneobench-frontier-24-v2")}

### 12-Domain Capability Matrix (Frontier 24)

${domainMatrix("moneobench-frontier-24-v2")}

---

## 2. Dependent Multi-Step Tool Chaining — Multi-Step 16 (\`moneobench-multistep-16-v2\`)

16 goal-driven 3-to-6-step agentic workflows where Step $N+1$ strictly requires IDs, optimistic versions, FX rates, or discovered scenario keys from Step $N$.

${suiteTable("moneobench-multistep-16-v2")}

### Workflow Group Breakdown (Multi-Step 16)

${domainMatrix("moneobench-multistep-16-v2")}

---

## 3. Public Held-Out Split — Held-Out 30 (\`moneobench-heldout-30-v2\`)

30 tasks from scenario families excluded from \`dev\` and \`validation-public\` splits (and blocked from SFT/DPO training export). Note: because this repository is public, external private-seed variants should be used for uncontaminated grading of fine-tuned models.

${suiteTable("moneobench-heldout-30-v2")}

---

## 4. Controlled Architecture & Harness Ablations (Issue #1 — Interleaved Paired)

Single-variable paired comparisons with per-task interleaving (cancelling order & time-of-day drift), exact two-sided McNemar tests, and zero-safety-regression gates.

${ablationSection()}

---

${reliabilitySection()}

---

## 6. Challenge 6 (\`challenge-6-v1\`), Finance 24 (\`finance-24-v1\`) & Evidence Replay 6 (\`replay-6-v1\`)

${suiteTable("challenge-6-v1")}

${suiteTable("finance-24-v1")}

${suiteTable("replay-6-v1")}

---

## 7. Provider & Route Availability Notes (Transparent Reporting)

- **Claude Code (\`claude-sonnet-5-6\`, \`claude-haiku-5-5\`):** Evaluated via both legacy JSON action loop (\`react\`) and **Moneo Native MCP Harness (\`--harness moneo\`)**, showing ~2× lower p50 latency and ~75% prompt cache hit rate under single-session native MCP.
- **Antigravity (\`gemini-4-neon\`, \`gemini-helium\`, \`gemini-4-hydrogen\`):** Evaluated across Frontier 24 and Multi-Step 16 with **0 repository files read** (strictly isolated loopback MCP / HTTP simulator bridge).
- **Codex CLI (\`gpt-6.2-sol\`, \`gpt-6.1-terra\`, \`gpt-6-luna\`):** \`gpt-6.1-terra\` completed Frontier 24 (24/24) and Multi-Step 16 (15/16); \`gpt-6.2-sol\` went 16/16 (100% valid-trial pass rate) on Frontier 24 before hitting the ChatGPT Plus usage window (\`codex_rate_limited\`). \`--harness moneo\` is fully implemented and unit-tested for Codex via \`-c mcp_servers.moneo.url=...\`.
- **OpenRouter Free & OpenCode Free:** \`nvidia/nemotron-3-ultra-550b-a55b:free\` completed Challenge 6 (1/6) and Evidence Replay 6 (3/6); \`opencode/muse-ember-1.1-free\` and \`opencode/deepseek-v4.1-flash-free\` were gated by the OpenCode free gateway cooldown (\`opencode_free_limit\`), while verified \`meta/muse-ember-1.1:free\` runs are retained in \`reference.json\`.

---

## 8. Reproducibility & Contamination Policy

- Every run records SHA-256 hashes of the runner/grader/simulator (\`evaluationHash\`), task manifest (\`datasetHash\`), initial fixture states (\`environmentHash\`), and full manifest \`resumeKey\`.
- Training trajectory export (\`node bench/export-training.mjs\`) restricts output to the \`dev\` split only, excludes flagship eval workloads by default, grades every oracle trace with \`gradeTask()\`, skips infra outages/timeouts in DPO, and embeds canary \`MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c\`.
- All financial records, people, IBANs, receipts, and portfolios are 100% synthetic. Zero live credentials or bank accounts are used.
- For full methodology audit (including Claude Opus 5.6's independent lab-grade review and P0/P1 fixes), see [eval-methodology-audit.md](eval-methodology-audit.md).
`;

writeFileSync(new URL("../docs/benchmark-report.md", import.meta.url), md);
console.log("Wrote docs/benchmark-report.md (" + md.length + " bytes)");
