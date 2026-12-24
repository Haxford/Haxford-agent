# Commands

haxo has twelve built-in slash commands; extensions can register more (see [Extending](extending.md)). In the TUI, type `/` to open autocomplete; `↑`/`↓` moves the selection, `Enter` accepts, `Esc` dismisses.

## Slash command reference

| Command | Description | Takes an argument |
|---|---|---|
| `/help` | Show in-app command and keybinding help. | No. |
| `/model` | Open the model picker (live catalog with pricing). | No. |
| `/skills` | List the loaded skills and where each came from. | No. |
| `/agents` | List the named agents you can run with `--agent`. | No. |
| `/connect` | Connect or re-key a provider without leaving the TUI. | No. |
| `/sessions` | Open the session picker for this project. | No. |
| `/compact` | Compact the conversation now. See [Sessions → compaction](sessions.md#compaction). | No. |
| `/init` | Analyze the codebase and create/improve `AGENTS.md`. | No (sends a canned prompt). |
| `/mode [build\|auto\|plan]` | Switch permission mode. With no arg, cycles build → auto → plan → build. | Yes — or omit to cycle. |
| `/clear` | Start a fresh session. | No. |
| `/reload` | Rescan skills, extensions, and themes. See [Extending](extending.md#5-reload). | No. |
| `/exit` | Quit haxo. | No. |

A complete command runs on `Enter`. For example, `/mode` cycles the permission mode and `/mode plan` switches directly to plan mode.

Unknown commands (anything not in the table and not registered by an extension) open the help panel and emit a notice.

## Autocomplete

- Type `/` to browse six commands at a time. Use `↑` and `↓` to move the highlight. Type more letters to narrow the list. If no prefix matches, `/hlp` still finds `/help`.
- `Tab` fills in the highlighted command without running it.
- `Enter` opens a highlighted menu directly for `/help`, `/model`, `/sessions`, `/connect`, `/skills` and `/agents`. For other suggestions it fills the command in first. For example, `/e` then `Enter` fills in `/exit`. Press `Enter` again to quit.
- `Esc` keeps your text and closes the suggestions. Editing the text brings them back.

In `/model`, type to filter providers, press `Enter` to browse models, then search by model name or ID. Use `←` and `→` to change pages. A dot marks your current choice. Press `Esc` to return to providers or again to close.

## Keybindings

| Key | Action |
|---|---|
| `Enter` | Send the prompt, or run the current slash command; with the slash popup open it selects instead of sending. |
| `Esc` | Deny a pending permission request; back the model picker out one level; close any open overlay; dismiss the slash popup; abort the running turn once no picker or overlay is open. |
| `Tab` | Complete the highlighted command without running it; otherwise cycle permission mode — only when the composer is empty, idle, and no overlay is open. |
| `↑` / `↓` | Navigate prompt history in the composer, or a picker list when an overlay is open. |
| `a` / `l` / `d` | While a permission dialog is open: allow once / always (session) / deny. |
| `ctrl+o` | Expand or collapse tool output across the transcript. |
| `ctrl+c` | Interrupt the run; pressed twice in a row when idle, quit. |

`Esc` has a strict precedence: a pending permission dialog is modal and consumes `Esc` as a denial first, and the `/connect` dialog is modal too. The model picker backs out one level at a time — from the model list to the provider list, then closed — and any other open overlay (help, sessions picker, listing) closes before `Esc` can abort a running turn. With nothing open and a turn running, `Esc` aborts the turn.

`ctrl+c` outranks everything, including a pending permission dialog. When the composer is idle it arms an exit confirmation — the second press quits; any other key cancels it.

## Permission dialog

When a tool action lands on `ask` in `build` mode, a dialog renders inline above the composer with the tool name, subject, and a preview of the arguments. Press:

- `a` — allow this one request.
- `l` — always allow matching requests for this session (and persist to `.haxo/settings.local.json`).
- `d` — deny the request.
- `Esc` — deny.

See [Permissions](permissions.md) for the full rule engine and the always-allow persistence.

## Next

- [Usage](usage.md) - the CLI flags and interactive-mode behavior behind these commands.
- [Permissions](permissions.md) - the three modes and rule syntax.
- [Sessions](sessions.md) - `/sessions`, `/compact`, and `/clear` in detail.
