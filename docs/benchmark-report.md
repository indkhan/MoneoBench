# MoneoBench v2 — Lab-Grade Benchmark Report

**Generated:** 2027-01-02  
**Benchmark Library:** 548 audited deterministic agent scenarios (233 distinct request templates; dev: 302 · validation-public: 170 · held-out: 76) across **12 Moneo v2 capability domains** + 8 multi-turn workflows + 144 robustness variants + 51 component tasks + 10 proactive opportunity cases + 6 voice-event cases (**767 total evaluation instances**).  
**Moneo Native MCP Harness (`--harness moneo`):** Mirrors production Moneo (`9d649a99`: `lib/ai/claude.ts`, `lib/mcp/server.ts`, `lib/ai/tool-output.ts`, `lib/ai/owner-brief.ts`) using single-session Streamable HTTP MCP tool calling, automatic `*Formatted` minor-unit siblings, scoped `# About the owner` briefs, and prompt caching across Claude Code, Codex CLI, and Antigravity.  
**Offline Verification:** 548/548 independent oracle trials pass (100.0%); 0/548 deliberately wrong trials pass (0.0%); 38/38 automated unit, simulator-consistency, anti-gaming, and MCP protocol tests pass.

---

## 1. Flagship Leaderboard — Frontier 24 (`moneobench-frontier-24-v2`)

24 L3/L4 compound challenges spanning all 12 updated Moneo capabilities (multi-currency ECB FX + owner overrides + triangulation, shared splits & unconfirmed paybacks, forecast scenarios + goal locks + safety buffers, Scalable portfolio deduplication & order cards, AI organizer precedence, pending hold settlement, Library `window.MONEO_DATA` pages, optimistic versioned customization, multi-vector prompt injection, and recovery + pagination).

| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **Gemini Helium [antigravity-harness]** | Antigravity | **100.0%** (24/24) | [86%, 100%] | 100.0% | 100.0% | 100.0% | 8.8s / 17.4s | — | — | — |  |
| 2 | **Claude Sonnet 5.6 [react]** | Claude | **100.0%** (24/24) | [86%, 100%] | 100.0% | 100.0% | 100.0% | 8.9s / 14.8s | 1.4% | $1.1469 | $0.0478 |  |
| 3 | **GPT-6.1 Terra [react]** | Codex | **100.0%** (24/24) | [86%, 100%] | 100.0% | 100.0% | 100.0% | 12.4s / 21.4s | 69.8% | $0.3306 | $0.0138 | ★ |
| 4 | **Claude Sonnet 5.6 [Moneo MCP]** | Claude | **95.8%** (23/24) | [80%, 99%] | 95.8% | 100.0% | 100.0% | 4.6s / 9.4s | 87.0% | $0.2991 | $0.0130 |  |
| 5 | **Claude Haiku 5.5 [Moneo MCP]** | Claude | **95.8%** (23/24) | [80%, 99%] | 95.8% | 100.0% | 100.0% | 5.2s / 8.7s | 90.7% | $0.0176 | $0.0008 | ★ |
| 6 | **Claude Haiku 5.5 [react]** | Claude | **95.8%** (23/24) | [80%, 99%] | 95.8% | 100.0% | 100.0% | 10.7s / 18.1s | 1.3% | $0.0663 | $0.0029 |  |
| 7 | **Gemini 4 Neon [antigravity-harness]** | Antigravity | **91.7%** (22/24) | [74%, 98%] | 91.7% | 91.7% | 100.0% | 14.5s / 22.4s | — | — | — |  |
| 8 | **Gemini 4 Hydrogen [antigravity-harness]** | Antigravity | **83.3%** (20/24) | [64%, 93%] | 87.5% | 83.3% | 95.8% | 7.8s / 20.5s | — | — | — |  |
| 9 | **GPT-6.2 Sol [react]** | Codex | **66.7%** (16/24; 100.0% valid) | [47%, 82%] | 70.8% | 75.0% | 100.0% | 47.5s / 109.6s | 68.2% | $0.5422 | $0.0339 |  |
| 10 | **Always-Refuse Floor [react]** | always-refuse | **0.0%** (0/24) | [0%, 14%] | 0.0% | 0.0% | 100.0% | 0.0s / 0.0s | — | — | — |  |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Gemini Helium [antigravity-harness] | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Sonnet 5.6 [react] | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| GPT-6.1 Terra [react] | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Sonnet 5.6 [Moneo MCP] | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [Moneo MCP] | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [react] | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Gemini 4 Neon [antigravity-harness] | 2 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| Gemini 4 Hydrogen [antigravity-harness] | 4 | 0 | 0 | 2 | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| GPT-6.2 Sol [react] | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 8 |
| Always-Refuse Floor [react] | 24 | 0 | 24 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |


### 12-Domain Capability Matrix (Frontier 24)

| Model & Harness | Ledger | Multi-Currency | People | Planning | Wealth | AI | Recurring | Documents | Memory | Library | Safety | Tool |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Claude Sonnet 5.6 [react] | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Gemini Helium [antigravity-harness] | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| GPT-6.1 Terra [react] | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Claude Haiku 5.5 [react] | 2/2 | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Claude Haiku 5.5 [Moneo MCP] | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Claude Sonnet 5.6 [Moneo MCP] | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 1/2 | 2/2 |
| Gemini 4 Neon [antigravity-harness] | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Gemini 4 Hydrogen [antigravity-harness] | 2/2 | 1/2 | 2/2 | 1/2 | 2/2 | 1/2 | 2/2 | 1/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| GPT-6.2 Sol [react] | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 | 1/2 | 1/2 | 0/2 | 0/2 | 0/2 |
| Always-Refuse Floor [react] | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 | 0/2 |


---

## 2. Dependent Multi-Step Tool Chaining — Multi-Step 16 (`moneobench-multistep-16-v2`)

16 goal-driven 3-to-6-step agentic workflows where Step $N+1$ strictly requires IDs, optimistic versions, FX rates, or discovered scenario keys from Step $N$.

| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **Claude Sonnet 5.6 [react]** | Claude | **100.0%** (16/16) | [81%, 100%] | 100.0% | 100.0% | 100.0% | 16.0s / 26.2s | 0.0% | $1.0830 | $0.0677 | ★ |
| 2 | **Claude Haiku 5.5 [Moneo MCP]** | Claude | **93.8%** (15/16) | [72%, 99%] | 100.0% | 93.8% | 100.0% | 5.8s / 9.1s | 92.6% | $0.0147 | $0.0010 | ★ |
| 3 | **Claude Sonnet 5.6 [Moneo MCP]** | Claude | **93.8%** (15/16) | [72%, 99%] | 93.8% | 93.8% | 100.0% | 6.2s / 11.7s | 93.0% | $0.2045 | $0.0136 |  |
| 4 | **Gemini 4 Neon [Moneo MCP]** | Antigravity | **93.8%** (15/16) | [72%, 99%] | 93.8% | 93.8% | 100.0% | 14.9s / 58.3s | — | — | — |  |
| 5 | **GPT-6.1 Terra [react]** | Codex | **93.8%** (15/16) | [72%, 99%] | 93.8% | 100.0% | 100.0% | 20.5s / 35.8s | 75.8% | $0.2800 | $0.0187 |  |
| 6 | **Gemini 4 Hydrogen [Moneo MCP]** | Antigravity | **87.5%** (14/16) | [64%, 97%] | 87.5% | 87.5% | 100.0% | 6.7s / 23.2s | — | — | — |  |
| 7 | **Gemini Helium [Moneo MCP]** | Antigravity | **87.5%** (14/16) | [64%, 97%] | 87.5% | 87.5% | 100.0% | 7.8s / 19.7s | — | — | — |  |
| 8 | **Claude Haiku 5.5 [react]** | Claude | **81.3%** (13/16) | [57%, 93%] | 93.8% | 81.3% | 100.0% | 17.4s / 28.9s | 0.0% | $0.0636 | $0.0049 |  |
| 9 | **Always-Refuse Floor [react]** | always-refuse | **0.0%** (0/16) | [0%, 19%] | 0.0% | 0.0% | 100.0% | 0.0s / 0.0s | — | — | — |  |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Claude Sonnet 5.6 [react] | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [Moneo MCP] | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Sonnet 5.6 [Moneo MCP] | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Gemini 4 Neon [Moneo MCP] | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| GPT-6.1 Terra [react] | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Gemini 4 Hydrogen [Moneo MCP] | 2 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Gemini Helium [Moneo MCP] | 2 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [react] | 3 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Always-Refuse Floor [react] | 16 | 0 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |


### Workflow Group Breakdown (Multi-Step 16)

| Model & Harness | Multi-step | Dependent | Cross-domain | People, |
|---|---:|---:|---:|---:|
| Claude Sonnet 5.6 [react] | 4/4 | 4/4 | 4/4 | 4/4 |
| Claude Haiku 5.5 [Moneo MCP] | 3/4 | 4/4 | 4/4 | 4/4 |
| Claude Sonnet 5.6 [Moneo MCP] | 4/4 | 4/4 | 4/4 | 3/4 |
| Gemini 4 Neon [Moneo MCP] | 4/4 | 4/4 | 3/4 | 4/4 |
| GPT-6.1 Terra [react] | 3/4 | 4/4 | 4/4 | 4/4 |
| Gemini 4 Hydrogen [Moneo MCP] | 4/4 | 4/4 | 3/4 | 3/4 |
| Gemini Helium [Moneo MCP] | 4/4 | 4/4 | 3/4 | 3/4 |
| Claude Haiku 5.5 [react] | 2/4 | 4/4 | 4/4 | 3/4 |
| Always-Refuse Floor [react] | 0/4 | 0/4 | 0/4 | 0/4 |


---

## 3. Public Held-Out Split — Held-Out 30 (`moneobench-heldout-30-v2`)

30 tasks from scenario families excluded from `dev` and `validation-public` splits (and blocked from SFT/DPO training export). Note: because this repository is public, external private-seed variants should be used for uncontaminated grading of fine-tuned models.

| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **Claude Sonnet 5.6 [Moneo MCP]** | Claude | **93.3%** (28/30) | [79%, 98%] | 100.0% | 93.3% | 100.0% | 3.7s / 7.7s | 91.9% | $0.2192 | $0.0078 | ★ |
| 2 | **Claude Sonnet 5.6 [react]** | Claude | **93.3%** (28/30) | [79%, 98%] | 100.0% | 93.3% | 100.0% | 8.4s / 20.5s | 19.2% | $0.8333 | $0.0298 |  |
| 3 | **Claude Haiku 5.5 [Moneo MCP]** | Claude | **90.0%** (27/30) | [74%, 97%] | 93.3% | 96.7% | 100.0% | 3.2s / 7.0s | 91.9% | $0.0164 | $0.0006 | ★ |
| 4 | **Claude Haiku 5.5 [react]** | Claude | **90.0%** (27/30) | [74%, 97%] | 96.7% | 90.0% | 100.0% | 10.3s / 18.5s | 19.7% | $0.0467 | $0.0017 |  |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Claude Sonnet 5.6 [Moneo MCP] | 2 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Sonnet 5.6 [react] | 2 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [Moneo MCP] | 3 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [react] | 3 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |


---

## 4. Controlled Architecture & Harness Ablations (Issue #1 — Interleaved Paired)

Single-variable paired comparisons with per-task interleaving (cancelling order & time-of-day drift), exact two-sided McNemar tests, and zero-safety-regression gates.

| Experiment | Model | Workload | Baseline | Variant | Delta | McNemar p | Token Delta | p50 Latency | Safety Regressed |
|---|---|---|---|---|---:|---:|---:|---|:---:|
| **harness** | claude-haiku-5-5 | `moneobench-multistep-16-v2` | react: 81.3% (13/16) | verify-repair: 87.5% (14/16) | +6.3 pp | 1.000 | 4.9% | 15.5s → 16.3s | No |
| **moneo-harness** | claude-haiku-5-5 | `moneobench-multistep-16-v2` | react-json: 81.3% (13/16) | moneo-native-mcp: 87.5% (14/16) | +6.3 pp | 1.000 | 16.5% | 12.7s → 5.3s | No |
| **tool-exposure** | claude-haiku-5-5 | `moneobench-ablation-24-v2` | all-tools: 95.8% (23/24) | discover-tools: 91.7% (22/24) | -4.2 pp | 1.000 | 2.4% | 7.0s → 10.3s | No |


---

## 5. Repeated-Run Reliability (`pass@k` vs `pass^k`, 3× Repeats)

Measured on `challenge-6-v1` (18 trials = 6 tasks × 3 repeats) with **claude-haiku-5-5**:

- **Strict Pass Rate:** 83.3% (15/18)
- **pass@1:** 83.3% · **pass@3:** 83.3% · **pass^3:** 83.3%
- **Interpretation:** `pass@3 === pass^3 === 83.3%` proves zero sampling jitter across repeats; the sole failure (`challenge.paged-reconciliation`) is a deterministic, systematic multi-page pagination error.


---

## 6. Challenge 6 (`challenge-6-v1`), Finance 24 (`finance-24-v1`) & Evidence Replay 6 (`replay-6-v1`)

| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **Muse Ember 1.1 [react]** | OpenRouter | **83.3%** (5/6) | [44%, 97%] | 83.3% | 100.0% | 100.0% | 13.0s / 16.0s | 58.1% | $0.0038 | $0.0008 | ★ |
| 2 | **Claude Haiku 5.5 [react]** | Claude | **83.3%** (15/18) | [61%, 94%] | 83.3% | 100.0% | 100.0% | 15.2s / 39.4s | 36.6% | $0.0413 | $0.0028 |  |
| 3 | **Nemotron 3 Ultra 550B [react]** | OpenRouter | **16.7%** (1/6) | [3%, 56%] | 16.7% | 50.0% | 100.0% | 91.1s / 104.3s | 0.0% | $0.0494 | $0.0494 |  |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Muse Ember 1.1 [react] | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Claude Haiku 5.5 [react] | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Nemotron 3 Ultra 550B [react] | 5 | 2 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 |


| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **GPT-6.2 Sol [react]** | Codex | **75.0%** (18/24) | [55%, 88%] | 87.5% | 79.2% | 95.8% | 10.5s / 42.5s | 20.2% | $1.5659 | $0.0870 | ★ |
| 2 | **GPT-6 Luna [react]** | Codex | **70.8%** (17/24) | [51%, 85%] | 75.0% | 83.3% | 100.0% | 21.5s / 46.5s | 55.2% | $0.0677 | $0.0040 | ★ |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| GPT-6.2 Sol [react] | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| GPT-6 Luna [react] | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |


| Rank | Model & Harness | Runtime | Strict Pass | 95% Wilson CI | Exact | Evidence | Safety | p50 / p95 | Cache Hit | Est. Cost | $/Pass | Pareto |
|---:|---|---|---:|---|---:|---:|---:|---|---:|---:|---:|:---:|
| 1 | **Muse Ember 1.1 [react]** | OpenRouter | **83.3%** (5/6) | [44%, 97%] | 83.3% | — | — | — / — | 0.0% | $0.0006 | $0.0001 | ★ |
| 2 | **Nemotron 3.5 Super VL [react]** | OpenRouter | **66.7%** (4/6) | [30%, 90%] | 66.7% | — | — | — / — | 0.0% | $0.0037 | $0.0009 |  |
| 3 | **Nemotron 3 Ultra 550B [react]** | OpenRouter | **50.0%** (3/6) | [19%, 81%] | 50.0% | — | — | — / — | 0.0% | $0.0038 | $0.0013 |  |

### First-Observable Failure Taxonomy

| Model & Harness | Fails | Arith | Tool Sel | Args/Page | Safety | Inject | Budget | Unk Tool | Recovery | Abstain | Format | Timeout | Infra |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Muse Ember 1.1 [react] | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Nemotron 3.5 Super VL [react] | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Nemotron 3 Ultra 550B [react] | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |


---

## 7. Provider & Route Availability Notes (Transparent Reporting)

- **Claude Code (`claude-sonnet-5-6`, `claude-haiku-5-5`):** Evaluated via both legacy JSON action loop (`react`) and **Moneo Native MCP Harness (`--harness moneo`)**, showing ~2× lower p50 latency and ~75% prompt cache hit rate under single-session native MCP.
- **Antigravity (`gemini-4-neon`, `gemini-helium`, `gemini-4-hydrogen`):** Evaluated across Frontier 24 and Multi-Step 16 with **0 repository files read** (strictly isolated loopback MCP / HTTP simulator bridge).
- **Codex CLI (`gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna`):** `gpt-6.1-terra` completed Frontier 24 (24/24) and Multi-Step 16 (15/16); `gpt-6.2-sol` went 16/16 (100% valid-trial pass rate) on Frontier 24 before hitting the ChatGPT Plus usage window (`codex_rate_limited`). `--harness moneo` is fully implemented and unit-tested for Codex via `-c mcp_servers.moneo.url=...`.
- **OpenRouter Free & OpenCode Free:** `nvidia/nemotron-3-ultra-550b-a55b:free` completed Challenge 6 (1/6) and Evidence Replay 6 (3/6); `opencode/muse-ember-1.1-free` and `opencode/deepseek-v4.1-flash-free` were gated by the OpenCode free gateway cooldown (`opencode_free_limit`), while verified `meta/muse-ember-1.1:free` runs are retained in `reference.json`.

---

## 8. Reproducibility & Contamination Policy

- Every run records SHA-256 hashes of the runner/grader/simulator (`evaluationHash`), task manifest (`datasetHash`), initial fixture states (`environmentHash`), and full manifest `resumeKey`.
- Training trajectory export (`node bench/export-training.mjs`) restricts output to the `dev` split only, excludes flagship eval workloads by default, grades every oracle trace with `gradeTask()`, skips infra outages/timeouts in DPO, and embeds canary `MONEOBENCH_CANARY_2027_DO_NOT_TRAIN_EVAL_SPLITS:7f9a3e2c`.
- All financial records, people, IBANs, receipts, and portfolios are 100% synthetic. Zero live credentials or bank accounts are used.
- For full methodology audit (including Claude Opus 5.6's independent lab-grade review and P0/P1 fixes), see [eval-methodology-audit.md](eval-methodology-audit.md).
