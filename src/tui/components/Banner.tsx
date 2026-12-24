import { Box, Text } from "ink"
import React from "react"

import { APP_VERSION } from "../../providers/attribution.ts"
import { theme } from "../theme.ts"

export const VERSION = APP_VERSION

// Keep the static header height in sync with bottomPadding.
export const HEADER_LINES = 3

/** Replace a leading home directory with `~`, so the footer cwd stays readable. */
export function tildeCwd(
  cwd: string,
  home: string | undefined = process.env["HOME"],
): string {
  if (home === undefined || home.length === 0) return cwd
  if (cwd === home) return "~"
  const prefix = home.endsWith("/") ? home : `${home}/`
  return cwd.startsWith(prefix) ? `~/${cwd.slice(prefix.length)}` : cwd
}

/** Render the session header: geometric H down the left, facts to its right. */
export function Banner(): React.ReactElement {
  return (
    <Box flexDirection="column">
      <Text>
        <Text bold color={theme.accent}>{"║ ║"}</Text>
        <Text>{"  "}</Text>
        <Text bold color={theme.accent}>{"haxford"}</Text>
        <Text dimColor>{" v"}{VERSION}</Text>
      </Text>
      <Text>
        <Text bold color={theme.accent}>{"╠═╣"}</Text>
        <Text>{"  "}</Text>
        <Text color={theme.accent}>{"/model"}</Text>
        <Text dimColor>{" choose · "}</Text>
        <Text color={theme.accent}>{"/sessions"}</Text>
        <Text dimColor>{" resume · "}</Text>
        <Text color={theme.accent}>{"/help"}</Text>
        <Text dimColor>{" keys"}</Text>
      </Text>
      <Text>
        <Text bold color={theme.accent}>{"║ ║"}</Text>
        <Text>{"  "}</Text>
        <Text dimColor>{"esc interrupt · ctrl+c twice quit"}</Text>
      </Text>
    </Box>
  )
}
