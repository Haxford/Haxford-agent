# Testing

haxo is tested with [Bun's built-in test runner](https://bun.sh/docs/cli/test). This page covers how the suite is organized, how to run part of it, and how to keep a test away from your own configuration.

## Running tests

From the repository root:

```bash
bun test                              # the whole suite
bun test tests/permission.test.ts     # one file
bun test -t "compound"                # tests whose name matches a regular expression
bun run typecheck                     # must pass before a change is complete
```

## How the suite is organized

| Location | Contents |
|---|---|
| `tests/*.test.ts` | One file per area: the agent loop, each tool, the permission engine, the TUI, sessions, configuration, extensions. |
| `tests/security-audit.test.ts`, `tests/security-audit-round2.test.ts` | One test per fixed security finding, written as the attack it prevents. [`SECURITY_AUDIT.md`](../../SECURITY_AUDIT.md) lists the findings. |
| `tests/fixtures/` | Fake MCP servers used by the MCP client tests. |
| `tests/helpers/ink.ts` | A deterministic Ink renderer for TUI tests. It sets the terminal width and height itself, so a TUI test does not depend on the terminal that runs it. |
| `src/budget/request.test.ts` | Tests placed next to the code they cover. This is the exception: the request-budget calculator is a prototype that lives outside the directories `AGENTS.md` assigns. |

## Keeping a test isolated

Tests read and write real files. Without isolation a test can read your skills, your extensions or your saved sessions, and a failing test can change them.

- **Set `HAXO_HOME` to a temporary directory** in any test that touches skills, extensions, themes, named agents or `init.md`. It moves the whole `~/.haxo` tree. Save the previous value, set it in `beforeEach`, and restore it in `afterEach`. `tests/agents.test.ts` shows the pattern.
- **Set `AGENT_SKILLS_HOME` when the test can see `~/.agents/skills`.** haxo also scans that directory for Agent Skills shared with other harnesses, so a machine with real skills installed leaks them into the test. `tests/extend.test.ts` and `tests/wiring.test.ts` set it alongside `HAXO_HOME`.
- **Set `HAXO_DATA_DIR` to a temporary directory** in any test that opens or resumes a session, so it does not list or change sessions saved for the current directory.
- **Inject the network.** Pass a fake provider or a custom `fetch` to the code under test. A test must not call a model provider.
- **Create project files in a temporary directory**, never in the repository.

## What a passing suite does not show

- **No live model is involved.** The suite checks the loop against scripted provider responses. It says nothing about the quality of a model's answers.
- **Context limits are defaults.** `src/agent/context.ts` returns a fixed limit for each provider and model family. A local model served through a custom endpoint may have a smaller window than the default.
- **Results are from one machine.** The full-suite counts quoted in project records, such as the 1002 tests in 44 files recorded on 2026-12-24, come from one run on one machine. They are a baseline for comparing later changes, not a guarantee.

## Type checking

`bun run typecheck` runs `tsc --noEmit` over the strict TypeScript configuration in `tsconfig.json`. `AGENTS.md` rule 3 lists the settings most likely to affect a change, including type-only imports and unchecked index access.
