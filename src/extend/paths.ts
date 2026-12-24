/**
 * Where user extensibility lives on disk.
 *
 * One root — `~/.haxo` — holding three sibling directories plus the
 * self-documenting `EXTENDING.md`. Everything is resolved through functions
 * rather than module constants so `HAXO_HOME` can be repointed per test
 * (and by a user who keeps their dotfiles somewhere else) without the value
 * being frozen at import time.
 */

import fs from "node:fs"
import path from "node:path"

/** Env var that repoints the whole tree. Primarily for tests and dotfile setups. */
export const HOME_ENV = "HAXO_HOME"

/** The pre-rebrand root; read as a fallback so existing setups keep working. */
const LEGACY_HOME_ENV = "HAXFORD_HOME"

/** Root of the user's haxo data directory. */
export function haxoHome(): string {
  const override = process.env[HOME_ENV]?.trim() ?? process.env[LEGACY_HOME_ENV]?.trim()
  if (override !== undefined && override.length > 0) return override
  const home = process.env["HOME"] ?? "~"
  // A user whose data lives in the old root keeps using it until they move
  // it; a fresh install gets the new root.
  const current = path.join(home, ".haxo")
  const legacy = path.join(home, ".haxford")
  if (!fs.existsSync(current) && fs.existsSync(legacy)) return legacy
  return current
}

/** Env var that repoints the cross-harness Agent Skills root. Primarily tests. */
export const AGENT_SKILLS_ENV = "AGENT_SKILLS_HOME"

/**
 * The cross-harness Agent Skills directory — `~/.agents/skills`.
 *
 * The de-facto standard location several agent harnesses already read, so a
 * skill written once is visible to haxo alongside whichever tool taught
 * it. Secondary to `~/.haxo/skills`: same-name skills there win.
 */
export function agentSkillsDir(): string {
  const override = process.env[AGENT_SKILLS_ENV]?.trim()
  if (override !== undefined && override.length > 0) return override
  return path.join(process.env["HOME"] ?? "~", ".agents", "skills")
}

/** `~/.haxo/skills` — one directory per skill, each holding a SKILL.md. */
export function skillsDir(): string {
  return path.join(haxoHome(), "skills")
}

/** `~/.haxo/extensions` — flat directory of TS/JS modules, loaded in filename order. */
export function extensionsDir(): string {
  return path.join(haxoHome(), "extensions")
}

/** `~/.haxo/themes` — one `<name>.json` per theme. */
export function themesDir(): string {
  return path.join(haxoHome(), "themes")
}

/** `~/.haxo/EXTENDING.md` — the self-documenting extension guide. */
export function extendingDocPath(): string {
  return path.join(haxoHome(), "EXTENDING.md")
}

/**
 * `~/.haxo/init.md` — global context loaded at the start of every
 * session, in every project. The user's standing instructions to the agent:
 * conventions, tone, recurring tasks. Loaded before any project-level file
 * so the prefix stays stable across directories (prompt-cache friendly).
 */
export function initContextPath(): string {
  return path.join(haxoHome(), "init.md")
}
