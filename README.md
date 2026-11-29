# MoneoBench

An open benchmark for evaluating AI agents on real-world personal finance tasks.

**Status: initial executable prototype.** Includes a synthetic cashflow suite, deterministic grader, repeated-run harness and source-reviewed Moneo QA adapter. Real product baseline and full integration validation are still pending. No measured leaderboard yet.

Run the local controls with Node.js 22+: `node --test bench/core.test.mjs` and `node bench/run.mjs --agent oracle`. See [initial runner and QA integration](docs/initial-runner.md) for actual Moneo evaluation and its limitations.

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
