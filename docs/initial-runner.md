# Initial executable vertical slice

This adds a small dependency-free Node 22 runner, not the full benchmark specification. Start with:

    node --test bench/core.test.mjs
    node bench/run.mjs --agent oracle --repeats 3 --output results/oracle.json
    node bench/run.mjs --agent wrong --repeats 3 --output results/wrong.json

The negative control intentionally exits 1. Neither control is a model result. The three public dev tasks use the same synthetic EUR ledger, hand-audited expectations, fixed May 2026 dates, integer minor units, and explicit exclusions. The strict response contract deliberately measures exact output, not natural-language quality. No holdout or leaderboard exists yet.

## Legacy three-task Moneo runner

The [product evaluation protocol](product-evaluation.md) uses the expanded runner and documents the current integration. See [reference runs](results.md) for verified results.

Reviewed source: [Moneo commit 723e89e](https://github.com/indkhan/Moneo/commit/723e89e9ba7c23da4f74356000affb4a61d85cc5). It reuses the actual POST /api/chat NDJSON contract, Moneo's QA authentication and existing finance tools, without copying production agent logic.

Use a dedicated disposable checkout/backend, never your personal workspace. Do not use your normal QA backend if it contains valuable test data. Default QA ports 54521/54522 and app port 3100 are required; the adapter checks the QA user marker and rejects nonempty transactions and bank/investment connections. Do not share the backend with other tests or processes. The adapter seeds the fixture and leaves it in place for inspection; manually reset the disposable workspace before another run. Do not commit results or auth files.

In Moneo, checkout the reviewed commit, install dependencies, run the documented QA setup and authentication, and start the QA server:

    npm ci
    npm run setup -- --qa
    npm run qa:auth
    npm run qa:server -- --mock-ai

In MoneoBench:

    node bench/run.mjs --agent moneo --checkout ../Moneo --allow-qa-seed --repeats 1 --output results/mock.json

The mock product may fail financial questions; it validates plumbing, not quality. For real inference, first manually reset the disposable QA workspace using Moneo's QA instructions; configure a test-only AI provider, verify that no external financial services are enabled, then start the QA server with E2E_REAL_AI=1 (shell-specific syntax). Explicitly authorize paid inference with:

    node bench/run.mjs --agent moneo --checkout ../Moneo --allow-qa-seed --real-ai --repeats 3 --output results/product.json

The legacy product report includes observed model IDs, tool events, time to first text delta, exact-answer grading, successful tool use, checked state, and latency. Each trial starts a new conversation in the same seeded workspace. The runner stops issuing requests after an error or state change.

## Source map and next experiments

| Moneo source at pinned commit | Benchmark target |
| --- | --- |
| app/api/chat/route.ts, lib/ai/use-chat-request.ts | Actual tool-loop behavior, streamed observable events, cancellation, first delta |
| lib/finance/tools.ts, lib/finance/calculations.ts | Cashflow, search, exact amounts and exclusions; extend independent oracle to refunds, multiple currencies and evidence |
| lib/ai/branch-history.ts | Nine-turn history baseline, long-context and follow-up tests |
| lib/ai/provider.ts | Per-task model configuration, prompt/tool wiring; compare fixed vs routed models |
| FEATURES.md, lib/ai/investment-tools.ts | Tool catalog, progressive investment discovery; add mock investment service |
| lib/ai/voice-* | Voice delegation, speech latency and interruption tests |
| scripts/qa-server.mjs, e2e/README.md, e2e/global-setup.ts | Separate backend, auth guard, mock versus real provider |

Next: validate product integration, expand scenario families and independent state verifiers, add isolated per-trial environments, capture usage and real model configuration, add paired experiment configs and regression gates, and create an independently controlled held-out set. Keep model-only, mock, product and external benchmarks separate. See the existing research and experiment matrix and issue #1.
