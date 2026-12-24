# haxo

A terminal AI coding agent. One process, no daemon: it assembles the prompt, streams model output, runs tool calls in-process, and loops until the task is done. Sessions persist as append-only JSONL and resume without rewrite.

```
║ ║  haxo v0.1.0
╠═╣  /model choose · /sessions resume · /help keys
║ ║  esc interrupt · ctrl+c twice quit
```

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/Haxford/Haxo-Agent/main/install.sh | bash
```

Downloads the prebuilt binary for your platform (Linux x64/arm64 incl. musl, macOS Intel/Apple Silicon, `-baseline` builds for non-AVX2 x86-64), verifies the sha256 checksum, and installs to `~/.local/bin`. Re-run to upgrade; set `HAXO_VERSION=v0.1.0` to pin.

Or with npm (downloads the binary for your platform, no Bun needed): `npm i -g haxo`

Build from source instead: requires [Bun](https://bun.sh) ≥ 1.2.

```bash
git clone https://github.com/Haxford/Haxo-Agent.git && cd Haxo-Agent
bun install
bun run build            # compiles ./haxo and links it to ~/.local/bin
```

## Quickstart

Run `haxo` in a project directory. The first launch walks you through setup: pick a provider, save a key (or point at a local daemon), choose a model. The choice is remembered per project.

```bash
cd your-project
haxo                              # TUI; guided first run on a fresh machine
haxo "explain src/index.ts"       # start with an initial prompt
haxo -p "summarize the diff"      # print mode: answer and exit
haxo -c                           # resume the most recent session here
haxo -m ollama/llama3.3           # pick a model for this run
haxo update                       # self-update the prebuilt binary
```

Keys come from the environment (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, …), from `haxo`'s own config, or read-only from opencode's auth store. Ollama and llama.cpp need no key at all.

## Providers

| Provider | Auth | Notes |
|---|---|---|
| Anthropic, OpenAI, Moonshot, Z.ai | API key | env var or `/connect` |
| OpenRouter | API key | live model catalog with pricing and context limits |
| Codex | ChatGPT login | reuses the login token, no key |
| Ollama, llama.cpp | none | local daemons; readiness-probed, fully offline |

`haxo` never sends code anywhere except the provider you configured. Local-only providers keep every byte on your machine.

## What's inside

| | |
|---|---|
| **Tools** | read, write, edit, bash, glob, grep, webfetch, todo tracking, and a `task` subagent |
| **Modes** | `build` (writes), `plan` (read-only), `auto` (rule-based) — one keypress to switch |
| **Permissions** | every mutating tool call is judged by a rule engine and prompted: allow once, allow for the session, deny |
| **Sessions** | JSONL transcripts with compaction, resume (`-c`, `-r`), and fork |
| **Extensible** | skills, TypeScript extensions, and themes in `~/.haxo`; `/reload` picks up changes live |
| **Agents** | named per-project agents in `.haxo/agents/*.md` with their own model, mode, and tool allowlist |
| **Local-first** | Ollama and llama.cpp providers; nothing leaves the machine unless you choose a hosted provider |

## CLI

| Command | Effect |
|---|---|
| `haxo` | open the TUI |
| `haxo [prompt…]` | TUI with an initial prompt |
| `haxo -p [prompt…]` | print mode: run the prompt, print the answer, exit |
| `haxo -c` / `-r` | resume the latest session / pick one |
| `haxo --agent <name>` | run as a named agent |
| `haxo -m <provider/model>` | model for this run, e.g. `-m anthropic/claude-sonnet-5` |
| `haxo update` | check and install the latest release |

In the TUI: `/model` picker, `/connect` provider setup, `/sessions`, `/help`. Esc interrupts a run; ctrl+c twice quits.

## Configuration

Global config lives at `~/.config/haxo/haxo.json`; project overrides in `./haxo.json` and `./.haxo/settings.local.json` (gitignored by default). Full reference: [docs/configuration.md](docs/configuration.md), environment variables: [docs/environment-variables.md](docs/environment-variables.md).

## Documentation

| | |
|---|---|
| [Usage](docs/usage.md) | TUI keys, slash commands, modes |
| [Providers](docs/providers.md) | auth, local daemons, custom endpoints |
| [Configuration](docs/configuration.md) | config files, precedence, trust |
| [Permissions](docs/permissions.md) | the rule engine and prompts |
| [Extending](docs/extending.md) | skills, extensions, themes, agents |
| [Sessions](docs/sessions.md) · [Session format](docs/session-format.md) | resume, fork, JSONL layout |
| [Tools](docs/tools.md) · [Permissions](docs/permissions.md) | the tool set and its gates |
| [Architecture](docs/architecture.md) | how the loop fits together |
| [Troubleshooting](docs/troubleshooting.md) · [Security](docs/security.md) | when things go sideways |
| [Development](docs/development/testing.md) | running the tests |

## Status

v0.1.0 — early, fast-moving. The loop, providers, permissions, sessions, and extension surface are stable; expect renaming before 1.0.

## License

[MIT](LICENSE)
