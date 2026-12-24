import { Box, Text, useStdout } from "ink"
import React from "react"

import { useTerminalSize } from "../hooks.ts"
import { theme } from "../theme.ts"

/** A command row for the help table. */
export interface CommandRow {
  command: string
  description: string
  opensMenu?: boolean
}

/** The canonical command table (exported so app.tsx and tests share it). */
export const COMMANDS: CommandRow[] = [
  { command: "/help", opensMenu: true, description: "show this help" },
  { command: "/model", opensMenu: true, description: "switch the active model" },
  { command: "/connect", opensMenu: true, description: "connect or re-key a provider" },
  { command: "/sessions", opensMenu: true, description: "resume a previous session" },
  { command: "/compact", description: "compact the conversation now" },
  { command: "/reload", description: "rescan skills, extensions and themes" },
  { command: "/skills", opensMenu: true, description: "list loaded skills and where they came from" },
  { command: "/agents", opensMenu: true, description: "list named agents you can run with --agent" },
  { command: "/init", description: "analyze codebase and create/improve AGENTS.md" },
  { command: "/mode", description: "switch permission mode (build | auto | plan)" },
  { command: "/clear", description: "start a fresh session" },
  { command: "/exit", description: "quit haxo" },
]

/** Keybinding rows. */
export const KEYBINDINGS: CommandRow[] = [
  { command: "enter", description: "send · alt+enter for a new line" },
  { command: "esc", description: "back or close · otherwise interrupt" },
  { command: "tab", description: "complete a command · cycle mode when idle" },
  { command: "↑ / ↓", description: "prompt history or menu selection" },
  { command: "a / l / d", description: "allow once / allow this session / deny" },
  { command: "ctrl+o", description: "expand or collapse tool output" },
  { command: "ctrl+c", description: "interrupt · twice when idle to quit" },
]

/** Flatten rows into the legacy single-string HELP_TEXT for back-compat. */
export function rowsToText(commands: CommandRow[], keys: CommandRow[]): string {
  const cmdLines = commands.map((r) => `${r.command.padEnd(10)} ${r.description}`)
  const keyLines = keys.map((r) => `${r.command.padEnd(10)} ${r.description}`)
  return [...cmdLines, "", "keybindings:", ...keyLines].join("\n")
}

/** Backwards-compatible help text (tests assert against this). */
export const HELP_TEXT = rowsToText(COMMANDS, KEYBINDINGS)

/** Two-column table with an accent section label and a set of rows. */
function Table({ title, rows }: { title: string; rows: CommandRow[] }): React.ReactElement {
  return (
    <Box flexDirection="column">
      <Text bold color={theme.accent}>{title}</Text>
      {rows.map((r) => (
        <Box key={r.command} gap={1}>
          {/* Fixed-width cell rather than padEnd: Yoga measures with
              string-width, so the column stays aligned for wide glyphs. */}
          <Box width={10} flexShrink={0}>
            <Text color={theme.accent} dimColor>{r.command}</Text>
          </Box>
          <Text dimColor>{r.description}</Text>
        </Box>
      ))}
    </Box>
  )
}

export function HelpPanel(): React.ReactElement {
  const { stdout } = useStdout()
  const { rows } = useTerminalSize(stdout)
  // Reserve the header, composer, footer and spacing before expanding descriptions.
  const compact = rows < COMMANDS.length + KEYBINDINGS.length + 11
  return (
    <Box flexDirection="column" paddingLeft={2}>
      {compact ? (
        <Text color={theme.accent}>{COMMANDS.map((r) => r.command).join("  ")}</Text>
      ) : (
        <Table title="commands" rows={COMMANDS} />
      )}
      <Table title="keys" rows={KEYBINDINGS} />
    </Box>
  )
}
