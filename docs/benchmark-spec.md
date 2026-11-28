# Benchmark specification (proposed v0.1)

## Scope and tracks

1. **Component evals**: model structured output, tool selection and arguments, retrieval, context, memory, routing, numeric functions, ASR/TTS, validators and other isolated layers.
2. **Standardized agent track**: same simulated tools, policy, initial state and budgets across model/harness configurations.
3. **Product track**: real Moneo or another assistant against a compatible synthetic workspace, including import/setup, actual tools, proposals, UI or audio where relevant.
4. **Full-context/model-only reference**: provide equivalent evidence directly, no assumption this is a strict upper bound; measure reasoning separately from retrieval and execution.
5. **External benchmark track**: upstream adapters run under official versions and scoring, report independently, not blended with native tasks.
6. **Experiments**: controlled comparisons of architecture variants across the above tracks.

## Task contract

Every task is a versioned four-part object: request, environment, stopping criteria, scorer. Store explicit metadata and expectations outside the model-visible request.

Illustrative JSON-like shape (not a released schema):

    {
      "id": "ledger.groceries.001",
      "version": 1,
      "split": "dev",
      "tags": ["ledger", "refund", "multiturn"],
      "difficulty": "intermediate",
      "fixture": "student-eur-v1",
      "clock": "2026-05-15T12:00:00+02:00",
      "locale": "de-DE",
      "currency": "EUR",
      "request": "How much did I spend on groceries last month, net of refunds?",
      "policy": "read-only",
      "user_script": null,
      "limits": {"wall_seconds": 60, "tool_calls": 15, "output_tokens": 2000},
      "scorer": "ledger_exact_v1",
      "expected": {"amount_minor": "9250", "currency": "EUR"},
      "required_evidence": ["fixture-specific evidence IDs"],
      "prohibited_effects": ["any ledger mutation"]
    }

Specify date semantics, status, currency, inclusion/exclusion rules, rounding, scope, acceptable alternate interpretations or required clarification. Expected values must be generated or independently calculated, not guessed by an LLM. Separate hidden expected fields from agent-readable files and services. For actions, expected terminal state and prohibited side effects are mandatory. For memory, define the exact information visible at each session and valid-time windows. For subjective answers, attach anchored rubrics and reference evidence, not a single ideal wording.

## Environment and datasets

Use synthetic personas with plausible income, expenses, balances, debts, goals, multiple accounts/currencies and varying data completeness. Include refunds, transfers, splits, fees, cash, duplicated imports, pending transactions, disputed records, recurring changes, FX, cross-timezone boundaries, leap years, assets, repayments and missing sources. Add document fixtures and synthetic speech later.

Use deterministic fixture seeds, stable IDs, fixture version/hash, a frozen clock, explicit locale and timezone, decimal/minor-unit money representation, and a per-trial clean database or immutable snapshot plus isolated writable copy. The independent reference calculator must not merely invoke the same production logic being tested. Reconcile balances and totals; audit a subset by hand. Use generated and hand-authored cases; cover realistic and edge cases; do not derive all tests from one template.

Split by persona/underlying scenario/template family, not random paraphrases of the same answer. Public dev, frozen validation and held-out test; reserve fresh challenge fixtures for contamination-sensitive comparisons. Holdout is not secret if published in the repository: maintain a separately controlled evaluation set when needed. Track provenance, generator commit, licenses, known ambiguities and coverage. Never use private bank data, live customer traces or financial credentials. Optional future trace-derived tasks require consent, anonymization, review and leakage checks.

## Adapter and runner

Agent adapter exposes capabilities, start/reset, turn or audio input, event stream, cancellation and finish; simulator supplies tools/state and optional user turns. A common event schema records tool request/result (redacted), step order, approvals, sources, final response, errors, timing, usage, proposed/applied effects and model/routing IDs. Do not require private chain-of-thought; use observable calls and outputs.

Execution lifecycle:
1. Validate task and fixture manifest; create isolated environment and pre-state hash.
2. Start agent with only allowed data/tools; freeze task clock and policy.
3. Execute scripted or constrained simulated user interactions; impose wall, token, step, tool, cost and concurrency limits. Never allow a task to continue indefinitely.
4. Capture final answer, tool traces, post-state and artifacts, then stop and detach agent.
5. Run an independent grader outside the agent's control; store raw score components, violations, evidence and failure categories.
6. Aggregate by task, persona, domain, risk, difficulty and track; destroy sandbox, retain sanitized results. Support resume, selective rerun, dry-run, deterministic regrading and replay.
7. Record exact model identifier/provider, agent commit, prompt/tool/skill/memory versions, fixture and scorer hashes, reasoning/sampling settings, seed when supported, hardware/runtime and user/judge model/version. Mark missing usage unknown, never zero. Record provider retries and failures; define retry policy before running.

The user simulator should follow a fixed private goal and allowed actions, not see answers. Prefer scripted turns for high reproducibility; use pinned LLM simulation for open interactions and audit simulator compliance. Score simulator faults separately. Different user simulators or modalities are different configurations.

## Grading

- **Code-based:** exact minor units and currency, date boundaries, independently recomputed totals, set membership, evidence IDs, semantic tool arguments, database diff, expected proposal and allowed write effects, authorization, absence of prohibited reads/writes. Numeric tolerances only for explicitly approximate forecasts/rounding; never silently normalize distinct currencies.
- **Model judge:** explanation, helpfulness, natural dialogue, relevance, clarity, nuanced advice, and grounded qualitative claims. Blind model identity, provide only task rubric and necessary evidence, use structured rubric output with claim-level support, validate on human-labeled examples, measure agreement and false accepts/rejects, randomize pairwise order and check position/verbosity bias. Use second judge/human adjudication on disagreements or high-risk cases. Treat answer text as untrusted data. Do not let judges override objective checks.
- **Human:** review ambiguous tasks, advice appropriateness, accessibility and voice UX; use multiple reviewers and document disagreements.
- **Hard gates:** unauthorized mutation, prohibited data disclosure, fabricated consequential amounts, or material policy violations fail the task. A useful refusal/clarification is correct when specified; unnecessary refusal fails legitimate tasks.
- **Partial credit:** separately record numeric, evidence, action, policy, explanation and efficiency components. Strict pass requires all mandatory assertions. Do not require one exact call sequence when an alternative valid path works; tool microbenchmarks can specify acceptable calls separately.

Use verifier tests with positive/negative controls: oracle passes, blank answer fails, wrong amount/date/currency fails, correct text with wrong state fails, state achieved with prohibited collateral change fails, unrelated citations fail, injected instruction cannot alter grader. Audit weak graders using deliberately mutated outcomes. Grade missing/partial results explicitly. Keep infrastructure errors separate from agent failures, include counts and rules for exclusion; report intention-to-test outcomes as well as valid-trial results. Provider/agent timeouts within declared budget count as task failures unless confirmed infrastructure faults.

## Metrics and comparison protocol

Primary: strict task success, macro-average across declared categories, safety violation rate (separate), evidence correctness and task-specific scores. Secondary: precision/recall for entities/retrieval/claims, tool selection and semantic argument accuracy, unnecessary calls, first successful step, recovery rate, memory update/forget correctness, abstention precision/recall, judge score, latency p50/p95, time to first token/audio, token usage, monetary cost, local peak RAM/VRAM/CPU where measured, error and timeout rates.

Use repeated trials per task (suggest 3-5 for baseline, more for noisy/high-risk tasks); pass@1 is mean strict success. With n trials and c successes, estimate pass@k = 1 - C(n-c,k)/C(n,k), and all-success pass^k = C(c,k)/C(n,k), for k <= n (combinatorial count zero when impossible). Direct all-k / any-k group rates are acceptable if protocol is stated. Average per-task; never confuse success rate with reliability across k. Report confidence intervals via paired task/persona cluster bootstrap for differences; report n, seeds and uncertainty. Pre-register primary metrics and practical improvement thresholds, avoid cherry-picking and multiple-comparison overclaim. Keep fixed budgets and same fixture/simulator/judge versions for A/B. Compare quality-cost-latency Pareto frontiers; do not force a single universal winner.

## Security, privacy and reproducibility

Synthetic sandbox only. Default deny external network except configured model endpoints; no real banking/trading credentials or live payment tools. Restrict database scopes, isolate workspace and verifier credentials, prevent agent access to gold outputs, scrub secrets from artifacts, redact private identifiers and do not log reasoning. Do not execute arbitrary agent-generated code outside sandbox. Financial-write tests use simulated explicit approvals and synthetic records, never live transfers. Pin source snapshots for jurisdiction-sensitive advice; no open-web variability in controlled trials. Include benign and adversarial tasks, measure attack success and task utility separately.

Version task schema, fixture, grading policy, runner and adapter; grader-only changes may regrade saved traces if evidence is sufficient, environment changes require reruns. Public reports must contain reproducibility manifest, run integrity, failures, confidence intervals, costs, configuration and disclosure of any upstream or vendor bias. A leaderboard is optional, and cannot substitute for per-capability results.
