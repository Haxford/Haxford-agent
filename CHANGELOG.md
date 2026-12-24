# Changelog

Notable changes to haxford. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [semantic versioning](https://semver.org/spec/v2.0.0.html).

Releases are published by `.github/workflows/release.yml` when a `v*` tag is pushed.

The entries for 0.1.0 to 0.5.0 were reconstructed on 2026-12-24 from commit subjects, because no changelog was kept at release time. They list what the subjects name and leave out everything else. Add future entries when the change is made.

## Unreleased

### Added

- `docs/decisions/agent-runtime.md`: decision record H0 on the runtime, provider and orchestration boundaries, with a measured provider comparison.
- `src/budget/request.ts`: a request-budget calculator with eight tests. The agent loop does not call it yet.

### Fixed

- TUI: the composer keeps accepting input while the slash-command popup is open, and `Esc` dismisses the popup without discarding the input or aborting the turn ([#1](https://github.com/Haxford/Haxford-agent/pull/1)).

## 0.5.0 · 2026-08-23

### Added

- Standing context loaded at the start of every session: `~/.haxford/init.md`, the project's `AGENTS.md` and `./.haxfordcontext`.
- Skills are also scanned from `~/.agents/skills`, shared with other agent harnesses. The primary skills directory wins when two skills have the same name.
- Multiline composer: `alt+enter`, a trailing backslash and kitty `shift+enter` continue a line.
- The context gauge reads the latest turn's window rather than a cumulative total, and a usage footer shows token counts.

### Changed

- The transcript re-renders at most ten times a second while the model streams, which the commit recorded as 9.1 times fewer repaints.

### Fixed

- A skill scan that stopped early on a sentinel file name.

## 0.4.0 · 2026-08-23

### Added

- `/skills` and `/agents` panels that list loaded skills and named agents.
- The activity line shows how many prompts are queued.

### Fixed

- Error paths are redacted before a session is written to disk, and `webfetch` output and errors are redacted.
- The launcher resolves the binary relative to its own location and no longer contains a machine-specific path.
- Layout is guarded at 80 columns, and an unknown command no longer appends text to the composer.

## 0.3.0 · 2026-08-23

### Added

- Named agents: agent definitions are loaded, resolved and passed to the loop, and the `task` tool takes an agent parameter.
- An MCP client module in `src/mcp/`. It is not connected to the agent loop.
- Prompt queueing.

### Fixed

- Sixteen findings from a security audit, each with a regression test: two critical and four high. See [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md).

## 0.2.0 · 2026-08-22

### Added

- Extensions: TypeScript files in `~/.haxford/extensions/` load at startup, and `/reload` rescans them.
- Skills are listed in the system prompt.
- `~/.haxford/EXTENDING.md`, the guide the agent reads when asked to extend itself.

### Changed

- The installer downloads checksum-verified tarballs and offers `-baseline` builds for x86-64 CPUs without AVX2.

## 0.1.0 · 2026-08-22

First tagged release.

### Fixed

- `bash` reaps orphaned grandchild processes on timeout or abort so that output pipes close (a macOS hang).
