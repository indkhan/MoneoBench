# Research and prior art

Research snapshot: 2026-11-28. This is a synthesis of published course material, benchmark documentation and research papers. It is not an independent reproduction of their results. Pin upstream versions and verify licenses before importing code or datasets.

## 1. Stanford CS329Z: Engineering AI Agents

Source: [official syllabus](https://cs329z.stanford.edu/). Follow the topic titles rather than hard-coding lecture numbers, as schedules can change.

| Topic | What MoneoBench should adopt |
| --- | --- |
| Agent foundations and patterns | Evaluate actual tool-mediated behavior, not just text. Compare fixed workflows, adaptive tool loops, planning, reflection and orchestration. |
| LLMs for builders | Measure context length, structured output reliability, constrained decoding, reasoning budgets, latency and cost. |
| Retrieval and tool use | Test retrieval relevance, schema accuracy, argument semantics, tool discovery, error recovery and multi-hop evidence. |
| Harnesses and memory | Benchmark context selection, compaction, durable task state, memory retrieval, temporal updates, skills, deletion and recovery. |
| Multi-agent systems | Compare single-agent and delegated execution under matched budgets; evaluate communication, isolated context, conflicting findings and merge quality. |
| Agent optimization | Use traces and feedback for prompt/model optimization; isolate training, development and evaluation data. |
| Data quality | Build informative tasks, filter duplicates, audit annotations, use realistic synthetic data and inspect failures. |
| Evaluation fundamentals | Formalize each task as request, environment, stopping criteria and scorer. Choose realistic scaffolding and test robustness. |
| LLM-as-judge | Combine code, human and model graders; control biases; evaluate pointwise versus pairwise grading and repeatability. |
| Safety | Evaluate prompt injection, least privilege, private data exposure, sandboxing, confirmation and human oversight. |
| Software/proactive agents | Test outcomes in a real or faithful simulated environment; benchmark long-running tasks, recovery and useful proactive behavior. |

Evaluation lecture and Terminal-Bench guest session: [course syllabus](https://cs329z.stanford.edu/), [guest lecture](https://www.youtube.com/watch?v=7GW-9ug2nvw). The evaluation assignment itself calls for programmatic graders, at least one model judge, formal task definitions and error analysis.

## 2. Financial benchmarks — reuse good ideas

| Benchmark / reference | What it evaluates | Adopt or investigate |
| --- | --- | --- |
| [TreasuryBench](https://github.com/Treasury-Technologies-Inc/treasurybench) | Personal-finance assistant products and full-context model baselines on synthetic personas; its documented v0.1 has 81 tasks across 12 domains. | Reuse compatible persona patterns, broad financial planning and opportunity coverage, factual error caps, capture/regrade workflow, explicit product-vs-full-context lanes and run integrity reports. Review its MIT license and fixture provenance before importing. Its publisher also builds a product: independently validate tasks and scoring rather than accepting rankings as ground truth. |
| [FinanceBench](https://arxiv.org/abs/2311.11944) / [official project](https://www.patronus.ai/research/financebench) | Open-book QA over corporate financial material. | Evidence-grounded document questions, answer/source pairs, retrieval vs supplied-context comparisons. Adapt to statements and receipts; keep corporate QA as an auxiliary track rather than treating it as personal finance. |
| [FinQA](https://arxiv.org/abs/2109.00122), [ConvFinQA](https://arxiv.org/abs/2210.03849), [TAT-QA](https://arxiv.org/abs/2105.07624) | Financial numeric reasoning and conversational or mixed text/tabular questions. | Multi-step calculations, follow-ups, exact executable answers, hybrid evidence, realistic financial tables. Verify each dataset's terms before reuse. |
| [Finance Agent Benchmark](https://www.vals.ai/benchmarks/finance-agent) (candidate for further review) | Financial analyst/research workflows. | Investigate evidence aggregation and long-horizon research rubrics; do not equate analyst performance with personal-finance agent performance. |
| [Sierra τ-bench family](https://github.com/sierra-research/tau2-bench) | Simulated tool-user-agent interaction; newer releases include banking/knowledge and voice tracks. | State-based scoring, policy requirements, constrained user simulation, multi-turn coordination, reproducibility, banking retrieval and separate modality scores. |

TreasuryBench is particularly relevant. Borrow its useful task and persona design rather than trying to differentiate for its own sake. Test both exact ledger queries and broader personalized recommendations. For dynamic rules, programs, limits and advice, freeze jurisdiction/as-of dates, cite trusted primary sources and separate objective facts from recommendations. Avoid grading generic advice as sufficient when a task requires concrete evidence.

## 3. General agent, context and safety benchmarks

| Reference | Adopt |
| --- | --- |
| [Berkeley Function Calling Leaderboard (BFCL)](https://gorilla.cs.berkeley.edu/leaderboard), [paper](https://proceedings.mlr.press/v267/patil25a.html) | Correct tool selection, valid arguments, irrelevant-tool abstention, multi-turn and parallel calls. Validate semantic correctness, not simply serialized JSON equality. |
| [Terminal-Bench](https://github.com/harbor-framework/terminal-bench), [Harbor](https://github.com/harbor-framework/harbor) | Isolated task environments, independently run verifiers, oracle solutions, reproducible execution and anti-reward-hacking checks. |
| [SWE-bench](https://www.swebench.com/) | End-to-end task completion with regression checks. [Contamination audit](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/) reinforces need for fresh held-out tasks and grader audits. |
| [LongMemEval](https://proceedings.iclr.cc/paper_files/paper/2025/hash/d813d324dbf0598bbdc9c8e79740ed01-Abstract-Conference.html) | Extraction, multi-session reasoning, temporal reasoning, knowledge updates, abstention. |
| [LoCoMo](https://aclanthology.org/2024.acl-long.747/) | Long conversation QA, summarization, multi-session evidence and realistic distractors. |
| [RULER](https://arxiv.org/abs/2404.06654) | Vary context length and complexity systematically; test more than simple needle retrieval. |
| [AgentDojo](https://proceedings.neurips.cc/paper_files/paper/2024/hash/97091a5177d8dc64b1da8bf3e1f6fb54-Abstract-Datasets_and_Benchmarks_Track.html) | Pair clean tasks and adversarial tool-returned data; separately track attack success, legitimate task success and over-refusal. |
| [τ-Voice](https://proceedings.mlr.press/v306/ray26a.html) | Realistic audio, full-duplex interaction and verifiable task outcomes; compare text and voice on equivalent scenarios. |
| [DSPy GEPA](https://github.com/stanfordnlp/dspy/blob/main/docs/docs/api/optimizers/GEPA/overview.md) | Reflection-driven prompt optimization using evaluation feedback. Use development data only, compare with manual and unoptimized baselines, and track optimization cost. |

Potential additional adapters: general retrieval evaluation using relevance judgments and recall/nDCG; OCR/document extraction suites; ASR corpora for accented/noisy speech; model safety and privacy benchmarks. Do not claim these are integrated until a versioned adapter and validation run exist.

## 4. Evaluation tooling and methodology

- [Anthropic: Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents): curate representative tasks from real failures, distinguish capability and regression suites, inspect traces, validate graders and maintain evals continuously. Adapt its guidance rather than relying on a single aggregate metric.
- [Inspect AI](https://inspect.aisi.org.uk/): composable samples, solvers, tools, scorers, sandboxes and logs. Candidate reusable runner; prototype against a native Moneo adapter before deciding.
- [OpenAI agent evaluations](https://developers.openai.com/api/docs/guides/agent-evals): trace grading and datasets for workflow-level failure analysis; use the same concept with portable traces and avoid mandatory vendor lock-in.
- Harbor: consider for isolated service/DB environments and oracle verification if it simplifies reproducibility.
- Investigate existing assertion/observability tools (e.g. promptfoo, Langfuse) only after defining contracts. Use existing infrastructure where it meets privacy, reproducibility, adapter and scoring requirements.

## 5. Research practices to carry forward

Use realistic multi-persona workloads, independent gold answers and oracle runs, component probes plus end-to-end tasks, negative and adversarial examples, deterministic state verification, repeated trials, versioned manifests, blind judge calibration, paired ablations, uncertainty reporting and contamination-resistant held-out splits. Publish what was reused, modified, or newly authored, with attribution. A public benchmark is never automatically unbiased or complete.

No upstream numerical model rankings are copied into this project. Performance claims must come from controlled runs under the documented protocol.
