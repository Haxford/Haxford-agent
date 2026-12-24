# ADR H0 · Runtime, provider and orchestration boundaries

Accepted for the first development series, 24 December 2026. Revisit before a provider migration. Baseline 87acb09295ea916908c0dedff0e535e9733aecef, Haxford 0.5.0. Companion files live under sibling coordination/evaluations.

## Decision

Keep Bun for the CLI, build and test runner. Keep the locked Vercel AI SDK 5 for production while introducing a narrow provider port. Keep budgeting independent of SDK and runtime globals. Use host-owned supervision with one explicit worker initially. No dependency, config, session or public event changes in this decision.

The [Bun compiler](https://bun.com/docs/compiler) already produces a runnable CLI. [Node](https://nodejs.org/en/about/previous-releases) offers an LTS lifecycle and [single executable builds](https://nodejs.org/api/single-executable-applications.html). It is a viable adapter and library target. On this checkout Node 26.15.1 running src/index.ts --help directly exited 1 at app.tsx (unknown extension, 0.302 s). Bun source and compiled help exited 0 (0.099 and 1.384 s, one run each). A Node port needs TSX bundling and substitutes for native facilities. At baseline 24 source files matched Bun globals or bun: imports. No Node bundle, SEA or cross-platform CLI test was performed.

## Measured provider comparison

Same injected fetch, fragmented JSON tool arguments, one tool and two assistant responses, repeat with a string tool failure, then cancel after the first delta. No usage in SSE. All variants passed ordered text, exactly one execution, correct tool result id and contents, and abort without continuation under Bun 1.5.0, Node 26.15.1 and the Bun executable. The probes exercise SDKs directly, outside the Haxford loop and permission system.

| SDK and OpenAI adapter | Installed KiB | Bun / Node / Bun executable median ms | Executable bytes | Missing input per step |
|---|---:|---:|---:|---|
| ai 5.0.242 / 2.0.118 | 17,968 | 43.65 / 116.24 / 30.74 | 139958994 | unknown |
| ai 5.0.303 / 2.0.146 | 18,664 | 42.37 / 125.10 / 29.49 | 139992018 | unknown |
| ai 7.1.20 / 4.0.144 | 37,784 | 57.86 / 143.84 / 45.78 | 140569938 | unknown |
| Pi agent-core + pi-ai 1.11.0 | 110,184 | 49.82 / 133.65 / 33.95 | 140025042 | zero |

Six warm filesystem process launches per cell after smoke, rotating order within each candidate. Timings include imports and all three mocks. Installed directory sizes include transitive packages, exclude the CLI and reflect this filesystem. Executables include Bun. Raw samples in adapters/observed.json. The small same-major difference does not justify selecting by speed. No inference, TTFT, quality, RSS or real model throughput conclusions follow. Registry history showed Pi 1.11.0 and ai 5.0.303 published Dec 21 and ai 7.1.20 Dec 23. Publication activity alone gives no support guarantee.

* [Vercel streamText](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text) already supplies fullStream and an abort signal. Keep existing provider resolution, retries and AgentEvent mapping. Trial the compatible patch first in a disposable full checkout, including Anthropic and Codex fixtures. The [newer agent abstraction](https://ai-sdk.dev/docs/agents/overview) adds a second possible loop owner. Defer the major migration until it solves a measured issue and passes transcript and provider replay.
* [Pi Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent) offers transformContext, message_update and tool_execution events. Tested its actual Agent with pi-ai openai-completions. The [coding SDK](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/sdk.md) also owns session, extensions and compaction. That layer was reviewed only. Replacing the host would require mapping message identities, gating tools before execution, avoiding duplicate retries and preserving resume semantics. Pi remains a candidate for a local adapter if a real endpoint shows better compatibility. A zero without usage provenance is ambiguous.
* [LangGraph JS](https://docs.langchain.com/oss/javascript/langgraph/overview) offers durable graphs and interrupts. Reconsider if multi-worker recovery cannot be handled with a single writer. [Mastra](https://mastra.ai/docs/workflows/suspend-and-resume) supports suspend/resume, useful for long workflows but adds workflow state and persistence integration. [OpenAI Agents JS](https://openai.github.io/openai-agents-js/guides/running-agents/) offers a runner with handoffs and approvals. Local endpoint fidelity, tracing policy and host denial semantics need proof. These three were documentation reviews only. None supplies evidence for replacing the CLI or reducing local prompt size.

## Implementation gates

1. src/agent/context.ts gives local/test 200000, ollama/test 32000 and openai/gpt-5 128000 under Bun. Treat them as inferred. In loop.ts:518 previous usage can hide fresh results. Lines 326 and 689 send summaries and primary requests without explicit output reserve. Compaction failure can continue oversized. Price the assembled system, actual serialized schemas, current request, history, skills, memory, framing and active calls before **each** send. Bound summary requests independently.
2. The agent owner should integrate the calculator in a reversible second patch. Capture pre/post payloads, preserve a complete active exchange, recheck reductions, signal dropped evidence, bound retries and stop on no progress. Propose explicit per-endpoint window/reserve in a separately reviewed config change. Keep src/types frozen. Keep string errors, truncation notices and the existing permission engine. No silent cloud fallback for local-only work, including summaries and lookups.
3. Adapt provider output to text/tool deltas with stable IDs, abort, failure and optional usage. Preserve unknowns before loop.ts:171 converts them to zero. Count each child call once, never add task.ts metadata again. Preserve child deny-on-ask and mode clamp. Keep print and Ink on the same events. Capture legacy append-only JSONL resume/fork/compaction fixtures before any session work.
4. prompt.ts:62 already lists descriptions and paths lazily. Compare the unchanged index, deterministic shortlist and manual load on paired fixtures. Do not assume all bodies were previously sent. Reopen runtime choice on real local pass rate, latency, memory or portability evidence. Rollback of this ADR changes no code.
