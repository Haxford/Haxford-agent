import { Box, Text, useInput, useStdout } from "ink"
import React, { useState } from "react"

import type { SessionInfo } from "../../types/session.ts"
import { useTerminalSize } from "../hooks.ts"
import { railProps, theme } from "../theme.ts"

export interface SessionPickerProps {
  sessions: SessionInfo[]
  /**
   * Project directory the list was taken from, named in the empty state.
   * Optional: hosts that have not wired it still get the generic explanation.
   */
  cwd?: string
  onSelect: (id: string) => void
  onCancel: () => void
}

/** Coarse relative-time formatter ("just now", "5m ago", "3h ago", "2d ago"). */
function relativeTime(updated: number, now = Date.now()): string {
  const sec = Math.max(0, Math.floor((now - updated) / 1000))
  if (sec < 60) return "just now"
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  return `${day}d ago`
}

export function SessionPicker({
  sessions,
  cwd,
  onSelect,
  onCancel,
}: SessionPickerProps): React.ReactElement {
  const { rows } = useTerminalSize(useStdout().stdout)
  const [query, setQuery] = useState("")
  const [cursor, setCursor] = useState(0)
  const needle = query.trim().toLowerCase()
  const matches = needle ? sessions.filter(s =>
    s.title.toLowerCase().includes(needle) || s.id.toLowerCase().includes(needle),
  ) : sessions
  const size = Math.min(8, Math.max(1, rows - 12))
  const index = Math.max(0, Math.min(cursor, matches.length - 1))
  const start = Math.max(0, Math.min(index - Math.floor(size / 2), matches.length - size))
  const selected = matches[index]

  useInput((input, key) => {
    if (key.escape) return onCancel()
    if (!sessions.length) return
    if (key.return) {
      if (selected) onSelect(selected.id)
    } else if (key.upArrow || key.downArrow) {
      if (matches.length) setCursor((index + (key.upArrow ? -1 : 1) + matches.length) % matches.length)
    } else if (key.backspace || key.delete) {
      setQuery(q => Array.from(q).slice(0, -1).join(""))
      setCursor(0)
    } else if (input && !key.ctrl && !key.meta) {
      setQuery(q => q + input.replace(/\p{Cc}/gu, ""))
      setCursor(0)
    }
  })

  return (
    <Box width="100%" flexDirection="column" {...railProps()} paddingLeft={1}>
      <Box justifyContent="space-between">
        <Text bold>resume session</Text>
        <Text dimColor>{sessions.length ? `${selected ? index + 1 : 0}/${matches.length} · esc close` : "esc close"}</Text>
      </Box>
      {sessions.length === 0 ? (
        <Box flexDirection="column">
          <Text dimColor>
            {cwd === undefined ? "no sessions found here" : `no sessions found in ${cwd}`}
          </Text>
          <Text dimColor>
            {"sessions are scoped to the project directory — run haxo from the directory you used before"}
          </Text>
        </Box>
      ) : (
        <>
          <Box gap={1}>
            <Text color={theme.accent}>search</Text>
            <Box flexGrow={1} flexBasis={0}>
              <Text wrap="truncate-start" dimColor={!query}>{query || "title or ID"}</Text>
            </Box>
          </Box>
          {!selected && <Text dimColor>no matches</Text>}
          {matches.slice(start, start + size).map(s => (
            <Box key={s.id} gap={1}>
              <Text color={theme.accent}>{s === selected ? "▸" : " "}</Text>
              <Box flexGrow={1} flexBasis={0}>
                <Text wrap="truncate-end" bold={s === selected} color={s === selected ? theme.accent : undefined}>
                  {s.title.replace(/\s+/g, " ").trim() || "untitled"}
                </Text>
              </Box>
              <Text dimColor>{relativeTime(s.time.updated).padStart(9)}</Text>
              <Text dimColor>{s.id.slice(0, 8)}</Text>
            </Box>
          ))}
          <Text dimColor>{selected ? "↑↓ move · enter resume" : "backspace to edit search"}</Text>
        </>
      )}
    </Box>
  )
}
