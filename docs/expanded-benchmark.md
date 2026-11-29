# Expanded benchmark guide

## What exists

- **230 agent tasks:** 184 native-product candidates generated from eight financial profiles (144 ledger and 40 account/goal/debt/budget tasks), plus 46 hand-authored simulator scenarios.
- **51 component examples:** tool selection, routing-policy labels, retrieval/context and English/German speech-recognition reference cases.
- **288 synthetic postings**, committed as [CSV](../datasets/synthetic-ledger-v1.csv), with explicit transfer links, refund references, pending status and classification-review flags. The generator also produces balance snapshots, goals, debt/assets and budgets.
- The 50-tool inventory, page map, voice routes and workflows are mapped to upstream Moneo's actual source in [coverage](moneo-coverage.md).
- Node.js 22, no benchmark runtime dependencies for controls/simulation. Moneo's installed dependencies are reused for its native adapter.

## Local quick start

    node --test bench/core.test.mjs bench/sim/suite.test.mjs
    node bench/export-dataset.mjs
    node bench/eval.mjs --agent oracle --repeats 2
    node bench/eval.mjs --agent wrong

The oracle and deliberately wrong controls validate the harness. They are not model performance. A wrong control must exit 1; the test checks that no tasks pass. Export produces task JSON, fixture JSON, grader expectations, eight CSVs, and a version/hash manifest under results/dataset. All data is public and synthetic; validation-public profiles are not a secret held-out set.

Filter with --suite, --split, or --fixture (e.g. student). A failed task exits nonzero; reports retain individual checks, failures and attempts. Repeated runs report observed all/any-pass per task, not statistically estimated population probabilities. Durations are harness wall time, not GPU inference time.

## Standardized tool-agent track

The evaluator implements simplified read-only tools, evidence reads, bounded calls, permission scopes, proposal-only actions, fault injection and progressive tool discovery. It gives each trial an independent environment; expected answers and internal fixture data are not sent to the agent. The agent must call tools and return an answer. Simulator scopes and schemas are a benchmark contract, not Moneo's exact production authorization or tool schemas.

To exercise the integration:

    node bench/eval.mjs --agent external --command node --arg bench/sim/example-agent.mjs --suite ledger --fixture student --output results/all.json
    node bench/eval.mjs --agent external --command node --arg bench/sim/example-agent.mjs --suite ledger --fixture student --exposure discover --output results/discover.json
    node bench/sim/compare.mjs results/all.json results/discover.json

The bundled external agent is a small deterministic protocol example for ledger tasks only, not an LLM baseline.

Use a trusted executable to integrate another actual agent/model. The process is started once per trial; communicate JSON lines over stdin/stdout, not via shell. The evaluator sends:

    {"type":"start","task":{"id":"...","request":"..."},"tools":[...],"history":[],"configuration":{}}

Agent sends tool requests:

    {"type":"tool","id":"1","name":"finance_investigate","input":{"from":"2026-05-01","to":"2026-05-31","currency":"EUR"}}

Evaluator returns:

    {"type":"tool_result","id":"1","ok":true,"data":{...}}

Agent finishes:

    {"type":"final","answer":"EUR 955.00","route":"small"}

Use --config for experiment metadata, --env-name to explicitly pass required provider environment variables, and --arg to pass executable arguments. Never place secrets in experiment config or outputs. The subprocess is not a security sandbox; run only trusted adapters, isolated if necessary. Route is agent-reported unless an adapter instruments real execution. No actual tokens or cost are inferred for arbitrary external agents.

Compare runs only with identical task and environment hashes, track and budgets. The compare script reports paired successes, regressions, safety delta and p95 latency delta. Tool-discovery exposure is operational; other architecture variants in experiments/architecture-matrix.json require implementations/instrumentation.

## Native Moneo product track

Use the pinned Moneo source and **dedicated disposable QA backend**; see [initial setup](initial-runner.md). After QA auth, start mock QA server on port 3100. Never run against the owner's app or data.

    node bench/eval.mjs --agent moneo --checkout ../Moneo --fixture student --allow-qa-seed --repeats 1 --output results/student-mock.json

This seeds one profile and targets its 23 native candidate tasks. For a subset, use --suite ledger or --suite product-finance. Reset the dedicated QA workspace before another profile or model. For real model inference, configure test-only provider and start QA with E2E_REAL_AI=1, then explicitly add --real-ai; --model selects a specific model when supported. Do not execute all eight profiles in a shared workspace. The adapter uses actual /api/chat, NDJSON events, reported usage, state snapshots and Moneo's separate QA credentials. It stops issuing requests after an error or state change. No real baseline has been produced. The snapshot covers selected financial tables and proposals, not every database row; tool-name success is a grounding proxy, not proof of evidence. The checked checkout SHA is recorded; independently ensure that QA server is serving that checkout.

## Component track

    node bench/components/eval.mjs export results/component-inputs.json
    node bench/components/eval.mjs score predictions.json results/component-results.json

Predictions JSON maps each case ID to the selected tool list, retrieval ranking, route label or transcript as appropriate. Scoring uses exact set/label checks, precision/recall, nDCG, word error rate and critical amount/negation phrase fidelity. Routing labels are proposed experimental policy, not empirically proven optimal routes.

Optional offline WAV generation (requires installed eSpeak NG):

    node bench/components/audio.mjs results/audio

It generates two synthetic speech speeds for each of 12 English/German phrases. This does not measure actual STT or TTS; use the generated audio with each model and submit transcripts. Human recordings, background noise, accents, barge-in and naturalness require separate evaluation.

## Report interpretation

Never mix oracle, standardized, mock-product, native product or component scores into one leaderboard. Each lane measures something different. Report scenario coverage, task failures, uncertainty, actual provider/configuration and resource constraints. The included public data is appropriate for development and grader testing, not a final unbiased leaderboard. See the capability audit for remaining native coverage, state verification, voice, memory and experiment work.
