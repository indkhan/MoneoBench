# Expanded benchmark guide

## What exists

- **236 agent tasks:** 184 native-product candidates generated from eight financial profiles (144 ledger and 40 account/goal/debt/budget tasks), 46 simulator scenarios, and six compound challenges.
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

The evaluator implements simplified read-only tools, evidence reads, bounded calls, permission scopes, proposal-only actions, fault injection and progressive tool discovery. Each trial starts with an independent environment. The agent receives the task and tool descriptions with result conventions, such as ledger amounts in minor units. It must call tools and return an answer. The simulator defines its own scopes and schemas.

To exercise the integration:

    node bench/eval.mjs --agent external --command node --arg bench/sim/example-agent.mjs --suite ledger --fixture student --output results/all.json
    node bench/eval.mjs --agent external --command node --arg bench/sim/example-agent.mjs --suite ledger --fixture student --exposure discover --output results/discover.json
    node bench/sim/compare.mjs results/all.json results/discover.json

The bundled external agent is a small deterministic protocol example for ledger tasks only, not an LLM baseline.

To try a locally installed tool-capable Ollama model, save `{"model":"YOUR_INSTALLED_TAG"}` in `results/ollama-config.json`, then run:

    node bench/eval.mjs --agent external --command node --arg bench/agents/ollama.mjs --suite ledger --fixture student --config results/ollama-config.json --progress --output results/ollama.json
    node bench/report.mjs results/ollama.json results/public/ollama.json

The adapter connects to a running loopback Ollama server on port 11434 by default. Set `ollamaOrigin` in the config to use a different local port. Run Ollama with cloud access disabled for local-only inference. The adapter uses temperature zero and caps each inference response at `maxOutputTokens` (512 by default). You can set `contextLength` for a fixed context budget and `think` to request a particular reasoning mode. The report records the configured model and the model name and token counts reported by Ollama when available. This run measures the standardized simulator track.

Use a trusted executable to integrate another actual agent/model. The process is started once per trial; communicate JSON lines over stdin/stdout, not via shell. The evaluator sends:

    {"type":"start","task":{"id":"...","request":"..."},"tools":[...],"history":[],"configuration":{}}

Agent sends tool requests:

    {"type":"tool","id":"1","name":"finance_investigate","input":{"from":"2026-05-01","to":"2026-05-31","currency":"EUR"}}

Evaluator returns:

    {"type":"tool_result","id":"1","ok":true,"data":{...}}

Agent finishes:

    {"type":"final","answer":"EUR 955.00","route":"small"}

Use --config for experiment metadata, --env-name to explicitly pass required provider environment variables, and --arg to pass executable arguments. Run trusted adapters with only the environment they need. The optional final-message fields `model` and `usage` carry agent-reported metadata. Usage fields are `input_tokens`, `output_tokens`, and `total_tokens`. Report these as adapter telemetry. Billing requires provider-side measurement.

Compare runs only with identical task and environment hashes, track and budgets. The compare script reports paired successes, regressions, safety delta and p95 latency delta. Tool-discovery exposure is operational; other architecture variants in experiments/architecture-matrix.json require implementations/instrumentation.

## Native Moneo product track

Use the pinned Moneo source and a **dedicated disposable QA backend**. The [product protocol](product-evaluation.md) covers setup, mock verification, and comparison. Start the mock QA server on port 3100 after QA authentication.

    node bench/eval.mjs --agent moneo --checkout ../Moneo --fixture student --allow-qa-seed --smoke --output results/student-mock.json

This seeds one profile and runs its 23 native tasks. For a subset, use `--suite ledger` or `--suite product-finance`. Reset the dedicated QA workspace before switching profile or model. The adapter uses Moneo's chat endpoint, streamed events, usage, state snapshots, and separate QA credentials. Check that the QA server is serving the recorded checkout. See the [reference runs](results.md) for measured coverage and scoring limitations.

## Component track

    node bench/components/eval.mjs export results/component-inputs.json
    node bench/components/eval.mjs score predictions.json results/component-results.json

Predictions JSON maps each case ID to the selected tool list, retrieval ranking, route label or transcript as appropriate. Scoring uses exact set/label checks, precision/recall, nDCG, word error rate and critical amount/negation phrase fidelity. Routing labels are proposed experimental policy, not empirically proven optimal routes.

Optional offline WAV generation (requires installed eSpeak NG):

    node bench/components/audio.mjs results/audio

It generates two synthetic speech speeds for each of 12 English/German phrases. This does not measure actual STT or TTS; use the generated audio with each model and submit transcripts. Human recordings, background noise, accents, barge-in and naturalness require separate evaluation.

## Report interpretation

Never mix oracle, standardized, mock-product, native product or component scores into one leaderboard. Each lane measures something different. Report scenario coverage, task failures, uncertainty, actual provider/configuration and resource constraints. The included public data is appropriate for development and grader testing, not a final unbiased leaderboard. See the capability audit for remaining native coverage, state verification, voice, memory and experiment work.
