# Implementation and Moneo integration

Proposed architecture; no executable implementation exists yet. Choose practical dependencies through a small spike rather than locking into a framework prematurely. Moneo uses TypeScript; a TypeScript-first runner reduces integration friction, while Python adapters can reuse research tools such as Inspect and DSPy. Use a language-neutral JSON protocol so the choice is reversible.

## Repository layout (target)

    docs/
    schemas/                 # task, fixture, trace, run, score, experiment
    datasets/
      dev/
      validation/
      manifests/
    fixtures/                # synthetic worlds and generator versions
    oracles/                 # independent reference calculations and solutions
    packages/
      core/                  # task loading, contracts, scoring, aggregation
      environments/          # sandbox and simulated finance tools
      adapters/              # standardized model/agent adapters, product bridge
      runner/                # CLI, parallel scheduling, retry, resume, regrade
      reports/               # JSON/CSV/Markdown and optional dashboard
    experiments/             # versioned hypotheses and variant configs
    tests/                   # runner, oracle, graders, negative controls
    .github/workflows/       # safe offline CI; opt-in costly model runs

No real bank exports, tokens, credentials or live trading in this repo. Keep local artifacts ignored; publish only sanitized outputs. Decide project license and attribution policy explicitly; check third-party data licenses separately.

## Moneo integration points

The [Moneo main repository](https://github.com/indkhan/Moneo) already provides:
- [chat runtime](https://github.com/indkhan/Moneo/blob/main/app/api/chat/route.ts): scoped tools, streaming, cancellation, tool evidence, step limits and approvals.
- [branch history](https://github.com/indkhan/Moneo/blob/main/lib/ai/branch-history.ts) and [owner brief](https://github.com/indkhan/Moneo/blob/main/lib/ai/owner-brief.ts): baseline context strategy (nine replayed turns at time of review); [memory PR #313](https://github.com/indkhan/Moneo/pull/313) is separate ongoing work.
- [provider](https://github.com/indkhan/Moneo/blob/main/lib/ai/provider.ts): model configuration and provider wrappers.
- [finance tools](https://github.com/indkhan/Moneo/blob/main/lib/finance/tools.ts), [read-only data query](https://github.com/indkhan/Moneo/blob/main/lib/ai/data-query.ts): deterministic financial semantics and evidence.
- [agent team](https://github.com/indkhan/Moneo/blob/main/lib/ai/agent-team.ts), [workflow](https://github.com/indkhan/Moneo/blob/main/workflows/agent-team.ts): specialist waves, merging and durable execution.
- [voice call](https://github.com/indkhan/Moneo/blob/main/lib/ai/voice-call.ts): delegation, interruptions and task correlation.
- [usage ledger](https://github.com/indkhan/Moneo/blob/main/lib/ai/usage-ledger.ts), [user testing](https://github.com/indkhan/Moneo/blob/main/scripts/user-testing/README.md): existing traces, usage and synthetic fixture practices.

These references are inspection points, not permanent APIs. Pin Moneo commit when creating the adapter; verify baseline behavior at that commit. Reuse existing safe test setup and synthetic workspaces; never invoke a live owner's workspace. The Moneo repository should eventually contain only a thin benchmark adapter, fixture import/reset integration and CI entry point. Keep benchmark gold answers and independent scoring outside production code. Do not alter production behavior for benchmark-only shortcuts.

## Implementation sequence

| Milestone | Deliverables and acceptance criteria |
| --- | --- |
| M0: foundation | License decision, schema, versioning, offline fixture generator, independent oracle, testable grader. One exact ledger task passes with oracle and fails with deliberate wrong answer; fixture reset proven. |
| M1: runner | Standard adapter protocol, fake/scripted agent, trace capture, budgets, cancellation, parallel scheduling, resume and deterministic regrading. Unit tests verify failures, timeouts and no gold leakage. |
| M2: Moneo baseline | Isolated disposable workspace adapter using real chat/financial tools; record exact commit/config. Start with 10-20 hand-audited representative tasks; run full baseline including invalid and unsafe responses. |
| M3: v0.1 suite | Expand to ~60-100 validated tasks across core coverage; synthetic personas, dev/validation/held-out strategy, state diff, model judge calibrated by human reviewers, repeated trials, reports. |
| M4: systematic experiments | Execute context, retrieval, tool discovery, memory and routing comparisons first; add modular skills, verification, multi-agent, optimization experiments. Use paired trials and track regressions. |
| M5: broader product evaluation | Audio, interruptions, document fixtures, proactive agent, UI/artifacts, multi-language, local performance and complex investigations. Compare modalities and resource profiles. |
| M6: external interoperability | Evaluate feasibility of importing/reusing TreasuryBench tasks, official BFCL, LongMemEval, τ-bench and other compatible external suites. Preserve their versions, licenses and original scoring. Publish each track separately. |
| M7: public reporting | Reproducibility manifests, versioned benchmark releases, results with uncertainty, contribution guide, task review, contamination safeguards, optional leaderboard and external agent submissions. |

## Proposed CLI (illustrative; not currently runnable)

    moneobench validate --suite dev
    moneobench oracle --suite dev
    moneobench run --agent moneo --config configs/baseline.json --suite dev --trials 3
    moneobench compare --baseline run-a --candidate run-b
    moneobench regrade --run run-a --scorer-version 1
    moneobench report --run run-a

Implement offline grader/fixture checks first. CI on every PR: schema/fixture validation, oracle + negative controls, deterministic smoke run, adapter contract tests, leakage checks. Optional manual/scheduled provider runs with explicit budget and sandbox credentials; never block unrelated PRs solely on a noisy one-off model score. Gate risky changes on safety and reliable evidence of regression; record flaky cases and investigate, not silently remove them.

## What counts as done

A capability is not "benchmarked" until tasks exist, environment and oracle are validated, at least one agent configuration is executed, scores are reproducible or uncertainty is reported, and results are recorded. An architectural decision is not "best" until alternatives were compared under fair constraints, including cost and safety. Track planned vs validated vs executed coverage. Start with the smallest vertical slice, then grow breadth and depth continuously.

No code execution, performance results, imported datasets or production Moneo changes are claimed by this documentation.
