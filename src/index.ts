#!/usr/bin/env bun
// haxo — entrypoint and wiring (coordinator-owned).
//
// Owns: CLI args, config loading, session lifecycle, user-message creation,
// loop invocation, and event plumbing into the TUI store or stdout.

// The AI SDK writes provider warnings to console.error, which corrupts the
// Ink render. It reads globalThis.AI_SDK_LOG_WARNINGS (boolean), not the env.
;(globalThis as Record<string, unknown>)["AI_SDK_LOG_WARNINGS"] = false

import { render } from "ink"
import { homedir } from "node:os"
import path from "node:path"
import React from "react"

import { compactConversation, runAgentLoop } from "./agent/loop.ts"
import { COMPACTION_MARKER, contextLimit } from "./agent/context.ts"
import {
  ensureBuiltinAgents,
  getAgents,
  globalAgentsDir,
  pickMode,
  pickModel,
  filterToolsByAllowlist,
  resolveAgent,
  type NamedAgent,
} from "./agent/agents.ts"
import { loadConfig, saveGlobalProviderCredential } from "./config/index.ts"
import { loadProjectModel, saveProjectModel } from "./config/state.ts"
import { listSkills, loadExtensibility, reloadExtensions, type ExtensibilityState } from "./extend/index.ts"
import { createAskHandler, type Mode } from "./permission/engine.ts"
import { defaultModelSpec, fetchOpenRouterCatalog, listKnownModels, listKnownModelsAsync, refreshOpenRouterCatalog, verifyProviderKey } from "./providers/index.ts"
import type { CatalogModel } from "./providers/index.ts"
import { APP_VERSION } from "./providers/attribution.ts"
import { performUpdate } from "./update.ts"
import {
  appendMessage,
  createSession,
  getSession,
  listSessions,
  loadHistory,
  updateSessionInfo,
} from "./session/store.ts"
import { allTools } from "./tools/index.ts"
import { createApprovalBridge } from "./tui/approval.ts"
import { HaxoApp } from "./tui/app.tsx"
import type { ListingRow } from "./tui/components/ListingPanel.tsx"
import type { ModelOption } from "./tui/components/ModelPicker.tsx"
import { createTuiStore } from "./tui/store.ts"
import type { HaxoConfig } from "./types/config.ts"
import type { AgentEvent, LoopEndReason } from "./types/events.ts"
import type { Message } from "./types/message.ts"
import type { SessionInfo } from "./types/session.ts"
import type { Tool } from "./types/tool.ts"

const HELP = `haxo — terminal AI agent harness

Usage:
  haxo [prompt...]          Start a session, optionally with an initial prompt
  haxo -c                   Resume the most recent session for this directory
  haxo -s <session-id>      Resume a specific session
  haxo -p "<prompt>"        Print mode: non-interactive, streams to stdout

Options:
  -m, --model <spec>           provider/model (default: last used for this project, else config)
      --mode <mode>            build | auto | plan  (default: build)
      --agent <name>           run as a named agent from .haxo/agents/ or ~/.haxo/agents/
  -p, --print                  Non-interactive print mode
  -c, --continue               Resume latest session
  -s, --session <id>           Resume session by id
  -h, --help                   Show this help
`

interface CliArgs {
  prompt: string
  model?: string
  mode: Mode
  /** True when the user passed --mode explicitly; beats a named agent's mode. */
  modeSet: boolean
  agent?: string
  print: boolean
  cont: boolean
  session?: string
  help: boolean
  version: boolean
  update: boolean
}

/** A flag's value is missing: fail fast instead of binding undefined. */
function argError(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

/** Reads the value that follows a flag, failing when the flag is last. */
function valueArg(argv: string[], i: number, flag: string): string {
  const v = argv[i]
  if (v === undefined) argError(`flag ${flag} needs a value`)
  return v
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    prompt: "",
    mode: "build",
    modeSet: false,
    print: false,
    cont: false,
    help: false,
    version: false,
    update: false,
  }
  const words: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a === "-h" || a === "--help") args.help = true
    else if (a === "-p" || a === "--print") args.print = true
    else if (a === "-c" || a === "--continue") args.cont = true
    else if (a === "-m" || a === "--model") args.model = valueArg(argv, ++i, a)
    else if (a === "-s" || a === "--session") args.session = valueArg(argv, ++i, a)
    else if (a === "-v" || a === "--version") args.version = true
    else if (a === "update") args.update = true
    else if (a === "--agent") args.agent = valueArg(argv, ++i, a)
    else if (a === "--mode") {
      const m = valueArg(argv, ++i, a)
      if (m === "build" || m === "auto" || m === "plan") {
        args.mode = m
        args.modeSet = true
      } else argError(`invalid --mode: ${m} (expected build, auto or plan)`)
    } else if (a.length > 1 && a.startsWith("-") && a !== "--") {
      argError(`unknown flag: ${a}`)
    } else words.push(a)
  }
  args.prompt = words.join(" ")
  return args
}

/** Resolve which session to open: explicit id, latest, or fresh. */
async function openSession(
  cwd: string,
  args: CliArgs,
): Promise<{ session: SessionInfo; history: Message[] }> {
  if (args.session) {
    const session = await getSession(cwd, args.session)
    if (!session) throw new Error(`session ${args.session} not found`)
    return { session, history: await loadHistory(cwd, session.id) }
  }
  if (args.cont) {
    const [latest] = await listSessions(cwd)
    if (latest) return { session: latest, history: await loadHistory(cwd, latest.id) }
  }
  const session = await createSession(cwd)
  return { session, history: [] }
}

function userMessage(sessionID: string, text: string): Message {
  return {
    id: crypto.randomUUID(),
    sessionID,
    role: "user",
    parts: [{ id: crypto.randomUUID(), type: "text", text }],
    time: { created: Date.now() },
  }
}

/**
 * Load skills, extensions and themes, and create EXTENDING.md on first run.
 * Every failure below this line is a string, so the only way this fails is a
 * programmer error — which is exactly what the catch guards against: startup
 * must not depend on a plugin loading cleanly.
 */
async function initExtensions(themeName?: string): Promise<ExtensibilityState | undefined> {
  try {
    const state = await loadExtensibility({ themeName })
    if (state.doc.created) process.stderr.write(`[extend] created ${state.doc.path}\n`)
    for (const name of state.extensions) process.stderr.write(`[extend] loaded ${name}\n`)
    for (const w of state.warnings) process.stderr.write(`[extend] ${w}\n`)
    return state
  } catch (error) {
    process.stderr.write(`[extend] ${error instanceof Error ? error.message : String(error)}\n`)
    return undefined
  }
}

/* -------------------------------------------------------------------------- */
/* Print (non-interactive) mode                                                */
/* -------------------------------------------------------------------------- */

async function runPrint(
  cwd: string,
  args: CliArgs,
  config: HaxoConfig,
  projectInstructions: string | undefined,
  namedAgent?: NamedAgent,
): Promise<number> {
  const { session, history } = await openSession(cwd, args)
  // Print mode honors the same chain as the TUI, last-used project state
  // included, so `haxo -p …` behaves like the session it continues.
  const model = pickModel(
    namedAgent,
    args.model,
    loadProjectModel(cwd),
    config.model,
    defaultModelSpec(),
  )
  if (model === undefined) {
    process.stderr.write(
      "no model configured: pass -m/--model, set model in config, " +
        "or pick one in the TUI (remembered per project)\n",
    )
    process.exit(2)
  }
  const mode = pickMode(args.mode, args.modeSet, namedAgent)

  // No UI to ask: gated actions are denied unless the mode allows them.
  const askPermission = createAskHandler({
    rules: config.permission,
    mode,
    onAsk: () => "deny",
  })

  const user = userMessage(session.id, args.prompt)
  await appendMessage(cwd, session.id, user)

  const loop = runAgentLoop({
    sessionID: session.id,
    agent: namedAgent?.name ?? "build",
    mode,
    cwd,
    userText: args.prompt,
    history,
    model,
    tools: filterToolsByAllowlist(allTools(), namedAgent),
    config,
    projectInstructions,
    ...(namedAgent?.instructions ? { agentInstructions: namedAgent.instructions } : {}),
    askPermission,
  })

  let reason: LoopEndReason = "end_turn"
  for await (const event of loop) {
    if (event.type === "part.delta") process.stdout.write(event.delta)
    else if (event.type === "message.updated" && event.message.role === "assistant")
      await appendMessage(cwd, session.id, event.message)
    else if (event.type === "part.updated" && event.part.type === "tool")
      process.stderr.write(`\n[tool:${event.part.tool}] ${event.part.state.status}\n`)
    else if (event.type === "notice") process.stderr.write(`[notice] ${event.message}\n`)
    else if (event.type === "error") process.stderr.write(`[error] ${event.message}\n`)
    else if (event.type === "loop.end") reason = event.reason
  }
  process.stdout.write("\n")
  return reason === "error" ? 1 : 0
}

/* -------------------------------------------------------------------------- */
/* Interactive TUI mode                                                        */
/* -------------------------------------------------------------------------- */

async function runTui(
  cwd: string,
  args: CliArgs,
  config: HaxoConfig,
  projectInstructions: string | undefined,
  warnings: string[],
  themeName?: string,
  namedAgent?: NamedAgent,
): Promise<void> {
  let { session, history } = await openSession(cwd, args)
  // No built-in default: undefined means "not chosen yet". The TUI starts
  // anyway — the status bar reads "no model" and the first prompt opens the
  // picker — and the choice persists per project via saveProjectModel.
  let model = pickModel(
    namedAgent,
    args.model,
    loadProjectModel(cwd),
    config.model,
    defaultModelSpec(),
  )

  const bridge = createApprovalBridge()
  const store = createTuiStore(history)
  for (const w of warnings) store.dispatch({ type: "notice", message: w })
  // The named agent's posture seeds the session; /mode still switches it.
  let mode: Mode = pickMode(args.mode, args.modeSet, namedAgent)

  // The active agent's tool allowlist, applied to the live list each prompt
  // so extension tools stay subject to it after a /reload too.
  const toolsForRun = (): Tool[] => filterToolsByAllowlist(allTools(), namedAgent)

  // Built per prompt so a /mode switch applies from the next turn on.
  const askPermission = () =>
    createAskHandler({
      rules: config.permission,
      mode,
      onAsk: (req) => bridge.askPermission(req),
    })

  let running = false
  let controller: AbortController | undefined

  const onPrompt = (text: string): void => {
    // The composer stays live during a run, so a submission that arrives
    // mid-run is queued instead of dropped. `flushQueued` (in the `finally`
    // below) re-enters this exact path once the loop goes idle, one prompt
    // at a time — never concurrently, since `running` still gates it.
    if (running) {
      if (!store.enqueue(text)) {
        store.dispatch({
          type: "notice",
          message:
            "queue is full — that prompt was not accepted. Wait for the current run, or press esc to interrupt it.",
        })
      }
      return
    }
    if (model === undefined) {
      // The app opens the picker before calling this for composer prompts;
      // this backstop covers `--prompt` startup and queued flushes.
      store.dispatch({
        type: "notice",
        message: "no model selected — pick one with /model (remembered per project)",
      })
      return
    }
    running = true
    void (async () => {
      // EVERYTHING between `running = true` and the `finally` has to be inside
      // this try. Persisting the user turn touches the disk, so it can reject
      // — a full disk, a read-only data dir — and a rejection out here would
      // leave `running` true for the life of the process: the composer keeps
      // accepting prompts, every one of them is queued, and none of them ever
      // flushes. A stuck flag is indistinguishable from a hung model, so the
      // user would have no way to tell what went wrong.
      //
      // The controller is created first for the same reason: it is what `esc`
      // aborts, and the awaits below are long enough to press it.
      controller = new AbortController()
      try {
        const user = userMessage(session.id, text)
        await appendMessage(cwd, session.id, user)
        store.dispatch({ type: "message.updated", message: user })
        history.push(user)

        if (session.title === "Untitled session") {
          session = { ...session, title: text.slice(0, 60) }
          await updateSessionInfo(cwd, session)
        }

        for await (const event of runAgentLoop({
          sessionID: session.id,
          agent: namedAgent?.name ?? "build",
          // Subagents and permission checks inherit this mode.
          mode,
          cwd,
          // The user turn is already the tail of history — passing it again
          // as userText would duplicate it in the request.
          userText: "",
          history: [...history],
          model,
          tools: toolsForRun(),
          config,
          projectInstructions,
          ...(namedAgent?.instructions
            ? { agentInstructions: namedAgent.instructions }
            : {}),
          askPermission: askPermission(),
          abort: controller.signal,
        })) {
          store.dispatch(event)
          // Persist every assistant message snapshot and the compaction
          // summary (role user, synthetic) — appendMessage dedupes by id.
          if (event.type === "message.updated") {
            await appendMessage(cwd, session.id, event.message)
            // The compaction summary replaces everything before it in memory
            // too — the same trim loadHistory applies on resume. Without it
            // the pressure check re-trips and re-summarizes on every prompt.
            if (event.message.parts.some(
              (p) => p.type === "text" && p.text.startsWith(COMPACTION_MARKER),
            )) {
              history = [event.message]
            } else {
              history = history.map((m) => (m.id === event.message.id ? event.message : m))
              if (!history.some((m) => m.id === event.message.id))
                history.push(event.message)
            }
          }
        }
      } catch (error) {
        store.dispatch({
          type: "error",
          message: error instanceof Error ? error.message : String(error),
        })
      } finally {
        controller = undefined
        running = false
        // Flush one queued prompt through this same path, whatever the run's
        // outcome — a deliberate abort still flushes, since the user queued
        // it expecting it to run once the interrupted turn was out of the
        // way, not for it to be silently dropped. `running` is already false
        // here, so this re-entry runs the loop rather than re-queuing.
        const next = store.dequeue()
        if (next !== undefined) onPrompt(next)
      }
    })()
  }

  const onCompact = (): void => {
    // No model, nothing to compact into a summary with.
    if (running || history.length === 0 || model === undefined) return
    void (async () => {
      try {
        const { summary } = await compactConversation({
          sessionID: session.id,
          history: [...history],
          model,
          cwd,
          config,
          projectInstructions,
        })
        await appendMessage(cwd, session.id, summary)
        // Context becomes summary + recent tail; dropping the summarized
        // messages here keeps repeated /compact from accumulating summaries.
        history = [summary, ...history.slice(-2)]
        store.reset(history)
        store.dispatch({ type: "notice", message: "context compacted" })
      } catch (error) {
        store.dispatch({
          type: "error",
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })()
  }

  // /reload — rescan all three extension directories. The system prompt reads
  // the skill index live from the extend module, so new skills are advertised
  // from the very next turn without any further wiring.
  const onReload = (): void => {
    if (running) return
    void (async () => {
      try {
        const [state] = await Promise.all([
          reloadExtensions({ themeName }),
          getAgents(cwd).then(({ warnings }) => {
            for (const w of warnings) store.dispatch({ type: "notice", message: w })
          }),
        ])
        const n = state.extensions.length
        store.setHint(`reloaded ${n} extension${n === 1 ? "" : "s"}`)
      } catch (error) {
        store.dispatch({
          type: "error",
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })()
  }

  /**
   * Where a loaded file came from, as a user would type it.
   *
   * The whole point of showing a source is that the user can go and edit the
   * thing, so an absolute path with their home directory spelled out is worse
   * than the `~/…` they would type themselves. A path under the project shows
   * relative to it, which is how it appears in the repository.
   */
  const displayDir = (file: string): string => {
    const dir = path.dirname(file)
    const home = homedir()
    if (dir === cwd || dir.startsWith(`${cwd}/`)) {
      return `./${path.relative(cwd, dir)}` || "."
    }
    if (dir === home || dir.startsWith(`${home}/`)) {
      return `~/${path.relative(home, dir)}`
    }
    return dir
  }

  // /skills — read straight off the extend module's live index, which is what
  // the system prompt reads too, so a /reload is reflected here with no wiring
  // between the two. No scanning happens on this path.
  const listSkillRows = (): ListingRow[] =>
    listSkills().map((skill) => ({
      name: skill.name,
      description: skill.description,
      source: displayDir(skill.path),
    }))

  // /agents — the same scan the loop uses. Warnings (an unreadable file, a
  // skipped symlink) surface as notices rather than being swallowed, since a
  // missing agent is exactly what the user opened this listing to explain.
  const listAgentRows = async (): Promise<ListingRow[]> => {
    const { agents, warnings } = await getAgents(cwd)
    for (const w of warnings) store.dispatch({ type: "notice", message: w })
    return agents.map((agent) => ({
      name: agent.name,
      description: agent.description,
      source: `${displayDir(agent.path)} (${agent.source})`,
    }))
  }

  // Model picker contents: curated per-provider lists (availability-honest)
  // enriched + extended by the live OpenRouter catalog (label/ctx/pricing).
  // Offline or unauthenticated, the picker degrades to the curated list.
  //
  // Availability is recomputed per render inside buildElement: daemon-backed
  // providers (ollama, llama.cpp) only count as available once a probe has
  // answered, and probes started by the first render land later — a snapshot
  // taken here would pin them to "unconnected" until restart. The catalog
  // fetch is deliberately not awaited: it must never delay the first paint,
  // so the picker starts on the curated list and re-renders when it lands.
  let catalog: CatalogModel[] = []
  let bySpec = new Map(catalog.map((c) => [c.spec, c] as const))
  void fetchOpenRouterCatalog().then((models) => {
    if (models.length === 0) return
    catalog = models
    bySpec = new Map(catalog.map((c) => [c.spec, c] as const))
    app.rerender(buildElement())
  })

  // `app` is assigned by the render call below; callbacks only fire after
  // that, so closing over it is safe.
  const buildElement = (): React.ReactElement => {
    // Recomputed per render: /connect and settled probes change availability
    // at runtime.
    const curated = listKnownModels(config)
    const runtimeConnected = new Set(
      curated.filter((m) => m.available).map((m) => m.spec.slice(0, m.spec.indexOf("/"))),
    )
    const openrouterReady = curated.some(
      (m) => m.available && m.spec.startsWith("openrouter/"),
    )
    const curatedSpecs = new Set([
      ...(model === undefined ? [] : [model]),
      ...curated.map((m) => m.spec),
    ])
    const providerCatalog = [...new Set(
      [...curated, ...catalog].map((m) => m.spec.slice(0, m.spec.indexOf("/"))),
    )]
      .map((name) => ({ name, connected: runtimeConnected.has(name) }))
      .sort((a, b) => Number(b.connected) - Number(a.connected) || a.name.localeCompare(b.name))
    const models: ModelOption[] = [
      ...[...curatedSpecs].map((spec) => {
        const known = curated.find((m) => m.spec === spec)
        return {
          spec,
          available: known?.available ?? true,
          ...(bySpec.get(spec) ?? {}),
        }
      }),
      ...catalog
        .filter((c) => !curatedSpecs.has(c.spec))
        .map((c) => ({
          ...c,
          available:
            openrouterReady ||
            runtimeConnected.has(c.spec.slice(0, c.spec.indexOf("/"))),
        })),
    ]
    if (model !== undefined && !models.some((m) => m.spec === model)) {
      models.unshift({ spec: model, available: true })
    }
    return React.createElement(HaxoApp, {
      store,
      bridge,
      model: model ?? "",
      mode,
      contextLimit: contextLimit(model ?? ""),
      models,
      providerCatalog,
      onModelChange: (spec: string) => {
        model = spec
        // Persist per-project so the choice survives restarts.
        void saveProjectModel(cwd, spec)
        app.rerender(buildElement())
      },
      onConnectProvider: (provider, apiKey, baseURL) => {
        void (async () => {
          try {
            await saveGlobalProviderCredential(provider, apiKey, baseURL)
            if (!config.providers) config.providers = {}
            config.providers[provider] = { apiKey, ...(baseURL ? { baseURL } : {}) }
            // A freshly-authed OpenRouter key unlocks its live catalog: bypass
            // the cache and re-fetch so the picker shows the new models on the
            // next rerender. Other providers only flip availability, which the
            // per-render availability recompute already covers.
            if (provider === "openrouter") {
              catalog = await refreshOpenRouterCatalog()
              bySpec = new Map(catalog.map((c) => [c.spec, c] as const))
            }
            // Transient status hint, NOT a transcript notice — same role mode
            // switches play via the persistent status bar, but time-boxed (2s).
            store.setHint(`${provider} connected`)
            app.rerender(buildElement())
          } catch (error) {
            store.dispatch({
              type: "error",
              message: error instanceof Error ? error.message : String(error),
            })
          }
        })()
      },
      verifyProviderKey: (provider, apiKey, baseURL) =>
        verifyProviderKey(provider, apiKey, baseURL),
      onModeChange: (m) => {
        mode = m
        app.rerender(buildElement())
      },
      onAbort: () => {
        controller?.abort()
        bridge.cancel()
      },
      onCompact,
      onReload,
      listSkills: listSkillRows,
      listAgents: listAgentRows,
      onPrompt,
      onExit: () => {
        bridge.cancel()
        app.unmount()
        process.exit(0)
      },
      onNewSession: () => {
        if (running) return
        void (async () => {
          session = await createSession(cwd)
          history = []
          store.reset([])
        })()
      },
      listSessions: () => listSessions(cwd),
      onResumeSession: (id: string) => {
        if (running) return
        void (async () => {
          const s = await getSession(cwd, id)
          if (!s) return
          session = s
          history = await loadHistory(cwd, id)
          store.reset(history)
        })()
      },
    })
  }

  const app = render(buildElement())

  // The first synchronous render read availability before any daemon probe
  // (ollama, llama.cpp) could answer, and the catalog fetch is still in
  // flight. Once both settle, rerender once so the picker tells the truth
  // without waiting for an unrelated keystroke.
  void Promise.all([listKnownModelsAsync(config), fetchOpenRouterCatalog()])
    .then(() => app.rerender(buildElement()))

  if (args.prompt) onPrompt(args.prompt)
}

/* -------------------------------------------------------------------------- */

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    process.stdout.write(HELP)
    return
  }
  if (args.version) {
    process.stdout.write(`haxo ${APP_VERSION}\n`)
    return
  }
  if (args.update) {
    const result = await performUpdate()
    process.stdout.write(`${result.message}\n`)
    process.exitCode = result.ok ? 0 : 1
    return
  }

  const cwd = process.cwd()
  const { config, projectInstructions, warnings, theme } = await loadConfig(cwd)

  for (const w of warnings) process.stderr.write(`[security] ${w}\n`)

  // Skills/extensions/themes before either mode: the system prompt reads the
  // skill index from this load. Failures are strings — see initExtensions.
  const extensions = await initExtensions(theme)

  // Named agents: scaffold the built-in examples on first run, then scan
  // both directories. Same contract as extensions — warnings, never crashes.
  const agentWarnings: string[] = []
  let namedAgent: NamedAgent | undefined
  try {
    for (const file of await ensureBuiltinAgents(globalAgentsDir())) {
      process.stderr.write(`[agents] created ${file}\n`)
    }
    const selected = await resolveAgent(cwd, args.agent)
    agentWarnings.push(...selected.warnings)
    namedAgent = selected.agent
    if (namedAgent !== undefined) {
      process.stderr.write(`[agents] using ${namedAgent.name} (${namedAgent.source})\n`)
    }
  } catch (error) {
    agentWarnings.push(error instanceof Error ? error.message : String(error))
  }
  for (const w of agentWarnings) process.stderr.write(`[agents] ${w}\n`)

  if (args.print) {
    if (!args.prompt) {
      process.stderr.write("print mode requires a prompt\n")
      process.exit(2)
    }
    process.exit(await runPrint(cwd, args, config, projectInstructions, namedAgent))
  }

  if (!process.stdout.isTTY) {
    process.stderr.write("interactive mode requires a TTY; use -p for print mode\n")
    process.exit(2)
  }
  await runTui(cwd, args, config, projectInstructions, [
    ...warnings,
    ...(extensions?.warnings ?? []),
    ...agentWarnings,
  ], theme, namedAgent)
}

main().catch((error) => {
  process.stderr.write(`fatal: ${error instanceof Error ? error.message : error}\n`)
  process.exit(1)
})
