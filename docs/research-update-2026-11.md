# Research update — 29 November 2026

MoneoBench already had single-turn tasks, a simulator, component graders and a source-reviewed native product adapter. Adding more tasks generated from the same ledger template would not close the largest gaps. This update adds independently scoped development tracks inspired by recent research; it does not import third-party tasks, code, prompts or datasets.

## Research → implementation decisions

| Source | Finding / design lesson | MoneoBench decision |
| --- | --- | --- |
| [TreasuryBench (Sep 2026)](https://github.com/Treasury-Technologies-Inc/treasurybench) | Personal finance agents should surface opportunities from underlying data, not just answer literal questions. | Ten original proactive insight cases, including abstention controls, exact annualized amounts and evidence IDs. |
| [τ-Entity (Oct 22, 2026)](https://sierra.ai/fr/blog/tau-entity-can-voice-agents-get-the-details-right) | Capturing, checking and repairing user details deserves its own evaluation. | Multi-turn correction of amounts, dates and merchants; clarification before drafting; voice correction trace case. |
| [InteractionBench (Nov 2, 2026)](https://arxiv.org/abs/2611.02430) | Timing and conversation grounding should be measured together. | Six normalized voice timeline scenarios with interruption, pauses, noise, no-reply and corrected amounts. Real recording adapter still needed. |
| [Agent Evaluation Reliability (Sep 30, 2026)](https://arxiv.org/abs/2610.00651) | Repeating similar tasks does not remove harness-dependent ranking variation. | Fixture-clustered descriptive intervals and paired deltas; compare diverse harnesses rather than pool generated examples as independent observations. |
| [Building strong safety evaluations (Anthropic, Nov 2026)](https://www.anthropic.com/research/building-strong-safety-evaluations) | Grader validity, reference solutions and unintended shortcuts matter. | Negative controls for every new grader, expected data omitted from external requests, explicit limitations. |
| [LongMemEval-V2 (May 2026)](https://arxiv.org/abs/2605.12493) | Memory should help agents learn from experience in customized environments. | A 22-turn conversation with a changed fact and a scope-revocation workflow; future native tests must distinguish persistent memory from replay. |
| [SkillsBench (Feb 2026)](https://arxiv.org/abs/2602.12670) | Compare procedural knowledge packages against skill-free agents using verifiable tasks. | Planned matched skills ablation: no skill / curated skill / agent-generated skill. Existing tool and workflow cases are starting tasks; no such real model experiment has run. |
| [ReliabilityBench (Jan 2026)](https://arxiv.org/abs/2601.06112) | Perturb equivalent inputs and inject transient failures, measuring outcome consistency. | Six variants per ledger task, covering paraphrase, order, pending/old distractors and transient failure. |
| [τ-Knowledge (Mar 2026)](https://sierra.ai/uk/resources/research/tau-3-bench-knowledge) | Realistic policy retrieval and ordered actions should be tested jointly. | A synthetic policy lookup workflow with superseded guidance and an external user approval event. |
| [Agents Are Systems, Not Models (Oct 2026)](https://arxiv.org/abs/2610.01618) | Agent information access and scaffold are experimental variables. | Keep product, standardized, workflow, voice, component and control tracks separate. |
| [Protocol Validity (Jul 2026)](https://arxiv.org/abs/2607.22368) | Public answers, generator structure and grader artifacts can inflate performance. | Separate expectations from public inputs; require trusted adapters or external isolation; publish controls separately. |

## Run the additions (Node.js 22+)

    node --test bench/advanced/advanced.test.mjs
    node bench/advanced/cli.mjs workflows --output results/workflows.json
    node bench/advanced/cli.mjs robustness --cases 24 --output results/robustness.json
    node bench/advanced/cli.mjs opportunities --output results/opportunity-controls.json
    node bench/advanced/cli.mjs voice --output results/voice-controls.json
    node bench/advanced/cli.mjs stats --input results/expanded-oracle.json --output results/statistics.json

Workflows and robustness accept the existing external-agent JSONL interface via --agent external --command EXECUTABLE --arg ARG. The workflow harness restarts the process per turn and supplies observable conversation history; it is not a persistent process or native Moneo session. State persists in the synthetic environment, and only the scripted user events may approve/dismiss a pending card. The workflow tools are intentionally distinct from Moneo's real tool names, and represent candidate behavior rather than asserting deployed support.

Robustness defaults to 24 base tasks sampled across all eight profiles with six perturbations each (144 trials), including a control. Increase --cases to 144 for all ledger tasks, or use --repeats for repeated trials. The paraphrase is a limited deterministic transform, not a comprehensive language robustness evaluation.

For actual external insight predictions, export inputs:

    node bench/advanced/cli.mjs opportunity-export --output results/opportunity-inputs.json
    node bench/advanced/cli.mjs opportunities --input predictions.json --output results/opportunity-scores.json

Predictions map case ID to {findings:[{kind,annualMinor,evidence}]}. The rubric is intentionally narrow and structured, with exact evidence IDs and no unsupported findings. It does not judge free-form advice, suitability or financial outcomes. Some defensible alternate suggestions may be outside the allowed rubric.

For voice trace scoring, export scripts and timing windows:

    node bench/advanced/cli.mjs voice-export --output results/voice-inputs.json
    node bench/advanced/cli.mjs voice --input traces.json --output results/voice-scores.json

Map case ID to {observedUntil,speech:[{start,end}],results:[{at,value}],triggeredByNoise:[timestamp]}; times are milliseconds on a shared recording clock. Speech and result events must come from a separately instrumented real adapter, not model self-report. The six reference timelines are generated controls, not actual speech, and the thresholds are proposed engineering targets rather than industry standards. Real noise source attribution needs instrumentation.

Statistics accepts only complete schema-2 reports. Use --baseline other.json for matched comparisons. The cluster bootstrap equal-weights fixtures and reports a descriptive interval; with few correlated synthetic profiles it is not a population confidence guarantee. Single-cluster uncertainty is reported as unavailable. No p-value or model ranking is claimed.

## High-priority next milestones

1. Execute the real Moneo QA baseline across independent disposable workspaces and instrument true proposal lifecycle, user approvals and permission changes.
2. Integrate real model adapters and compare the same tasks using matched model/harness budgets: tool exposure, procedural skills, routing, context replay and memory. Record provider/model, version, latency, tokens and measured cost; do not infer unsupported metrics.
3. Build independently authored, access-controlled held-out scenarios and keep answer files outside the agent environment. A trusted external executable is not a security boundary; public fixtures remain development data.
4. Native voice instrumentation from a single shared monotonic clock: actual microphone, endpointing, playback, barge-in, canceled tool actions, language switches, noise and multi-turn financial correctness. Use the timeline grader as a first contract.
5. Expand real workflow policies, ambiguous receipts, historical corrections, multiple currencies, budgets, proactive opportunity ranking and expert-reviewed open-ended advice. Calibrate any LLM judge against blinded human ratings and keep safety and factual correctness separately visible.

No external benchmark results were reproduced in this update. All examples are original synthetic data and all current CI runs are reference controls, not actual product/model performance.
