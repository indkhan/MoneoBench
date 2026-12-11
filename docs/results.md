# Reference runs

These are development results on public synthetic data. Every row specifies which runner or model produced it. The control tracks use deterministic reference implementations.

| Run | Result | What it covers |
|---|---:|---|
| Offline oracle, two attempts for every agent task | 472 of 472 passed | Tool simulation, expected outputs and scoring |
| Deliberately wrong control | 0 of 236 passed | Rejection of wrong outputs and unauthorized calls |
| Bundled JSONL agent, all tools and progressive discovery | 18 of 18 passed in each configuration | External-agent protocol and paired comparison |
| Multi-turn workflow control | 8 of 8 passed | Follow-ups, corrections and approval state |
| Robustness control | 144 of 144 passed | Six variants of 24 base cases |
| Opportunity and voice-event controls | 10 of 10 and 6 of 6 passed | Detection, abstention and event-trace scoring |
| Native Moneo QA mock, before and after workspace reset | 23 of 23 requests completed in each run | Pinned Moneo server, synthetic seed, QA auth, chat streams, usage and stable checked state |

The QA mock returns a fixed reply. It scored 0 of 23 on the financial task rubric and generated no tool calls. The native smoke exit status reflects request completion and the financial state check.

## Finance 24 and Challenge 6

Finance 24 covers ledger rules, planning, evidence and safety, and six compound cases. The new cases require actions such as reading three transaction pages, matching a receipt across currency and posting status, recovering from a failed read, or making a pending-only proposal.

| Model and runtime | Finance 24 | Compound cases |
|---|---:|---:|
| GPT-6.2 Sol via Codex | 18 of 24 | 5 of 6 |
| GPT-6 Luna via Codex | 17 of 24 | 4 of 6 |
| Muse Ember 1.1 via OpenRouter Free | — | 5 of 6 |

The Codex results reuse the recorded tool traces. The grader was corrected to accept equivalent finance-aggregate tool names when the arguments match. Ember ran the six compound cases directly through the OpenRouter action adapter. It gathered the required tool evidence on all six and missed the exact answer on the balance recovery case. These are single-attempt, synthetic workloads. The dashboard identifies the runtime for each result.

## Free model routes

Evidence Replay 6 supplied the same six cases and their observed tool results in one request per named zero-price OpenRouter model. On December 10, all 11 listed routes were attempted. Muse Ember 1.1 scored 5 of 6 and Nemotron 3.5 Super VL scored 4 of 6. Nine routes returned no scorable reply due to rate limits, timeouts, empty responses, or provider errors. An Ember repeat launched from the dashboard scored 6 of 6. OpenCode's Muse Ember route reported a free-usage limit. [OpenRouter free model catalog](https://openrouter.ai/collections/free-models), [OpenCode model catalog](https://opencode.ai/docs/console/models/)

## Earlier Codex smoke check

The dashboard ran GPT-6 Luna, GPT-6.2 Sol, GPT-6.1 Terra, and GPT-6.2 Astra sequentially on the same March student net cash-flow task. Luna, Sol, and Terra passed. Astra returned an answer that failed the exact-match check. A previous Luna attempt also failed, so the single-task result is a smoke check for the runtime and scoring.

The shareable reports record Codex input, cached input, and output tokens. The dashboard converts them to Standard API-equivalent estimates, including $0.0029 for the saved Luna batch trial. These estimates use token prices rather than Codex account charges. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

## Local model comparison on the simulator

Both Q4_K_M models received the same six March student ledger tasks with all simulator tools visible. The run requested thinking off, an 8192-token context, a 256-output-token cap per model call, and a 16-tool-call budget per trial. Each model attempted each task once.

| Model | Passed | Relevant tool evidence | Request errors | Tool calls |
|---|---:|---:|---:|---:|
| Nanbeige4.3-3B | 1 of 6 | 6 of 6 | 1 | 28 |
| Qwen3 4B | 0 of 6 | 0 of 6 | 0 | 0 |

Nanbeige passed the net cash-flow task. It hit the tool budget while investigating spending. The paired comparison found one pass improvement and one tool-budget safety regression. These results cover a single public profile and one attempt per task.

## Native local-inference diagnostic

The Qwen3 4B Q4_K_M run through the pinned Moneo build was configured for 23 student tasks. Moneo reached its internal three-minute deadline on the first task in the initial 32K-context configuration. With the Ollama relay set to temperature zero, thinking disabled, and a 384-token response cap, two requests completed. Both failed the financial rubric, and the runner halted after detecting a state change during the second trial. The disposable QA database contained six pending recurring-edit proposals. This result identifies a failure for the tested configuration and leaves 21 native tasks unmeasured.

The diagnostic ran on Ollama 0.40.21 with an RTX 3050 6 GB laptop GPU, a 32768-token context, and a `q8_0` KV cache. The Ollama model digest was `359d7dd4bcdab3d86b87d73ac27966f4dbb9f5efdfcc75d34a8764a09474fae7`.

The Nanbeige4.3-3B Q4_K_M native diagnostic planned two tasks with the same Ollama context and response cap. The first request completed a `finance_investigate` tool call and ended with a Moneo 502 result after about 181 seconds. The runner stopped before the second task. The model digest was `91f000a282ff5812c4bd84d10805f08a2f6f847174e0606364801522cbe846dd`. [Official Nanbeige GGUF releases](https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF)

## Interpretation

The oracle and JSONL example have access to standardized synthetic tools. Native trials run in Moneo with its own tools and policies. Report each track and workload with its own denominator. The 23 native student tasks share one financial profile, so their outcomes cannot estimate variation across households.

Use the [product protocol](product-evaluation.md) to reproduce the native runs and generate a shareable JSON summary. The [expanded guide](expanded-benchmark.md) covers the other tracks.
