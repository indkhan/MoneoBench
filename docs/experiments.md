# Experiment matrix: find the best way to build the agent

The purpose is to test every consequential design choice, not to presume that newer or more complicated approaches are better. This document defines hypotheses and comparisons, not benchmark results. Include a simple baseline in each experiment, isolate variables, then examine meaningful interactions. Use relevant component and end-to-end suites together.

| Layer | Variants to compare | Main measures / controls |
| --- | --- | --- |
| Model | frontier, mid-size, small local, quantized; model-only and identical tool scaffold | accuracy, reliability, cost, latency, peak memory; pin model, quantization, hardware |
| Inference | temperature, reasoning budgets, decoding constraints, structured outputs, single vs multiple samples | semantic schema success, task success, tokens, latency; same total budget where comparing efficiency |
| Context history | last-N, token window, full context, relevance-selected history, summary+recent, branch-aware compaction | task success by context length, reference resolution, evidence recall, stale leakage, tokens |
| Context composition | all owner data vs task-specific brief, eager vs lazy retrieval, ordering, compression, cached prefix | accuracy, privacy footprint, latency and cache hit, relevant fact retention |
| Retrieval | keyword, fuzzy, embeddings, hybrid, reranker, metadata/time filters, chunk sizes, top-k | recall, precision, nDCG/MRR, exact answer, retrieval cost; same corpus |
| Memory architecture | none, full transcripts, structured facts, RAG, tiered memory, temporal/graph memory, consolidation | recall, precision, multi-session success, temporal updates, abstain/forget, storage/cost |
| Memory writes | explicit-only vs inferred+confirmation, synchronous vs asynchronous, dedup/update strategies | false saves, missed saves, contradiction handling, voice latency, policy compliance |
| Tool exposure | all permitted tools, category shortlist, progressive discovery, dynamic schema loading | semantic call accuracy, no-tool accuracy, missed capabilities, overhead and success |
| Tool interface | terse vs detailed descriptions, examples, flat vs hierarchical schemas, specialized tools vs SQL/sandbox, typed errors | valid/semantic calls, completeness, security, retries, tokens |
| Skills | monolithic instructions vs on-demand modules, hand-authored vs verified reusable procedures | right skill, activation overhead, policy compliance, task success |
| Harness | fixed workflow, ReAct loop, plan/execute, reflection, bounded repair, durable workflows | strict outcomes, retries, cancellation, resumability, tool budget, latency |
| Routing | fixed per task, rules, learned difficulty router, confidence/evidence escalation, fallback on verified errors | quality-cost-latency frontier, routing precision, escalation rate, failure recovery |
| Multi-agent | single agent, serial specialists, parallel independent workers, orchestrator-worker, verifier worker | same budget, quality, wall time, communication tokens, merge errors, duplicate work |
| Verification | none, deterministic claim/evidence checks, structured answer, selective judge, repair loop, human review | hallucinations, false rejection, repair gain, safety, added latency |
| Prompt optimization | manual baseline, few-shot, DSPy/GEPA, other search/reflection methods | held-out task success and regressions; record optimization tokens/cost; no test leakage |
| Learning | zero/few-shot, SFT, preference/RL only if baseline plateau and data/licenses justify | training cost, generalization, safety, data leakage; held-out scenario families |
| Proactive agent | threshold rules, model ranking, hybrid; alert grouping and frequency | precision/recall, timeliness, annoyance, duplicates, opt-out |
| Speech input | local vs cloud STT, models, noise/accents, endpointing, language detection | WER/CER plus amount/entity accuracy, end-to-end task success, latency, resource use |
| Speech output | local/cloud TTS, streaming, voices, prosody, interruption handling | intelligibility, amount fidelity, first-audio latency, human ratings, false interruption |
| Full voice architecture | speech-to-text pipeline vs native audio model, delegation and streaming choices | matched text/audio tasks, correct state, barge-in, completion, latency, cost |
| Documents | OCR/parsers, chunking, retrieval, multimodal models | field and source accuracy, table fidelity, latency and privacy |
| Security | always-on policy, runtime scopes, data labeling, tool filtering, sandbox and confirmation variants | clean success + attack success, over-refusal, unauthorized effect count; never remove production enforcement |
| System performance | concurrency, batching, caching, parallel tools, retry/backoff, offline mode | p50/p95/p99, throughput, errors, RAM/VRAM, cache hits, data freshness |

## Experiment protocol

1. Write a hypothesis, primary endpoint, expected trade-off, fixed configuration, variants and safety constraints before running.
2. Run deterministic controls and oracle. Use paired tasks, identical fixtures and matching seeds where supported. Change one variable first; then selected factorial comparisons (e.g., small model × tool discovery × context budget).
3. Record repeated trials and traces. Report confidence intervals, failure categories, costs and resource metrics by capability. Account for multiple comparisons. Use development set for tuning, validation for selection, held-out for final confirmation.
4. Examine regressions and real task examples, including ambiguous, adversarial and difficult cases. Use no-LLM and oracle baselines to diagnose bottlenecks.
5. Select by declared task/risk requirements and Pareto trade-offs, not leaderboard rank alone. Safety and exact financial correctness are constraints. Publish negative and inconclusive results.

### Example: tool discovery

Hypothesis: progressive discovery reduces input tokens and wrong calls without losing task coverage. Baselines: all permitted tools and curated shortlist; variant: shortlist plus discovery with permission-preserving expansion. Same model, prompt policy, fixtures, tool implementations and budgets. Include irrelevant-tool questions, ambiguous requests, cross-domain tasks and dynamic investment tools. Compare strict task success, correct semantic calls, missed tools, time/cost, unauthorized access and recovery. Require no safety regression and quantify accuracy/efficiency uncertainty. If routing overhead exceeds token savings, do not ship solely because tool prompts got shorter.

### Example: context engineering

Compare current nine-turn replay to token-budgeted branch-aware history, summary+recent and relevant older turns. Cross with owner brief selection and memory retrieval on/off. Test short, long, misleading and corrected histories; avoid changing tool permissions. Measure correct scope/entity/date, unnecessary data exposure and input tokens. Check that summaries do not turn stale inferences into facts.

### Example: multi-agent

Compare current structured workflow and single agent against isolated parallel sub-investigations for tasks whose evidence can genuinely be split. Equal model/tool budget and same deterministic financial engine. Verify final merged claims and absence of duplicate proposals. Report latency, coordination overhead and accuracy; if single agent wins for simple tasks, preserve it.

### Example: voice

Run the same intent as text, clean audio, noisy audio and interrupted audio. Keep the backend and fixture constant; separately measure ASR slots (amount, currency, merchant, date), final task state, clarification quality and latency. Measure actual end-to-end elapsed time, not only model generation speed. Never grade natural-sounding incorrect amounts as successful.

## Experiment records

Each report should contain a manifest, hypothesis, variants, baseline commit, dataset/split, grader version, model/provider IDs, full config, hardware, trial count, score distributions, paired differences/intervals, privacy/safety failures, latency/cost, representative traces and decision. No unmeasured claims. Keep machine-readable JSON results and a Markdown summary; version experiment manifests in git, keep bulky sanitized runs out of source control or publish as release artifacts.
