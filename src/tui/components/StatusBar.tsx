import { Box, Text } from "ink"
import React from "react"

import type { TotalUsage } from "../state.ts"
import { tildeCwd } from "../components/Banner.tsx"
import { formatElapsed, formatTokens } from "../format.ts"
import { useInterval } from "../hooks.ts"
import { modeColor, theme } from "../theme.ts"
import { Spinner } from "./Spinner.tsx"

export type Mode = "build" | "auto" | "plan"

export interface StatusBarProps {
  model: string
  /**
   * Permission mode. Accepted but no longer rendered here — the composer's
   * prompt glyph is the mode indicator, and the right cluster is now tokens,
   * cost and model. Kept on the props so every caller does not change for a
   * format tweak; see IMPROVEMENTS if it stays unread.
   */
  mode: Mode
  status: "idle" | "running" | "ended" | "error"
  usage: TotalUsage
  /** Context window limit; percent is skipped silently when undefined. */
  contextLimit?: number
  /**
   * Prompt tokens in the current context window (the latest turn's real input
   * count). Omitted or 0 hides the token figure entirely.
   */
  ctxTokens?: number
  /** Working directory, shown tilde-shortened on the left of the footer. */
  cwd?: string
  /** Git branch of `cwd`, probed once at startup; omitted when it cannot be resolved. */
  branch?: string
  /** Reason from the last loop.end; shown in a warning color when not end_turn. */
  endReason?: string
  /** USD per million prompt tokens for the active model. Omitted => no cost shown. */
  promptPricePerMtok?: number
  /** USD per million completion tokens for the active model. */
  completionPricePerMtok?: number
}

/**
 * Label + colour for the mode word.
 *
 * No longer rendered in the footer: the right cluster is now tokens, cost and
 * model, and the composer's prompt glyph is the always-visible mode indicator
 * (see `Composer`, which colours its rail by mode and costs zero lines). Kept
 * as the one place mapping a mode to its label + colour.
 */
export function modeBadge(mode: Mode): { text: string; color: string } {
  return { text: mode, color: modeColor(mode) }
}

/** Color for a run status glyph. */
export function statusLabel(status: StatusBarProps["status"]): { text: string; color: string } {
  switch (status) {
    case "running":
      return { text: "running", color: theme.accent }
    case "ended":
      return { text: "ended", color: theme.success }
    case "error":
      return { text: "error", color: theme.error }
    case "idle":
      return { text: "idle", color: theme.muted }
  }
}

/** Map a non-end_turn reason to a short label + warning color. */
export function reasonLabel(
  reason: string,
): { text: string; color: string } | undefined {
  switch (reason) {
    case "end_turn":
      return undefined
    case "aborted":
      return { text: "aborted", color: theme.warning }
    case "max_turns":
      return { text: "max turns", color: theme.warning }
    case "permission_denied":
      return { text: "permission denied", color: theme.warning }
    case "error":
      return { text: "error", color: theme.error }
    default:
      return { text: reason, color: theme.warning }
  }
}

/**
 * The short form of a model spec: the model, without the provider that serves
 * it. The provider is named once by the picker and the banner's absence is
 * deliberate — a one-line footer cannot afford it, and specs that carry a
 * nested path (`openrouter/z-ai/glm-5.2`) keep only the final segment, which
 * is the part that names the model.
 *
 * Moved here when the breadcrumb merged into this footer: one line says the
 * model now, so the shortener lives next to the only thing that renders it.
 */
export function shortModel(spec: string): string {
  const trimmed = spec.trim()
  if (trimmed.length === 0) return trimmed
  const slash = trimmed.lastIndexOf("/")
  return slash === -1 ? trimmed : trimmed.slice(slash + 1)
}

/**
 * How full the context window is, 0-100, or undefined when unmeasurable.
 *
 * Takes `ctxTokens` — the CURRENT turn's prompt size — not the session's
 * cumulative input. Those are different quantities: every request re-sends the
 * conversation, so three turns of a 40K prompt is still a 40K window, not
 * 120K. Dividing the running total by the limit is what made this race to
 * 100% after a couple of turns.
 *
 * Reasoning tokens are deliberately excluded: they are output, and the loop
 * drops reasoning parts when it replays history, so they never occupy the
 * window on the next request.
 */
export function contextPercent(
  ctxTokens: number,
  limit?: number,
): number | undefined {
  if (limit === undefined || limit <= 0) return undefined
  if (ctxTokens <= 0) return 0
  return Math.min(100, Math.round((ctxTokens / limit) * 100))
}

/**
 * Session spend in USD from the accumulated token totals.
 *
 * Returns undefined when there is nothing honest to show: no pricing at all
 * for this model (the catalog does not carry it, or the model is local), or a
 * session that has not spent anything yet. A "$0.0000" that only means "we do
 * not know" is worse than no number, so a missing price is not treated as
 * free — a model priced on one side only still bills the other, and that half
 * is reported rather than dropped.
 *
 * Reasoning tokens are deliberately excluded: providers bill them inside the
 * completion count already, so adding them would double-charge.
 */
export function sessionCost(
  usage: TotalUsage,
  promptPricePerMtok?: number,
  completionPricePerMtok?: number,
): number | undefined {
  if (promptPricePerMtok === undefined && completionPricePerMtok === undefined) return undefined
  const cost =
    (usage.input * (promptPricePerMtok ?? 0) + usage.output * (completionPricePerMtok ?? 0)) / 1e6
  if (!Number.isFinite(cost) || cost <= 0) return undefined
  return cost
}

/** Render a cost as a fixed 4-decimal dollar figure: 0.01234 -> "$0.0123". */
export function formatCost(cost: number): string {
  return `$${cost.toFixed(4)}`
}

// --- footer composition ----------------------------------------------------

/**
 * The footer's left half: where you are, and which branch.
 *
 * Pure and exported so composition is testable without rendering. An absent
 * cwd degrades to the bare branch; both absent degrade to an empty string and
 * the component skips the node entirely rather than printing an empty gap.
 */
export function footerLeft(cwd: string | undefined, branch?: string): string {
  if (cwd === undefined || cwd.length === 0) return branch ?? ""
  const base = tildeCwd(cwd)
  return branch === undefined || branch.length === 0 ? base : `${base} (${branch})`
}

/** What each piece of the footer's right cluster is, and how it is coloured. */
export type FooterRole = "dim" | "model" | "cost"

export interface FooterSegment {
  text: string
  role: FooterRole
}

/**
 * The footer's right half, as ordered coloured runs:
 * `76.2K (38%) · $0.0123 · <model-short>`.
 *
 * Reads left to right as "how full, how much, what is answering". The token
 * figure leads because it is the number that moves while you work and the one
 * that decides when compaction fires; the percent rides in parentheses beside
 * it because a raw count means nothing without the window it is a fraction of.
 *
 * Each piece disappears rather than degrading: no window size known means no
 * percent, no pricing means no cost, and no usage reported yet means no token
 * figure at all — an honest blank beats a confident `0`.
 *
 * Segments rather than one composed string because the model name and the
 * cost are coloured differently from the dim separators, and composing first
 * then re-parsing to colour would be the fragile version of the same feature.
 */
export function footerSegments(opts: {
  model: string
  /** Prompt tokens in the current window. Omitted/0 hides the whole figure. */
  ctxTokens?: number
  pct?: number
  cost?: number
}): FooterSegment[] {
  const segs: FooterSegment[] = []

  const tokens = opts.ctxTokens ?? 0
  if (tokens > 0) {
    // Uppercase K to match the M that `formatTokens` already emits, so the
    // two magnitudes read as one scale rather than two conventions.
    const figure = formatTokens(tokens).toUpperCase()
    segs.push({
      text: opts.pct !== undefined ? `${figure} (${opts.pct}%)` : figure,
      role: "dim",
    })
  }

  if (opts.cost !== undefined) {
    if (segs.length > 0) segs.push({ text: " · ", role: "dim" })
    segs.push({ text: formatCost(opts.cost), role: "cost" })
  }

  const short = shortModel(opts.model)
  if (segs.length > 0) segs.push({ text: " · ", role: "dim" })
  // An empty spec means no model is chosen yet (there is no built-in default);
  // say so rather than silently dropping the segment.
  segs.push({ text: short.length > 0 ? short : "no model", role: short.length > 0 ? "model" : "dim" })

  return segs
}

/** The right cluster as one plain string (tests, logging, width math). */
export function footerRight(opts: Parameters<typeof footerSegments>[0]): string {
  return footerSegments(opts)
    .map((s) => s.text)
    .join("")
}

/**
 * The persistent footer: one line, below the input's lower rule.
 *
 * Merged with what used to be the breadcrumb above the input — pi's measured
 * start screen spends exactly one row saying where you are and what is
 * answering, and that row belongs at the bottom edge, adjacent to the input
 * it describes. Left: cwd (git-branch), tilde-shortened. Right: the live
 * figures — `76.2K (38%) · $0.0123 · <model>`: how full the context window is,
 * what the session has cost, and what is answering. The busy mark leads the
 * whole line when
 * a run is in flight, so "is it doing something" is answered at the far left
 * where scanning starts, in a cell that is empty when idle.
 *
 * Everything that was competing for space here has a better home: the
 * keybinding reference moved into the header's hint line and behind /help,
 * errors and interruptions are inline in the transcript where the thing that
 * failed is.
 */
export function StatusBar({
  cwd,
  branch,
  model,
  status,
  usage,
  contextLimit,
  ctxTokens,
  promptPricePerMtok,
  completionPricePerMtok,
}: StatusBarProps): React.ReactElement {
  const tokens = ctxTokens ?? 0
  const pct = contextPercent(tokens, contextLimit)
  // Cost stays on the cumulative totals — that is the one figure that is
  // genuinely a running sum.
  const cost = sessionCost(usage, promptPricePerMtok, completionPricePerMtok)
  const running = status === "running"
  const left = footerLeft(cwd, branch)
  const segments = footerSegments({
    model,
    ctxTokens: tokens,
    ...(pct !== undefined ? { pct } : {}),
    ...(cost !== undefined ? { cost } : {}),
  })

  return (
    <Box paddingLeft={2} gap={1}>
      {running ? <Spinner /> : null}
      {left.length > 0 ? (
        <Text dimColor wrap="truncate-middle">{left}</Text>
      ) : null}
      <Box flexGrow={1} justifyContent="flex-end">
        <Text>
          {segments.map((seg, i) => {
            if (seg.role === "model") {
              return <Text key={i} color={theme.model}>{seg.text}</Text>
            }
            return <Text key={i} dimColor>{seg.text}</Text>
          })}
        </Text>
      </Box>
    </Box>
  )
}

/**
 * The inline record of how a turn ended, rendered in the transcript rather
 * than in the chrome.
 *
 * An interrupt and an error are both things that happened *at a point in the
 * conversation*, and a footer cell cannot say that: it shows the same text
 * whether the failure was this turn or ten turns ago, and it vanishes the
 * instant the next turn starts, which is exactly when the user goes looking
 * for what went wrong. Inline, it stays where it happened.
 */
export function TurnOutcome({
  status,
  endReason,
  error,
}: {
  status: StatusBarProps["status"]
  endReason?: string
  error?: string
}): React.ReactElement | null {
  // An abort is a deliberate act, so it is confirmed rather than reported as
  // a fault: yellow, one word, no detail to read.
  if (endReason === "aborted") {
    return (
      <Box paddingLeft={2}>
        <Text color={theme.warning}>{"interrupted"}</Text>
      </Box>
    )
  }
  if (error !== undefined) {
    return (
      <Box paddingLeft={2}>
        <Text color={theme.error} wrap="truncate-end">
          {error.length > 200 ? error.slice(0, 200) + "\u2026" : error}
        </Text>
      </Box>
    )
  }
  const reason = status === "ended" && endReason !== undefined ? reasonLabel(endReason) : undefined
  if (reason === undefined) return null
  return (
    <Box paddingLeft={2}>
      <Text color={reason.color}>{reason.text}</Text>
    </Box>
  )
}

export interface ActivityLineProps {
  /** What the agent is doing right now, e.g. a running tool name. */
  verb: string
  /** Epoch millis when the current run started. */
  startedAt: number
  /** Cumulative tokens consumed this session. */
  usage: TotalUsage
  /** Injectable clock, for deterministic tests. */
  now?: () => number
  /**
   * Prompts waiting behind this run. Shown as a count, omitted at zero.
   *
   * This line is where it belongs: it exists only while a run is in flight,
   * which is exactly the window in which anything can be queued. The footer
   * below the composer is the one row with a hard width budget (see the
   * banner-wrap lesson), so a figure that only sometimes appears does not go
   * there.
   */
  queued?: number
}

/**
 * The transient line above the composer while a run is in flight.
 *
 * Claude Code's contribution to the genre: verb, elapsed, token delta, and the
 * way out — all on one line, so waiting is legible instead of a bare spinner.
 *
 * Owns a 1Hz tick for the elapsed clock. It cannot piggyback on the shared
 * spinner tick: that tick re-renders only the `<Spinner>` context consumers,
 * not this component's body, so a render-time `Date.now()` here would freeze.
 */
export function ActivityLine({ verb, startedAt, usage, now, queued }: ActivityLineProps): React.ReactElement {
  const clock = now ?? Date.now
  const [elapsedMs, setElapsedMs] = React.useState(() => clock() - startedAt)
  useInterval(() => setElapsedMs(clock() - startedAt), 1000)
  // Re-sync immediately when a new run starts, so the clock never shows the
  // previous run's tail while waiting for the first tick.
  React.useEffect(() => { setElapsedMs(clock() - startedAt) }, [startedAt, clock])

  const tokens = usage.input + usage.output + usage.reasoning
  return (
    <Box paddingLeft={2} gap={1}>
      <Spinner />
      <Text color={theme.accent}>{verb}</Text>
      <Text dimColor>·</Text>
      <Text dimColor>{formatElapsed(elapsedMs)}</Text>
      {tokens > 0 ? (
        <>
          <Text dimColor>·</Text>
          <Text dimColor>{`↑${formatTokens(usage.input)} ↓${formatTokens(usage.output)}`}</Text>
        </>
      ) : null}
      {queued !== undefined && queued > 0 ? (
        <>
          <Text dimColor>·</Text>
          <Text color={theme.accent} dimColor>{`${queued} queued`}</Text>
        </>
      ) : null}
      <Text dimColor>·</Text>
      <Text dimColor>esc to interrupt</Text>
    </Box>
  )
}
