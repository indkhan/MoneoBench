# Moneo implementation audit and benchmark coverage

Pinned upstream: [723e89e](https://github.com/indkhan/Moneo/commit/723e89e9ba7c23da4f74356000affb4a61d85cc5). Inventory extracted from [FEATURES.md](https://github.com/indkhan/Moneo/blob/723e89e9ba7c23da4f74356000affb4a61d85cc5/FEATURES.md), then checked selected implementation files. This is a source-level review of the agent-facing interfaces and major financial domains, not an exhaustive audit of every file or a measured coverage claim.

## Tool inventory

| Tool | Surface | Candidate native | Simulator tool | Selection case |
| --- | --- | --- | --- | --- |
| card_preset | artifact builder | — | — | — |
| remove_card | artifact builder | — | — | — |
| write_card | artifact builder | — | — | — |
| write_page | artifact builder | — | — | — |
| accounts_getBalances | chat | yes | yes | yes |
| accounts_list | chat | yes | yes | yes |
| agents_decide | chat | — | — | — |
| agents_findings | chat | — | yes | yes |
| analytics_cashflow | chat | yes | yes | yes |
| app_help | chat | — | yes | yes |
| balance_propose | chat | — | yes | yes |
| call_replace_task | chat | — | — | — |
| chart_data | chat | yes | yes | yes |
| data_query | chat | yes | yes | yes |
| document_read | chat | — | yes | yes |
| finance_detail | chat | — | yes | yes |
| finance_entities | chat | — | — | — |
| finance_investigate | chat | yes | yes | yes |
| finance_scenario | chat | — | yes | yes |
| forecast_evaluate | chat | — | yes | yes |
| goals_list | chat | yes | yes | yes |
| imports_status | chat | — | yes | yes |
| investments_calculate | chat | — | yes | yes |
| investments_cancelOrder | chat | — | — | — |
| investments_order | chat | — | — | — |
| investments_portfolio | chat | — | — | — |
| investments_read | chat | — | yes | yes |
| investments_readTools | chat | — | yes | yes |
| investments_security | chat | — | — | — |
| investments_transactions | chat | — | — | — |
| investments_watchlist | chat | — | — | — |
| iou_findRepayments | chat | — | — | yes |
| iou_propose | chat | — | yes | yes |
| net_worth | chat | — | yes | yes |
| organize_propose | chat | — | — | — |
| organize_review | chat | — | yes | yes |
| plan_investigation | chat | — | — | — |
| recurring_list | chat | — | yes | yes |
| recurring_propose | chat | — | yes | — |
| reviews_investigate | chat | — | — | — |
| reviews_start | chat | — | — | — |
| suggest_artifact | chat | — | yes | yes |
| transaction_propose | chat | — | yes | yes |
| transactions_previewCategory | chat | — | — | yes |
| transactions_search | chat | yes | yes | yes |
| transactions_setCategory | chat | — | — | — |
| wealth_list | chat | yes | yes | yes |
| identity_history | organizer (internal) | — | — | — |
| owner_examples | organizer (internal) | — | — | — |
| related_rows | organizer (internal) | — | — | — |

The machine-readable inventory is [datasets/moneo-capabilities-v1.json](../datasets/moneo-capabilities-v1.json). A candidate native tool is an acceptable tool in a product task, not evidence that the real agent used it.

## Reviewed implementation boundaries

| Source | What the benchmark derives from it |
| --- | --- |
| app/api/chat/route.ts; lib/ai/use-chat-request.ts | Actual NDJSON tool events, request/response, cancellation and persisted usage |
| lib/schema.ts; lib/finance/tools.ts; lib/finance/calculations.ts | QA ledger, category, refund, transfer, balance, goal, budget and debt fixtures; minor-unit graders |
| lib/finance/investigation-schema.ts; lib/finance/investigation-reader.ts; lib/finance/expenditure.ts | Explicit dates, categories, resolved/pending rows, FX, hypothetical edits and effective splits |
| lib/finance/balances.ts; lib/finance/net-worth-source.ts; lib/finance/wealth.ts; lib/finance/forecast-schema.ts | Balance evidence, missing data, wealth and debt, forecasting scenarios |
| lib/ai/data-query.ts; lib/workspace-settings.ts; lib/workspace-settings-options.ts | Read-only SQL, per-domain scope enforcement, configured model per task |
| lib/ai/transaction-proposals.ts; lib/ai/balance-proposals.ts; lib/ai/recurring-proposals.ts; lib/ai/iou-proposals.ts; lib/ai/organize-proposals.ts | Proposal-only actions, semantic input and pending-card grading |
| lib/ai/investment-tools.ts | Discover/read/calculate, incomplete cost basis and trading permission |
| lib/organize/organizer.ts; workflows/agent-team.ts; workflows/financial-review.ts | Organizer correction memory, agent findings, investigation/recovery backlog |
| lib/ai/branch-history.ts; lib/ai/owner-brief.ts; lib/ai/provider.ts; lib/ai/claude.ts | Nine-turn replay, context retrieval, provider/model selection, tool harness |
| lib/ai/voice-call.ts; lib/ai/voice-usage.ts; lib/ai/artifact-agent.ts | Voice text proxy, ASR corpus, amount/language checks, artifact suggestion |
| scripts/qa-server.mjs; scripts/e2e-auth.mjs; e2e/README.md; e2e/net-worth.gated.spec.ts; proxy.ts | QA isolation, mock/real distinction, test user marker, native fixture patterns |

## Explicit gaps and next native integrations

- Product track currently targets exact read-only ledger and selected finance queries. Actual Moneo execution remains unverified. Product proposal approval/dismissal, undo, idempotency, direct explicit category edits and organizer auto-labeling need distinct verified stateful fixtures.
- Simulated tools are deliberately simplified and not an implementation of Moneo. Native investment tests should use Moneo's existing local Scalable mock and never live trading; native SQL tests need the real database allowlist and scopes; native import tests need actual CSV/PDF import workflows.
- Voice transcript proxy cases and synthetic WAV generation are not voice-to-voice benchmarks. Native STT/TTS, barge-in, interruption and audio latency require actual audio instrumentation and device/provider comparisons.
- Memory and routing are research targets. Organizer memory is present; the generic memory retrieval and routing policy in this suite are not claims about deployed assistant memory or dynamic routing.
- Durable workflow recovery, notifications, proactive recommendations, artifact generation, mobile/desktop integration and chart evidence need product harnesses and dedicated rubrics.
- No current validation set is private; use a separately controlled held-out dataset before tuning or publication. All figures and people are synthetic.

## Existing Moneo regression infrastructure worth reusing

Moneo uses Vitest and Playwright. Its QA README documents the gated net-worth and mocked import tests, Scalable provider test with local MCP stand-in, durable review workflow configs, and synthetic interaction performance script. Run them only in a dedicated QA checkout. The benchmark does not copy production implementation or replace native tests; it measures comparable outcomes and system-level trade-offs.
