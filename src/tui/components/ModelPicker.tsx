import { Box, Text, useInput, useStdout } from "ink"
import React, { useMemo, useState } from "react"

import { formatCtx } from "../format.ts"
import { useTerminalSize } from "../hooks.ts"
import { railProps, theme } from "../theme.ts"

/** A single selectable model entry. */
export interface ModelOption {
  /** "provider/model" (model id may itself contain slashes). */
  spec: string
  available: boolean
  /** Display label shown instead of the raw spec tail when present. */
  label?: string
  /** Context window size in tokens, for the metadata line. */
  contextLength?: number
  /** Prompt price per million tokens. */
  promptPricePerMtok?: number
  /** Completion price per million tokens. */
  completionPricePerMtok?: number
}

/** One known provider, surfaced in the /connect flow and the model picker's level-1. */
export interface ProviderCatalogEntry {
  /** Canonical provider name, e.g. "anthropic" or "openrouter". */
  name: string
  /** Whether a credential is resolvable for this provider right now. */
  connected: boolean
}

/** Accept either the rich entry shape or plain string[] until host wiring lands. */
export type ModelPickerModels = ModelOption[] | string[]

/** Normalize the union input to rich entries (strings default to available). */
export function normalizeModels(input: ModelPickerModels): ModelOption[] {
  if (input.length === 0) return []
  // Duck-type: a ModelOption entry is an object with a `spec` string field.
  if (typeof input[0] === "string") {
    return (input as string[]).map((spec) => ({ spec, available: true }))
  }
  return input as ModelOption[]
}

/** Provider portion of a spec (everything before the first slash). */
export function providerOf(spec: string): string {
  const slash = spec.indexOf("/")
  return slash <= 0 ? spec : spec.slice(0, slash)
}

/** Model portion of a spec (everything after the first slash). */
export function modelOf(spec: string): string {
  const slash = spec.indexOf("/")
  return slash <= 0 ? spec : spec.slice(slash + 1)
}

/**
 * Filter entries by a case-insensitive substring across spec + label. Returns
 * entries (not groups) in the same available-first, alphabetical order the
 * grouping would produce. Exported for unit testing.
 */
export function filterModels(models: ModelOption[], query: string): ModelOption[] {
  const q = query.trim().toLowerCase()
  if (q.length === 0) {
    // Unfiltered: available-first, alphabetical by spec.
    return [...models].sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1
      return a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0
    })
  }
  const matches = models.filter((m) => {
    const hay = `${m.spec} ${m.label ?? ""}`.toLowerCase()
    return hay.includes(q)
  })
  return matches.sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1
    return a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0
  })
}

/** Number of pages for a list of size `n` at `pageSize` rows per page (min 1). */
export function pageCount(n: number, pageSize: number): number {
  if (pageSize <= 0) return 1
  return Math.max(1, Math.ceil(n / pageSize))
}

/** The slice of a flat list for page `page` (0-based) at `pageSize`. */
export function paginate<T>(list: T[], page: number, pageSize: number): T[] {
  const start = page * pageSize
  if (start < 0 || start >= list.length) return []
  return list.slice(start, start + pageSize)
}

export interface ProviderGroup {
  provider: string
  entries: ModelOption[]
}

/**
 * Group entries by provider. Providers alphabetical; within a provider,
 * available entries first, then by spec. Exported for unit testing.
 */
export function groupModels(models: ModelOption[]): ProviderGroup[] {
  const byProvider = new Map<string, ModelOption[]>()
  for (const m of models) {
    const p = providerOf(m.spec)
    const list = byProvider.get(p)
    if (list) list.push(m)
    else byProvider.set(p, [m])
  }
  const groups = [...byProvider.entries()].map(([provider, entries]) => ({
    provider,
    entries: entries.sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1
      return a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0
    }),
  }))
  groups.sort((a, b) => (a.provider < b.provider ? -1 : a.provider > b.provider ? 1 : 0))
  return groups
}

/**
 * One row in the level-1 provider list. `connectable` means the host has a
 * `providerCatalog` entry for this provider; entries with no catalog row (e.g.
 * custom gateways) are still listed so the user can reach their models, just
 * without the "+ connect" affordance.
 */
export interface ProviderRow {
  /** Canonical provider name. */
  name: string
  /** Whether at least one of this provider's models is `available`. */
  connected: boolean
  /** Whether the provider is known to the host's catalog (has a connect flow). */
  connectable: boolean
  /** Count of models offered under this provider. */
  modelCount: number
}

/**
 * Whether a provider counts as "connected": it has at least one `available`
 * model in the list. Derived from the models prop so the picker never has to
 * trust a separate flag.
 */
export function providerConnected(
  provider: string,
  models: ModelOption[],
): boolean {
  return models.some(
    (m) => providerOf(m.spec) === provider && m.available,
  )
}

/**
 * Build the level-1 provider list from the flat model list plus an optional
 * host catalog. Connected providers come first (alphabetical); unconnected
 * catalog-known providers follow under the same alphabetical rule; the
 * trailing "+ connect a provider…" row is appended by the component, not here.
 *
 * Exported for unit testing.
 */
export function groupProviders(
  models: ModelOption[],
  catalog?: ProviderCatalogEntry[],
): ProviderRow[] {
  const names = new Set<string>()
  for (const m of models) names.add(providerOf(m.spec))
  if (catalog) for (const c of catalog) names.add(c.name)

  const catalogByName = new Map<string, ProviderCatalogEntry>()
  if (catalog) for (const c of catalog) catalogByName.set(c.name, c)

  const rows: ProviderRow[] = []
  for (const name of names) {
    const modelCount = models.filter((m) => providerOf(m.spec) === name).length
    rows.push({
      name,
      connected: providerConnected(name, models),
      connectable: catalogByName.has(name),
      modelCount,
    })
  }

  // Connected first (alphabetical), then unconnected (alphabetical).
  rows.sort((a, b) => {
    if (a.connected !== b.connected) return a.connected ? -1 : 1
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  })
  return rows
}

/** Re-exported from `format.ts`, which Banner shares. */
export { formatCtx }

/** Format a per-million-token price: 0.15 -> "$0.15/M". */
export function formatPrice(p: number): string {
  return `$${p.toFixed(2)}/M`
}

/**
 * Right-aligned metadata string for an entry: "200k ctx · $0.15/M · $0.60/M",
 * or a ":free" badge when both prices are present and zero. Empty when no
 * metadata is available. Exported for unit testing.
 */
export function formatModelMeta(opt: ModelOption): string {
  const parts: string[] = []
  if (typeof opt.contextLength === "number" && opt.contextLength > 0) {
    parts.push(`${formatCtx(opt.contextLength)} ctx`)
  }
  const hasPrompt = typeof opt.promptPricePerMtok === "number"
  const hasCompletion = typeof opt.completionPricePerMtok === "number"
  if (hasPrompt && hasCompletion) {
    const p = opt.promptPricePerMtok!
    const c = opt.completionPricePerMtok!
    if (p === 0 && c === 0) {
      parts.push(":free")
    } else {
      parts.push(`${formatPrice(p)} · ${formatPrice(c)}`)
    }
  } else if (hasPrompt && opt.promptPricePerMtok === 0) {
    // Only prompt price known and it is free; surface the free badge.
    parts.push(":free")
  }
  return parts.join(" · ")
}

/** Display label for an entry: the rich label if present, else the spec tail. */
export function displayLabel(opt: ModelOption): string {
  if (opt.label !== undefined && opt.label.trim().length > 0) return opt.label
  return modelOf(opt.spec)
}

export interface ModelPickerProps {
  models: ModelPickerModels
  current: string
  onSelect: (spec: string) => void
  onCancel: () => void
  /** Optional host catalog of known providers, driving the level-1 connect rows. */
  providerCatalog?: ProviderCatalogEntry[]
  /**
   * Open straight at this provider's model list (level 2) — the guided first
   * run lands here right after connecting. Unknown names fall back to level 1.
   */
  initialProvider?: string
  /**
   * Called when the user selects the "+ connect a provider…" row in level 1.
   * The host owns persistence and rerender. Optional so unwired hosts keep the
   * row hidden.
   */
  onProviderConnect?: (provider: string) => void
}

/** Title of the level-1 "+ connect" sentinel row. */
const CONNECT_ROW = "+ connect a provider…"

/**
 * Two-level model picker. Level 1 lists providers derived from the models
 * prop, showing connection status (connected = any available model). Only
 * connected providers are selectable normally; unconnected providers are
 * dimmed at the bottom. A trailing "+ connect a provider…" row, when a host
 * wired `onProviderConnect`, triggers the connect flow. Level 2 is the
 * existing per-provider model list with pagination, live filter, and metadata.
 *
 * Esc goes back one level from level 2, or closes the picker from level 1.
 */
export function ModelPicker({
  models,
  current,
  onSelect,
  onCancel,
  providerCatalog,
  onProviderConnect,
  initialProvider,
}: ModelPickerProps): React.ReactElement {
  const { columns, rows } = useTerminalSize(useStdout().stdout)
  const pageSize = Math.min(8, Math.max(1, rows - 12))
  const all = useMemo(() => normalizeModels(models), [models])
  const providers = useMemo(() => groupProviders(all, providerCatalog), [all, providerCatalog])
  // The guided first run opens the picker straight at the provider that was
  // just connected, so the flow is provider -> key -> model in one pass.
  const [provider, setProvider] = useState<string | undefined>(() => {
    if (initialProvider === undefined || !providerCatalog?.some((p) => p.name === initialProvider))
      return undefined
    return initialProvider
  })
  const [query, setQuery] = useState("")
  const [cursor, setCursor] = useState(0)

  const matches = useMemo<Array<ProviderRow | ModelOption | typeof CONNECT_ROW>>(() => {
    if (provider !== undefined) {
      return filterModels(all.filter(m => providerOf(m.spec) === provider), query)
    }
    const needle = query.trim().toLowerCase()
    const filtered = providers.filter(row => row.name.toLowerCase().includes(needle))
    return onProviderConnect && filtered.length ? [...filtered, CONNECT_ROW] : filtered
  }, [all, providers, provider, query, onProviderConnect])

  const index = Math.max(0, Math.min(cursor, matches.length - 1))
  const page = Math.floor(index / pageSize)
  const pages = pageCount(matches.length, pageSize)
  const visible = paginate(matches, page, pageSize)
  const selected = matches[index]

  function changeLevel(name?: string) {
    setProvider(name)
    setQuery("")
    setCursor(0)
  }

  useInput((input, key) => {
    if (key.escape || (key.tab && provider !== undefined)) {
      if (provider !== undefined) changeLevel()
      else onCancel()
    } else if (key.upArrow || key.downArrow) {
      if (matches.length) setCursor((index + (key.upArrow ? -1 : 1) + matches.length) % matches.length)
    } else if (key.leftArrow || key.pageUp || key.rightArrow || key.pageDown) {
      const step = key.leftArrow || key.pageUp ? -1 : 1
      setCursor(((page + step + pages) % pages) * pageSize)
    } else if (key.return) {
      if (selected === undefined) return
      if (selected === CONNECT_ROW) onProviderConnect?.("__connect__")
      else if ("spec" in selected) {
        if (selected.available) {
          onSelect(selected.spec)
        } else {
          // An unavailable model is not a dead end: Enter routes to its
          // provider's connect flow, the same path the chooser offers. pi
          // calls this /login, opencode /connect — selecting what you cannot
          // yet use must lead to setup, not silence.
          onProviderConnect?.(selected.spec.slice(0, selected.spec.indexOf("/")))
        }
      } else if (selected.connected) changeLevel(selected.name)
      else if (selected.connectable) onProviderConnect?.(selected.name)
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
      <Box gap={1}>
        <Box flexGrow={1} flexBasis={0}>
          <Text bold wrap="truncate-end">{provider === undefined ? "switch model" : `${provider} · models`}</Text>
        </Box>
        <Text dimColor>{`${selected ? index + 1 : 0}/${matches.length} · page ${page + 1}/${pages}`}</Text>
      </Box>
      <Box gap={1}>
        <Text color={theme.accent}>search</Text>
        <Box flexGrow={1} flexBasis={0}>
          <Text dimColor={!query} wrap="truncate-start">{query || (provider === undefined ? "provider" : "model or ID")}</Text>
        </Box>
      </Box>
      {!visible.length && <Text dimColor>{provider === undefined ? "no providers" : "no matches"}</Text>}
      {visible.map(row => {
        const active = row === selected
        let label: string
        let isCurrent = false
        let enabled = true
        let meta = ""
        if (row === CONNECT_ROW) {
          label = CONNECT_ROW
        } else if ("spec" in row) {
          label = displayLabel(row)
          isCurrent = row.spec === current
          enabled = row.available
          meta = row.available ? formatModelMeta(row) : "needs setup"
          if (meta.length > columns - 25) meta = meta.split(" · ")[0] ?? ""
        } else {
          label = row.name
          isCurrent = row.name === providerOf(current)
          enabled = row.connected
          meta = row.connected ? `${row.modelCount} model${row.modelCount === 1 ? "" : "s"}` : "unconnected"
        }
        return (
          <Box key={row === CONNECT_ROW ? row : "spec" in row ? row.spec : row.name} gap={1}>
            <Text color={theme.accent}>{active ? "▸" : " "}</Text>
            <Text color={theme.accent}>{isCurrent ? "●" : " "}</Text>
            <Box flexGrow={1} flexBasis={0}>
              <Text bold={active} color={active ? theme.accent : enabled ? undefined : theme.muted}
                wrap="truncate-end">{label.replace(/\s+/g, " ")}</Text>
            </Box>
            {meta && <Text dimColor>{meta}</Text>}
          </Box>
        )
      })}
      <Text dimColor>{"↑↓ move  ←→ page  enter select  "}{provider === undefined ? "esc back to chat" : "tab providers  esc back"}</Text>
    </Box>
  )
}
