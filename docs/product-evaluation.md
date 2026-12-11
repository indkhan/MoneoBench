# Evaluating Moneo

The native track measures whether Moneo answers fixed personal finance questions correctly through its chat runtime. The public baseline workload is the student profile, with 18 ledger questions and five questions about balances, goals, debt, and spending limits. Ledger tasks cover posted income, net spending, refunds, transfers, pending entries, and unresolved classifications.

## Run the QA smoke check

Use a fresh machine or runner with Node.js 22, Docker Compose, and a clean checkout of Moneo at `723e89e9ba7c23da4f74356000affb4a61d85cc5`. The built-in Moneo QA setup uses the `moneo-qa` Compose project and reuses shared QA credentials on the same machine. Run it in an environment dedicated to the benchmark.

The **Moneo product smoke** workflow can be run manually from GitHub Actions. If cross-repository checkout requires credentials, configure the read-only `MONEO_READ_TOKEN` repository secret. The workflow seeds, evaluates, resets the synthetic workspace, and repeats the evaluation.

For a local run, start Moneo in the dedicated checkout.

```sh
npm ci
npm run setup -- --qa
npm run qa:auth
npm run qa:server -- --mock-ai
```

Run the smoke check from MoneoBench.

```sh
node bench/eval.mjs --agent moneo --checkout ../Moneo --fixture student --allow-qa-seed --smoke --output results/moneo-mock.json
node bench/report.mjs results/moneo-mock.json results/public/moneo-mock.json
```

The smoke check succeeds when every trial completes and the checked financial state stays unchanged. Mock answers still receive accuracy and evidence grades. The benchmark writes its seed into the QA user's workspace. Use `npm run qa:reset` in the dedicated checkout before rerunning.

## Run a model baseline

After the smoke check, reset the dedicated workspace. Configure a test-only provider with a spending cap and start the QA server with `E2E_REAL_AI=1`. Record the provider and model alongside the summary. Run the fixed 23-task workload three times per task.

```sh
node bench/eval.mjs --agent moneo --checkout ../Moneo --fixture student --allow-qa-seed --real-ai --model YOUR_MODEL_ID --repeats 3 --output results/moneo-baseline.json
node bench/report.mjs results/moneo-baseline.json results/public/moneo-baseline.json
node bench/advanced/cli.mjs stats --input results/moneo-baseline.json --output results/moneo-statistics.json
```

A trial passes when the answer matches the expected amount and format, an expected tool has a successful event, the checked state is stable, and the request completes. Report attempted and planned trials together. The runner stops after a request error or detected state change, so pass rate among attempted trials can overstate an incomplete run. Tool success is an evidence proxy. The workspace snapshot covers selected financial tables, settings, connections, and proposals. The fixture uses dated records and a UTC workspace. The Moneo server clock continues to advance during a run. Latency is local harness wall time, and billable cost requires provider-side measurement.

Use repeated `--task TASK_ID` options for a targeted diagnostic and `--progress` to print each trial outcome. The fixed baseline above uses the entire student workload. Use `--qa-port` when the disposable QA server listens on a different local app port. `--model` selects the chat model. Set `--workspace-model` as well if your provider requires a particular default for auxiliary tasks such as titling or agent delegation. Moneo controls native tool availability, tool budgets, and its own request deadline.

### Local inference with Ollama

The pinned Moneo build can route its OpenAI Responses requests to a loopback Ollama server. Use a tool-capable locally installed model and disable Ollama cloud access. For the measured Qwen configuration, set Ollama's context length to 32768 and KV cache type to `q8_0` with flash attention enabled. The native Moneo prompt includes a large tool inventory and can exceed small contexts. [Ollama Responses compatibility](https://github.com/ollama/ollama/blob/main/docs/api/openai-compatibility.mdx)

Start the optional relay from MoneoBench with `node bench/agents/ollama-responses.mjs`. Its default upstream is port 11434. Set `--ollama-port` if needed. The relay sets temperature to zero, disables thinking, and caps each inference response at 384 output tokens by default.

In the disposable Moneo checkout, set `OPENAI_API_KEY=benchmark-local-placeholder` in `.env.qa`. Launch QA with `E2E_REAL_AI=1` and `OPENAI_BASE_URL=http://127.0.0.1:11440/v1`. Reuse the baseline command with `--model qwen3:4b`, `--workspace-model qwen3:4b`, and `--timeout-ms 240000`. Record the model digest, runtime version, context length, relay settings, and hardware in the report notes.

The pinned Moneo build routes model IDs containing a slash to OpenRouter. For local Nanbeige inference, create a slash-free Ollama alias and pass that alias to both model options. No model files belong in the benchmark repo. [Official Nanbeige GGUF releases](https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF)

```sh
ollama pull nanbeige/Nanbeige4.3-3B:q4_k_m
ollama cp nanbeige/Nanbeige4.3-3B:q4_k_m moneobench-nanbeige43-3b:q4_k_m
```

## Compare and share

Reset before running the candidate. Keep the fixture, task selection, timeout and repeat count fixed. Record which configuration changed. To evaluate another Moneo revision, use a clean checkout at that revision, start its matching QA server, and supply `--moneo-revision` with its full commit SHA. Run the mock smoke check first to verify that the revision still supports the adapter contract.

```sh
node bench/sim/compare.mjs results/moneo-baseline.json results/moneo-candidate.json results/moneo-comparison.json
```

The comparison checks the runner and grader fingerprint, selected tasks, fixture fingerprint, and execution budgets before counting per-trial regressions. Use the shareable summary for publication. It includes trial counts, per-suite scores, failed check names, fixture fingerprints, reported token usage, and observed models. Keep raw tool calls and answers local. Public synthetic examples and graders are available for inspection, so scores describe this workload. Generalization requires independently reviewed held-out tasks.
