import { readFileSync } from "node:fs"
import { dirname } from "node:path"
import { mkdir } from "node:fs/promises"
import path from "node:path"

/**
 * Project-local state: the model the user chose for this project.
 *
 * Stored in `<cwd>/.haxo/state.json` — machine-local, not committed.
 * Precedence for the active model is:
 *   1. CLI `-m <spec>` (highest — per-run override)
 *   2. Project state (`loadProjectModel`, this file)
 *   3. Global config `model` field
 *   4. `HAXO_MODEL` environment variable
 * There is no built-in default: with none of these, no model is active until
 * one is chosen (the TUI opens its picker; the choice lands back here).
 * The host resolves this; these primitives only read and write the file.
 */
const STATE_FILE = ".haxo/state.json"
/** The pre-rebrand location, still read so existing projects keep their model. */
const LEGACY_STATE_FILE = ".haxford/state.json"

/**
 * Read the persisted model spec for a project, or undefined when no state
 * file exists or it is unreadable/malformed. Never throws — a corrupt state
 * file should not block startup.
 */
export function loadProjectModel(cwd: string): string | undefined {
  const file = existingStateFile(cwd)
  try {
    const text = readFileSync(file, "utf8")
    const parsed = JSON.parse(text) as { model?: unknown }
    const model = parsed.model
    return typeof model === "string" && model.trim().length > 0
      ? model.trim()
      : undefined
  } catch {
    return undefined
  }
}

/** The new file when it exists; otherwise the legacy one when that exists. */
function existingStateFile(cwd: string): string {
  const current = path.join(cwd, STATE_FILE)
  try {
    if (readFileSync(current, "utf8")) return current
  } catch {
    // Fall through to the legacy location.
  }
  const legacy = path.join(cwd, LEGACY_STATE_FILE)
  try {
    if (readFileSync(legacy, "utf8")) return legacy
  } catch {
    // Neither exists; the caller's read will treat it as absent.
  }
  return current
}

/**
 * Persist the chosen model spec for a project so it survives restarts.
 * Creates `<cwd>/.haxo/` if needed (recursive). Never throws — a write
 * failure means the model is not remembered, not that the session dies.
 */
export async function saveProjectModel(
  cwd: string,
  modelSpec: string,
): Promise<void> {
  const file = path.join(cwd, STATE_FILE)
  await mkdir(dirname(file), { recursive: true })
  await Bun.write(file, `${JSON.stringify({ model: modelSpec }, null, 2)}\n`)
}
