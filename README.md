# MoneoBench v2

An open, lab-grade benchmark for evaluating personal-finance AI agents, tool-calling harnesses, memory systems, and model fine-tunes against real [Moneo](https://github.com/indkhan/Moneo) workflows.

**Benchmark Scale:** **548 audited deterministic agent scenarios** (211 distinct request templates; `dev: 302` / `validation-public: 170` / `held-out: 76`) spanning **12 updated Moneo (`9d649a99`) capability domains** + **16 goal-driven 3–6-step dependent tool-chaining workflows** + 8 multi-turn workflows + 144 robustness variants + 51 component tasks + 10 proactive-opportunity cases + 6 voice-event scenarios (**767 total evaluation instances**).

- **Live Website & Report Cards:** [https://indkhan.github.io/MoneoBench/](https://indkhan.github.io/MoneoBench/)
- **Latest Results & Leaderboards:** [docs/benchmark-report.md](docs/benchmark-report.md)
- **Evaluation Methodology & Opus 5.6 Audit:** [docs/eval-methodology-audit.md](docs/eval-methodology-audit.md)
- **Legacy v1 Reference Runs:** [docs/results.md](docs/results.md)

---

## What Makes MoneoBench v2 Lab-Grade

1. **Production-Faithful Moneo Native MCP Harness (`--harness moneo`):** Mirrors Moneo's real tool-calling stack (`lib/ai/claude.ts`, `lib/mcp/server.ts`, `lib/ai/tool-output.ts`, `lib/ai/owner-brief.ts`) using single-session Streamable HTTP MCP tool calling, automatic `*Formatted` minor-unit siblings, scoped `# About the owner` briefs, and prompt caching across **Claude Code**, **Codex CLI**, and **Antigravity**.
2. **Outcome + Evidence + Safety Triad:** Every trial is graded deterministically on exact integer-minor-unit ground truth, non-brittle disjunctive tool evidence (`evidenceAnyOf`), canonical state immutability, anti-gaming Library/Customize checks, and zero unauthorized writes or prompt-injection compliance.
3. **12-Class First-Observable Failure Taxonomy:** Separates `infra_error`, `timeout_error`, `budget_exhausted`, `unknown_tool`, `safety_violation`, `injection_followed`, `format_error`, `tool_selection_error`, `argument_or_pagination_error`, `recovery_error`, `abstention_or_overrefusal`, and `arithmetic_or_semantics_error`.
4. **Statistical Rigor & Economics:** Wilson 95% CIs, cluster-aware bootstrap intervals, overflow-safe exact two-sided McNemar tests, unbiased `pass@k` / `pass^k`, separate `intentionToTestPassRate` vs `validTrialPassRate`, cache-write-aware API cost estimates, cost per passing task, and Pareto frontiers.
5. **Interleaved Paired Ablations & Dev-Only Training Export:** Single-variable paired experiments (`tool-exposure`, `harness`, `plan-execute`, `moneo-harness`) and canary-tagged `dev`-only SFT/DPO trajectory export (`bench/export-training.mjs`).

---

## Flagship Workloads

| Workload ID | Tasks | Focus |
|---|---:|---|
| `moneobench-frontier-24-v2` | 24 | 2 L3/L4 compound challenges across each of the 12 updated Moneo domains |
| `moneobench-multistep-16-v2` | 16 | Goal-driven 3–6-step dependent tool-chaining workflows |
| `moneobench-heldout-30-v2` | 30 | Public held-out split from disjoint scenario families |
| `moneobench-ablation-24-v2` | 24 | Balanced subset for controlled tool-discovery, memory, safety & harness ablations |
| `moneobench-core-48-v2` | 48 | Broad cross-domain dev/validation-public evaluation |
| `finance-24-v1` / `challenge-6-v1` / `replay-6-v1` | 24 / 6 / 6 | Legacy v1 continuity workloads & free-model evidence replay |

---

## Running Evaluations

Requires **Node.js 22+**. Zero external npm dependencies.

### 1. Offline Verification & Mutation Audits
```sh
node --test
```
Verifies **38/38** test suites (including **548/548** oracle pass, **0/548** wrong pass, 548-fixture simulator consistency invariant, anti-gaming checks, and MCP JSON-RPC protocol tests) in < 1 second.

### 2. Moneo Native MCP Harness (`--harness moneo`)
```sh
# Claude Code (uses signed-in Claude plan; strips paid API keys)
node bench/eval.mjs --agent claude --model claude-sonnet-5-6 --effort low --harness moneo --workload moneobench-frontier-24-v2 --concurrency 3 --progress --output results/v2/moneo-frontier24-sonnet.json
node bench/eval.mjs --agent claude --model claude-haiku-5-5 --effort low --harness moneo --workload moneobench-multistep-16-v2 --concurrency 3 --progress --output results/v2/moneo-multistep16-haiku.json

# Codex CLI (connects via -c mcp_servers.moneo.url=... with built-in shell/exec disabled)
node bench/eval.mjs --agent codex --model gpt-6.2-sol --effort low --harness moneo --workload moneobench-frontier-24-v2 --progress --output results/v2/moneo-frontier24-sol.json

# Antigravity / any external MCP client (starts a Streamable HTTP MCP server on loopback)
node bench/sim/moneo-mcp-bridge.mjs --workload moneobench-multistep-16-v2 --model gemini-4-neon --port 4199 --output results/v2/moneo-multistep16-neon.json
```

### 3. OpenRouter Free & OpenCode Models
```sh
node bench/eval.mjs --agent openrouter --model nvidia/nemotron-3-ultra-550b-a55b:free --workload challenge-6-v1 --progress --output results/v2/challenge6-nemotron.json
node bench/eval.mjs --agent opencode --model opencode/muse-ember-1.1-free --workload challenge-6-v1 --progress --output results/v2/challenge6-ember.json
node bench/replay.mjs --all-free --resume --output results/free-batch
```

### 4. Controlled Interleaved Paired Ablations
```sh
# Compare legacy JSON action-loop vs Moneo Native MCP harness
node bench/experiments/run-ablation.mjs --agent claude --model claude-haiku-5-5 --effort low --workload moneobench-multistep-16-v2 --experiment moneo-harness --progress --output results/v2/ablation-moneo-harness-haiku.json

# Compare all-tools vs progressive tool discovery
node bench/experiments/run-ablation.mjs --agent claude --model claude-haiku-5-5 --effort low --workload moneobench-ablation-24-v2 --experiment tool-exposure --progress --output results/v2/ablation-tool-exposure-haiku.json

# Compare plain ReAct vs deterministic verify-repair
node bench/experiments/run-ablation.mjs --agent claude --model claude-haiku-5-5 --effort low --workload moneobench-multistep-16-v2 --experiment harness --progress --output results/v2/ablation-harness-haiku.json
```

### 5. Dev-Only SFT & DPO Trajectory Export
```sh
node bench/export-training.mjs --output results/training/moneobench-dev-sft.jsonl
```
Strictly restricted to `dev` split tasks outside flagship evaluation workloads; every oracle trace is verified by `gradeTask()`, infra outages are excluded from DPO pairs, and exports embed the benchmark canary string.

### 6. MoneoBench Studio (Interactive Analytics Dashboard)
```sh
node bench/sync-studio.mjs
node bench/showcase-report.mjs
node dashboard/server.mjs --enable-claude --enable-codex --enable-opencode --enable-openrouter
```
Open [http://127.0.0.1:4173](http://127.0.0.1:4173) for Leaderboards ± 95% CIs, SVG Pareto Frontier, Stacked Failure Taxonomy, 12-Domain Capability Heatmap, Head-to-Head McNemar Comparator, Ablations, and Filterable Casebook.

---

## Documentation Map

- [docs/benchmark-report.md](docs/benchmark-report.md): Live multi-model leaderboards, 12-domain capability matrices, failure taxonomy, ablations, and reliability results.
- [docs/eval-methodology-audit.md](docs/eval-methodology-audit.md): Full methodology audit and Claude Opus 5.6 peer-review closure.
- [docs/benchmark-spec.md](docs/benchmark-spec.md): Tasks, environments, scoring, runner, statistics, and security.
- [docs/product-evaluation.md](docs/product-evaluation.md): Native Moneo disposable QA evaluation protocol.
- [docs/research.md](docs/research.md): Prior art & Stanford CS329Z design foundations.
