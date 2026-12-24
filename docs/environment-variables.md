# Environment variables

Every environment variable haxo reads, grouped by purpose. haxo never requires a variable to be set — each has a fallback.

## Runtime

| Variable | Effect |
|---|---|
| `HAXO_MODEL` | Last fallback for the model spec (`provider/model`): used only when the CLI, the named agent, the project and [config](configuration.md) name none. There is no built-in default after it. See [model resolution](usage.md#model-resolution). |
| `HAXO_DATA_DIR` | Override the session data root. See [Sessions → storage layout](sessions.md#storage-layout). |
| `HAXO_HOME` | Move the `~/.haxo` tree (skills, extensions, themes, `init.md`, `EXTENDING.md`). Mainly for tests and dotfile setups. |
| `HAXO_THEME` | TUI theme name; wins over the `theme` config key. See [Extending → themes](extending.md#4-themes). |
| `HAXO_NO_SYNC=1` | Turn off synchronized terminal output (mode 2026) when a terminal mishandles it. Any value other than empty or `0` turns it off. |

Standard XDG variables are honored:

| Variable | Effect |
|---|---|
| `XDG_CONFIG_HOME` | Base for global config; defaults effect: `~/.config/haxo/haxo.json`. |
| `XDG_DATA_HOME` | Base for sessions/todos; defaults effect: `~/.local/share/haxo`. |

## Providers

API keys — see [Providers](providers.md) for the full auth precedence (config key → provider resolver → env var → opencode store):

| Variable | Provider |
|---|---|
| `ANTHROPIC_API_KEY` | `anthropic` |
| `OPENAI_API_KEY` | `openai` |
| `OPENROUTER_API_KEY` | `openrouter` |
| `OLLAMA_API_KEY` | `ollama` — optional; presence switches local-first ollama to the hosted service when no local host is pinned |
| `OLLAMA_HOST` | `ollama` — daemon endpoint, default `http://localhost:11434/v1` |
| `Z_AI_API_KEY` | `zai` |
| `MOONSHOT_API_KEY` | `moonshot` (alias `kimi`) |
| `OPENCODE_API_KEY` | `opencode` (opencode zen) |

Local llama.cpp servers are keyless; they take host and label settings instead:

| Variable | Provider |
|---|---|
| `LLAMACPP_HOST` | `llamacpp` — llama-server endpoint, default `http://localhost:8080` |
| `LLAMACPP_MODEL` | `llamacpp` — sets the label shown in place of `default` in the picker |

Credential-store overrides:

| Variable | Effect |
|---|---|
| `OPENCODE_AUTH_PATH` | Override the opencode auth store path (default `~/.local/share/opencode/auth.json`). Read-only access. |
| `CODEX_HOME` | Location of the codex auth file (default `~/.codex`; reads `auth.json` inside). |
| `CODEX_OAUTH_TOKEN_URL` | Override the codex OAuth token endpoint if it ever changes from the codex CLI's public value. |
| `CODEX_OAUTH_CLIENT_ID` | Override the codex OAuth client id likewise. |

## Installer

Only used by the one-line install script:

| Variable | Effect |
|---|---|
| `HAXO_VERSION=v0.1.0` | Install a specific release instead of the latest. |
| `HAXO_INSTALL_DIR=<dir>` | Install somewhere other than `~/.local/bin`. |
| `HAXO_NO_MODIFY_PATH=1` | Never touch your shell rc files. |
| `HAXO_FORCE=1` | Reinstall even if the current version is already present. |
| `HAXO_REPO=<owner/repo>` | Download releases from a different GitHub repository (default `Haxo/Haxo-agent`). |

## Next

- [Providers](providers.md) — auth precedence and per-provider setup.
- [Configuration](configuration.md) — the config files these variables interact with.
