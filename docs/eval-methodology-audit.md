# Evaluation methodology audit — research follow-up

**Status:** Proposed review; no benchmark implementation or result changes yet.

Source: [Sergii Makarevych — Evals: how to know whether an AI system actually works](https://x.com/sermakarevich/status/2106453816757354947). The author's [overview of the series](https://www.xitter.gq/sermakarevich/status/2133880957862027483) identifies error analysis, code graders, model judges, statistics, retrieval/agent evals and benchmarks as topics. The original article was not directly accessible during filing; review it before attributing specific recommendations.

## Goal

Check which evaluation practices are already implemented, which are only specified, and which are missing in MoneoBench. Avoid duplicating the existing research and architecture backlog (#1).

## Review checklist

- [ ] Read the source and verify recommendations against its cited primary references.
- [ ] Compare the eval workflow and failure taxonomy with the existing runner, reference results and deliberately wrong controls. Inspect failed traces and classify first observable failure (tool selection, evidence, arithmetic, permission, recovery, final response).
- [ ] Audit independent deterministic graders with mutations: correct answer but wrong state, correct state with prohibited effects, wrong date/currency, fabricated evidence, and injection into judge-visible content.
- [ ] Check whether qualitative model judges, where used, are calibrated against labeled examples; report agreement and false accepts/rejects separately from hard financial correctness.
- [ ] Verify repeated-run reliability (pass@1, pass@k, pass^k), paired task/persona-cluster confidence intervals, infrastructure-failure accounting, and cost per successful task.
- [ ] Check retrieval/evidence, multi-step execution, and end-state/path grading on synthetic finance cases; accept alternative valid paths rather than requiring arbitrary call sequences.
- [ ] Verify held-out fixture separation by scenario family, scorer isolation, and reproducible configuration manifests.
- [ ] Produce a short gap table: implemented / specified but not implemented / missing, with code or result links. Propose only warranted follow-up changes, tests and acceptance criteria.

## Existing foundations

See [benchmark specification](benchmark-spec.md), [reference runs](results.md), [research](research.md) and [experiment matrix](experiments.md). The specification already describes many of these practices; check implementation and evidence rather than treating them as new features. Keep all work on synthetic fixtures, never live financial accounts, and retain strict authorization and correctness gates.

## Acceptance

A reviewer can trace every finding to the source and the actual benchmark implementation/results. Any proposed experiment has a baseline, pinned controls, metric and reproducible acceptance test. Do not claim improved performance until measured.
