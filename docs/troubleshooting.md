# Troubleshooting

Each entry gives a symptom, its cause and where the fix is described.

## Startup and the terminal

**haxo exits with code 2 and a hint when its output is piped.**
Interactive mode needs a terminal. Use print mode with `-p` for scripts and pipes. See [print mode](usage.md#print-mode).

**The screen tears or shows stray characters while the model streams.**
haxo brackets each frame with terminal mode 2026. A terminal that mishandles the mode can be told to skip it with `HAXO_NO_SYNC=1`. Output that is not a terminal, and `TERM=dumb`, never use it. See [environment variables](environment-variables.md).

**The installer leaves a binary that fails with `not found` or `SIGILL`.**
The installer selects a build by probing the CPU. On Alpine or an x86-64 CPU without AVX2 it installs a musl or `-baseline` build. If no release build matches, build from source. See [getting started](getting-started.md).

**An unknown slash command opens the help panel.**
The built-in commands are listed in the [command reference](commands.md). An extension can add more.

**`--mode` with another value changes nothing.**
`--mode` accepts `build`, `auto` and `plan` and keeps the default for any other value. In the TUI, `/mode` with an invalid value shows a notice that lists the valid ones.

## Providers and credentials

**A provider's models are greyed out with "needs setup".**
haxo has no credential for that provider. Run `/connect`, or set the provider's environment variable. See [auth precedence](providers.md#auth-precedence).

**A request fails with a missing-key error.**
haxo looked in the config key, the provider's own resolver, the environment variable and the opencode auth store, and found none. See [auth precedence](providers.md#auth-precedence).

**The `codex` provider returns 401.**
The stored login token was rejected. Run `codex login`. haxo refreshes an expired token when a refresh token is present. See [Codex](providers.md#codex-chatgpt-login).

**A key fails with a quota or billing error and is not retried.**
Quota and billing errors fail without a retry because they cannot succeed until the account is topped up. See [retry](sessions.md#tools-retry-and-the-loop).

**Ollama or llama.cpp models stay greyed out.**
Check that the server is running and that `OLLAMA_HOST` or `LLAMACPP_HOST` is correct. Each probe times out after 1.5 seconds. Haxo caches the result for 30 seconds. If you just started the server, wait for the cache to expire and reopen `/model`. A llama-server that is still loading its model answers `/health` with 503 and counts as unavailable until loading finishes. See [Ollama](providers.md#ollama-local-vs-cloud) and [llama.cpp](providers.md#llamacpp-llama-server).

## Permissions

**Print mode refuses a tool that works in the TUI.**
Print mode has no dialog, so any action that would prompt is denied. Allow the action with an explicit `allow` rule, or run with `--mode auto`. See [print mode](usage.md#print-mode).

**A command asks for approval every time.**
Answer `l` to store an `allow` rule for the matched pattern in `.haxo/settings.local.json`. A denial is never stored. A compound command asks again when any part has no rule. See [always-allow persistence](permissions.md#always-allow-persistence).

**A read-only command is refused in `plan` mode.**
`plan` mode allows only commands it positively recognizes as read-only. A command with shell-control characters is never classed as read-only. See the [read-only allowlist](permissions.md#read-only-bash-allowlist).

## Sessions

**`/sessions` does not list a session.**
Sessions are stored per working directory. A session started in another directory does not appear. `HAXO_DATA_DIR` changes where sessions are stored. See [storage layout](sessions.md#storage-layout).

**A resumed session is missing its title or timestamp.**
The transcript still loads when the metadata file is missing or corrupt. Only the picker's title and time are lost. See [metadata file](session-format.md#metadata-file).

## Context and local models

**A local model fails with a context-length error, or the conversation is compacted too early.**
haxo reads the context limit from a fixed table: 32,000 tokens for Ollama and 200,000 for unknown models and gateways. A model served with a different window is not detected. Explicit per-endpoint limits are not available in configuration. See [context windows](providers.md#context-windows) and [compaction](sessions.md#compaction).
