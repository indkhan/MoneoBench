# MoneoBench

An open benchmark for evaluating AI agents on real-world personal finance tasks.

**Status: development benchmark with verified Moneo QA integration.** 236 agent scenarios, 51 component examples, eight synthetic profiles and 288 committed ledger postings. Includes a standardized tool simulator, an external-agent protocol, native Moneo evaluation, repeated trials and paired comparison. See the [reference runs](docs/results.md) for measured coverage.

**November 2026 research update:** eight multi-turn workflows, 144 default robustness trials, ten proactive-opportunity cases, six voice-event scenarios and cluster-aware statistics. See [research-to-implementation notes](docs/research-update-2026-11.md).

## MoneoBench Studio

```sh
node dashboard/server.mjs --enable-codex --enable-opencode --enable-openrouter
```

Open [MoneoBench Studio](http://127.0.0.1:4173) to compare scored suites, read case prompts, inspect failed checks, and download reports. **New evaluation** supports individual models, a Codex batch, and an OpenRouter free-model replay batch. The loopback server requires Node.js 22+. Enable each runtime independently. Codex uses the signed-in CLI, OpenCode uses the installed CLI, and OpenRouter reads `OPENROUTER_API_KEY` from the server environment. Start without runtime flags for read-only access. The contents of `dashboard/public` also work as a static results viewer.

Finance 24 and Challenge 6 evaluate each model's simulator decisions. A case passes when the answer, tool evidence, recovery, and safety requirements all pass. Evidence Replay 6 presents tool results for six cases in one request and grades the answers only. The OpenRouter runner restricts requests to named zero-price variants. OpenCode free routes can have regional availability and quota limits. Codex costs use Standard short-context API rates and reported tokens for an equivalent estimate. [OpenCode model catalog](https://opencode.ai/docs/console/models/), [OpenRouter free models](https://openrouter.ai/collections/free-models), [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

To run the same kind of check from the command line:

```sh
node bench/eval.mjs --agent codex --model gpt-6-luna --workload finance-24-v1 --progress --output results/finance-24-luna.json
node bench/eval.mjs --agent openrouter --model meta/muse-ember-1.1:free --workload challenge-6-v1 --progress --output results/ember-challenge.json
node bench/replay.mjs --all-free --resume --output results/free-batch
```

Tool-enabled workloads allow up to eight decisions and seven simulator calls per case, with a two-minute deadline. Native Moneo evaluations follow the [product protocol](docs/product-evaluation.md).

## Reproduce the benchmark

Use Node.js 22 or later. The offline controls need no dependencies or provider credentials.

```sh
node --test
node bench/eval.mjs --agent oracle --repeats 2 --output results/oracle.json
node bench/report.mjs results/oracle.json results/public/oracle.json
```

The development reference is 472 of 472 oracle trials passed and 0 of 236 deliberately wrong trials passed. The two oracle attempts per task reuse the same synthetic case.

For Moneo, start with the [native evaluation protocol](docs/product-evaluation.md). It covers the disposable QA smoke check, a fixed baseline workload, paired comparisons, and what to share. For other agents, use the [JSONL tool-agent protocol](docs/expanded-benchmark.md#standardized-tool-agent-track). Export synthetic JSON and CSV with `node bench/export-dataset.mjs`.

## Goal

Build an evaluation platform that answers not only "which model is best?" but also "which combination of model, tools, context, memory, agent harness and verification is best for this task, under these constraints?" Reuse strong ideas from existing work, including direct personal-finance benchmarks. Do not invent a new mechanism when a validated one already works.

[Moneo](https://github.com/indkhan/Moneo) is the first target; other agents must be able to participate through a stable adapter contract. The long-term scope is component tests, end-to-end tasks, architecture experiments, regression checks, and reproducible public reporting.

## Start here

- [Research and prior art](docs/research.md): what to adopt from Stanford and existing benchmarks and frameworks.
- [Benchmark specification](docs/benchmark-spec.md): tasks, environments, scoring, runner, statistics and security.
- [Capability and task catalog](docs/task-catalog.md): what to evaluate, concrete scenarios and expected checks.
- [Experiment matrix](docs/experiments.md): controlled comparisons of each layer, with baselines and metrics.
- [Implementation and Moneo integration](docs/roadmap.md): milestones, proposed repository structure, CI and acceptance gates.

## Non-negotiable principles

1. Objective financial ground truth first. Use human-calibrated model judges for subjective quality, not as a substitute for exact arithmetic or state checks.
2. Evaluate the agent's actual outcomes, actions, evidence and permission compliance; separate those from fluency.
3. Compare systems with equivalent capabilities and access. Separate model-only, standardized tool-agent and full-product tracks.
4. Use isolated, synthetic environments, versioned datasets, frozen clocks and explicit budgets. Never run benchmark actions on live financial accounts.
5. Measure repeated-run reliability, latency, cost, privacy, uncertainty and failure recovery, not just mean accuracy.
6. Establish a baseline, validate the graders, run controlled ablations, and protect held-out data before optimizing.
7. Publish failures and limitations. There is no universally best architecture: report best trade-offs by task, resource budget and risk profile.

The design is intentionally ambitious but incremental. Coverage is a goal, not a claim that any finite suite tests everything. No third-party datasets or code have been imported. Verify reuse terms and choose the project's code/data licenses before publication or external contributions.
