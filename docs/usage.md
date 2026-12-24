# Using haxo

This page covers the CLI, interactive mode, context files, and non-interactive use. For what you see on screen during a first run, see [Getting started](getting-started.md).

## CLI reference

```
haxo [prompt...]          Start a session, optionally with an initial prompt
haxo -c                   Resume the most recent session for this directory
haxo -s <session-id>      Resume a specific session
haxo -p "<prompt>"        Print mode: non-interactive, streams to stdout
haxo update               Check and install the latest prebuilt binary

Options:
  -m, --model <spec>         provider/model (default: last used for this project, else config)
      --agent <name>         Named agent from .haxo/agents/ or ~/.haxo/agents/
      --mode <mode>          build | auto | plan  (default: build)
  -p, --print                Non-interactive print mode
  -c, --continue             Resume latest session
  -s, --session <id>         Resume session by id
  -h, --help                 Show help
```

Notes:

- Everything that is not a recognized flag becomes the initial prompt (words are joined with spaces). `haxo explain the build system` works without quotes.
- `--mode` accepts only `build`, `auto`, or `plan`; anything else silently keeps the default. See [Permissions](permissions.md) for what each mode allows.
- Interactive mode requires a TTY. Piping stdout without `-p` exits with code 2 and a hint to use print mode.

## Model resolution

The active model is resolved in this order, first match wins:

1. `-m` / `--model` on the command line (per-run override).
2. The named agent's own `model` field, when `--agent` selects an agent that names one.
3. The project's saved model in `.haxo/state.json` — written when you pick a model in the `/model` picker, so your choice survives restarts.
4. The `model` field in global [config](configuration.md).
5. `HAXO_MODEL` in the environment.

There is no built-in default. When nothing in this chain names a model, print mode exits with code 2 and a message saying so; the TUI starts anyway — the status bar reads "no model" and the first prompt opens the model picker, whose choice is remembered per project. Pass `-m` explicitly in scripts that must not pick up the project's saved model.

See [Providers](providers.md) for the spec format and every built-in provider.

## Interactive mode

The TUI has three regions:

- **Transcript** — finalized messages render once; only the streaming tail re-renders.
- **Composer** — colored by permission mode: cyan for `build`, green for `auto`, magenta for `plan`. The left rail always shows which mode you are in.
- **Status bar** — mode, model, and context-window percentage.

Key behaviors:

- **Enter** sends, or selects from the slash popup: the six read-only menu commands (`/help`, `/model`, `/sessions`, `/connect`, `/skills`, `/agents`) open directly from the popup; anything else is only completed, and a second `Enter` runs it.
- **Esc** denies a pending permission request, backs the model picker out one level, closes any open overlay, and only then aborts a running turn — see the precedence rules in [Commands](commands.md#keybindings).
- **Tab** completes a suggestion without running it, or cycles permission mode when the composer is empty and idle.
- Prompt history is available with `↑`/`↓` in the composer.
- Slash commands autocomplete from `/` — see [Commands](commands.md).

The first prompt of a session also names it: the title is set from the first 60 characters unless you resumed a titled session.

## Context files

At startup haxo concatenates up to three standing-context files, in this order, and prepends them to every session:

| Order | File | Scope |
|---|---|---|
| 1 | `~/.haxo/init.md` | Every project — how you work. |
| 2 | `AGENTS.md` in the current working directory | This repository — the shared convention contract. |
| 3 | `.haxocontext` in the current working directory | This checkout — local notes you would not commit. |

Each file is plain Markdown without frontmatter and enters the system prompt verbatim — coding conventions, test commands, things to avoid. Missing, empty and unreadable files are skipped silently. There is no parent-directory search: if you start haxo in `packages/app`, haxo reads `packages/app/AGENTS.md`, not the repo root's.

`~/.haxo` can be moved with `HAXO_HOME` — see [Environment variables](environment-variables.md). The full guide, with examples and the reasoning behind the order, is [Extending → standing context](extending.md#1-standing-context).

A minimal `AGENTS.md`:

```markdown
# Project instructions

- Run `bun run typecheck` after code changes.
- Never edit src/generated/**.
- Keep answers short; show diffs instead of full files.
```

Changes to `AGENTS.md` apply to the next process start, not the running session.

## Print mode

For scripts and pipes:

```bash
haxo -p "summarize the entrypoint" | tee summary.txt
cat error.log | haxo -p "what failed here?"
haxo -p --mode auto "run bun test and report failures"
```

Behavior:

- Assistant text streams to **stdout**; tool status lines (`[tool:bash] completed`) and notices/errors go to **stderr**.
- Gated actions are denied — there is no UI to ask. Explicit `allow` rules still run, so you can pre-approve specific commands via [config](configuration.md); or use `--mode auto` to allow everything not explicitly denied.
- Exit code is `0` normally, `1` when the loop ended with an error, `2` for usage errors (no prompt, no TTY).
- A session file is written like any other run, so `haxo -c` afterwards picks up where the script left off.

## Common tasks

### Pick a model

```bash
haxo -m anthropic/claude-sonnet-5
```

or press `/model` inside the TUI to browse the curated lists plus the live OpenRouter catalog with pricing. Providers without credentials are greyed out; `/connect` fixes that without leaving the picker flow — see [Providers](providers.md#connect).

### Approve fewer prompts

Answer `l` (always allow) at a permission prompt — the derived rule persists to `.haxo/settings.local.json`. For wholesale trust, configure [`permission.trust`](permissions.md#scoped-trust) or run `--mode auto`.

### Work read-only

`haxo --mode plan` denies all writes and restricts bash to a [read-only allowlist](permissions.md#read-only-bash-allowlist). Subagents inherit the mode.

### Continue later

Sessions are saved automatically — see [Sessions](sessions.md) for resume, fork, and compaction.

## Next steps

- [Tools](tools.md) — what each tool can do, its caps, and defaults.
- [Permissions](permissions.md) — modes, rules, and trust scopes.
- [Configuration](configuration.md) — the full config schema.
- [Environment variables](environment-variables.md) — everything haxo reads from the environment.
