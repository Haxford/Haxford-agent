import { Box, Text } from "ink"
import React from "react"

import { railProps, theme } from "../theme.ts"
import type { CommandRow } from "./HelpPanel.tsx"

export interface SlashAutocompleteProps {
  /** Matched commands (already filtered by prefix). */
  matches: CommandRow[]
  /** Selected index within `matches`. */
  cursor: number
  /** The live composer text, so the typed prefix can be emphasized. */
  typed?: string
}

/**
 * Compact popup listing slash commands matching the typed prefix, each with
 * its one-line description dimmed. Rendered above the composer while its text
 * starts with '/'. Empty matches -> render nothing.
 */
export function SlashAutocomplete({ matches, cursor, typed }: SlashAutocompleteProps): React.ReactElement | null {
  if (matches.length === 0) return null
  const safeCursor = Math.min(cursor, matches.length - 1)
  // Show at most 6 rows to keep the popup compact.
  const max = 6
  const start = Math.max(0, safeCursor - Math.floor(max / 2))
  const end = Math.min(matches.length, start + max)
  const shown = matches.slice(start, end)
  return (
    <Box flexDirection="column" {...railProps()} paddingLeft={1}>
      {shown.map((row, i) => {
        const idx = start + i
        const selected = idx === safeCursor
        // The part of the command the user actually typed is emphasized —
        // the popup's answer to "why is this row here".
        const q = (typed ?? "").trim().toLowerCase()
        const matched = q.length > 1 && row.command.toLowerCase().startsWith(q)
        const head = matched ? row.command.slice(0, q.length) : ""
        const tail = matched ? row.command.slice(q.length) : row.command
        return (
          <Box key={row.command} gap={1}>
            <Text color={selected ? theme.accent : theme.muted}>{selected ? "▸" : " "}</Text>
            <Box width={10} flexShrink={0}>
              <Text bold={selected} color={selected ? theme.accent : undefined} dimColor={!selected}>
                {head}
                {!matched ? tail : null}
              </Text>
              {matched ? (
                <Text bold color={theme.accent}>
                  {tail}
                </Text>
              ) : null}
            </Box>
            <Text dimColor>{row.description}</Text>
          </Box>
        )
      })}
      {matches.length > shown.length ? (
        <Text dimColor>{`+${matches.length - shown.length} more — keep typing`}</Text>
      ) : null}
    </Box>
  )
}
