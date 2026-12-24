# Providers

haxo resolves models through nine built-in providers. A model is always referenced as a `"provider/model"` spec — the spec splits on the **first** slash, so model ids may themselves contain slashes (e.g. `openrouter/anthropic/claude-sonnet-5`). There is no built-in default: which model runs is decided by [model resolution](usage.md#model-resolution), and `HAXO_MODEL` is only the last fallback.

## Built-in providers

| Provider | Env key | Base URL | Wire protocol |
|---|---|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` | — | Anthropic Messages |
| `openai` | `OPENAI_API_KEY` | — | OpenAI Responses |
| `openrouter` | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | OpenAI chat |
| `ollama` | `OLLAMA_API_KEY` (optional), `OLLAMA_HOST` | `http://localhost:11434/v1` (default) | OpenAI chat |
| `llamacpp` | — (keyless), `LLAMACPP_HOST` | `http://localhost:8080/v1` (default) | OpenAI chat |
| `zai` | `Z_AI_API_KEY` | `https://api.z.ai/api/paas/v4` | OpenAI chat |
| `moonshot` | `MOONSHOT_API_KEY` | `https://api.moonshot.ai/v1` | OpenAI chat |
| `opencode` | `OPENCODE_API_KEY` | `https://opencode.ai/zen/v1` | OpenAI chat |
| `codex` | — (reads `~/.codex/auth.json`) | `https://chatgpt.com/backend-api/codex` | OpenAI Responses |

`kimi` is an alias for `moonshot` — `kimi/kimi-k2` resolves identically.

## Auth precedence

For any provider, credentials are tried in this order (first non-empty wins):

1. `providers.<name>.apiKey` in [config](configuration.md).
2. The provider's own resolver (codex login file, ollama's local daemon).
3. The provider's env key (e.g. `ANTHROPIC_API_KEY`).
4. opencode's auth store at `~/.local/share/opencode/auth.json` (read-only, `{type:"api",key}` entries only — `oauth` entries are ignored because haxo cannot refresh them). Override the path with `OPENCODE_AUTH_PATH`.

### Security note

Prefer the environment or opencode's auth store over writing keys into `haxo.json`. A project-config `apiKey` ships the secret into the repo if you commit it. If you must use a config key (e.g. for a custom gateway), add `haxo.json` to `.gitignore` or scope the key under `providers` only.

## Ollama: local vs cloud

Ollama is local-first — no key is needed against a local daemon at `http://localhost:11434`. Set `OLLAMA_HOST` to point elsewhere. When `OLLAMA_API_KEY` is set and no local host is pinned (or the host contains `ollama.com`), haxo targets the hosted service at `https://ollama.com/v1` instead.

Availability is **probed live** (a `GET /api/tags` with a 1.5s timeout, cached 30s): the `/model` picker truthfully reports whether the daemon is up. An unreachable host is a normal outcome, not an error — the picker greys out its models until the daemon returns.

## llama.cpp (llama-server)

The `llamacpp` provider talks to llama-server at `http://localhost:8080/v1` by default; `LLAMACPP_HOST` overrides it, and a scheme is added when the value has none. It is keyless, like a local Ollama daemon.

llama-server serves whichever model was loaded at startup and ignores the model field, so the picker lists one entry, `default`. `LLAMACPP_MODEL` renames that entry to match the loaded model.

Readiness is probed live against llama-server's `/health` with a 1.5 s timeout: `200` means the model is loaded; `503` means it is still warming up and counts as unavailable, like an unreachable host. `/connect` verification for `llamacpp` is the same probe — there is no key to check.

## Codex (ChatGPT login)

The `codex` provider reuses a ChatGPT login performed by the `codex` CLI. haxo reads `$CODEX_HOME/auth.json`, falling back to `~/.codex/auth.json`. It extracts `tokens.access_token` and `tokens.account_id` and sends them as a bearer token plus a `chatgpt-account-id` header.

**Token refresh is automatic.** When the stored `access_token` is expired (or within 60s of it) and `tokens.refresh_token` is present, haxo performs the OAuth refresh exchange and merge-writes the result back into `auth.json` — preserving fields it does not model, and `chmod 600` on the file. Expiry is read from `tokens.expires_at` if present, otherwise from the access token's own JWT `exp` claim; a token with no discoverable expiry is never refreshed. Concurrent refreshes of the same file share one exchange.

A refresh that fails changes nothing: the stored token is used as-is, the provider returns 401 as before, and `codex login` still fixes it. `resolveModel` is synchronous, so it returns the stored token immediately and refreshes in the background — the *next* turn's resolution picks up the rotated token. Await `ensureCodexAuth()` instead where a refresh must complete first.

The token endpoint and client id default to the public values the `codex` CLI uses; override them with `CODEX_OAUTH_TOKEN_URL` and `CODEX_OAUTH_CLIENT_ID` if they ever change.

## /connect

Pick a provider, enter its key and optionally supply a trusted base URL. The dialog masks the key. **The current TUI saves credentials without a live key check.** The connected hint confirms local setup. A mistyped key can still fail on the first request.

Haxo saves the credential in the global config and updates the provider list. Connecting OpenRouter also refreshes the model catalog.

### Optional verification

The provider library supports the following checks. The TUI does not currently pass the verifier to the dialog.

| Provider | Verification request | Auth header |
|---|---|---|
| `anthropic` | `GET https://api.anthropic.com/v1/models` | `x-api-key` + `anthropic-version: 2023-06-01` |
| `openai` | `GET https://api.openai.com/v1/models` | `Authorization: Bearer` |
| `openrouter` | `GET https://openrouter.ai/api/v1/key` | `Authorization: Bearer` |
| `zai` | `GET https://api.z.ai/api/paas/v4/models` | `Authorization: Bearer` |
| `moonshot` | `GET https://api.moonshot.ai/v1/models` | `Authorization: Bearer` |
| `opencode` | `GET https://opencode.ai/zen/v1/models` | `Authorization: Bearer` |
| `ollama` | `GET <host>/api/tags` (reachability, no key) | — |
| `llamacpp` | `GET <host>/health` (readiness, no key) | — |
| `codex` | none — trusted as-is | — |

OpenRouter uses its key-info endpoint rather than `/models`, which is unauthenticated there and would accept any string. A `baseURL` override replaces the base for whichever provider you give it (a trailing slash is trimmed), so a custom OpenAI-compatible gateway is verified at `<base>/models`. A custom provider with **no** base URL has nothing to check against and is trusted.

`codex` is exempt because it reuses a ChatGPT login token rather than an API key — see [above](#codex-chatgpt-login).

When enabled, verification accepts a successful response and reports authentication, network and status errors before saving.

## Attribution

Every outbound request identifies this client. OpenRouter reads `HTTP-Referer` and `X-Title`, which drive the per-app attribution on your OpenRouter dashboard:

```
HTTP-Referer: https://haxo.dev/haxo-agent
X-Title: Haxo-Agent
```

Every other provider gets a conventional `User-Agent` instead:

```
User-Agent: Haxo-Agent/0.5.0 (+https://haxo.dev/haxo-agent)
```

This applies to model calls, `/connect` verification, the OpenRouter catalog fetch, and the Ollama reachability probe alike. The name, URL, and version live in `src/providers/attribution.ts` and are not spelled out anywhere else; a provider definition's own `headers` still win if it sets the same key. The version above is 0.5.0 at the time of writing. It tracks `package.json` and the TUI banner, and a test fails when they disagree.

## Model picker

The `/model` picker lists every curated `knownModels` entry plus the **live OpenRouter catalog** (fetched from `https://openrouter.ai/api/v1/models`, cached one hour, never throws — on failure it falls back to the curated list). Each entry shows label, context window, and per-million-token prompt/completion pricing when available. Providers without a credential are greyed out with "needs setup".

## Custom providers

Any provider you add under `providers` in config is available as `"<name>/<model>"`. Provide an `apiKey` and optionally a `baseURL` and `models` list:

```json
{
  "providers": {
    "my-gateway": {
      "apiKey": "sk-...",
      "baseURL": "https://gateway.example.com/v1",
      "models": ["my-model-1", "my-model-2"]
    }
  }
}
```

The wire protocol is OpenAI chat completions for custom providers. There is no per-provider protocol override today.

## Context windows

haxo keeps a small static table of context limits per provider/model family (Anthropic `claude-*` 200k, OpenAI `gpt-4o`/`gpt-5` 128k, `o*` 200k, codex `gpt-5` 200k, zai `glm-*` 128k, moonshot `kimi-k2` 128k / `moonshot-v1-Nk` = N×1000, ollama 32k, gateways 200k). Unknown models and `llamacpp/default` use the 200k fallback. This estimate drives [compaction](sessions.md#compaction). If your server has a smaller window, it can reject a request before automatic compaction starts.

## Next

- [Permissions](permissions.md) — how tool actions are gated.
- [Configuration](configuration.md) — the full config schema.
