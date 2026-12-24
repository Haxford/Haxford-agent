import { COMPACTION_PROMPT } from "../../src/agent/context.ts"
import { catalogue, path, type Host, type Task } from "./host.ts"
import { inspect, prepare, type Wire } from "./prepare.ts"

const repair: Task = {
  version: 1, fixtureId: "S03", fixtureRevision: "h1-offline-v1", packRevision: "h1-synthetic-v1",
  request: "Fix count_returns so duplicate returned book titles are counted individually. Match titles exactly, including case.",
  capabilities: ["read", "check", "edit"],
}
const explain: Task = {
  ...repair, fixtureId: "S05", request: "Explain the purpose of a for loop.", capabilities: [],
}

interface Options {
  mode: "current" | "budgeted"
  explain?: boolean
  noPack?: boolean
  window?: number
  historySize?: number
  resultSize?: number
  summary?: "fail" | "stall" | "cancel"
  tool?: "deny" | "fail" | "cancel"
  cancel?: boolean
  missingUsage?: boolean
}

const usage = { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 }

function stream(signal: AbortSignal, content: string, call: boolean, cancel: boolean, report: boolean) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data: string) => controller.enqueue(new TextEncoder().encode("data: " + data + "\n\n"))
      const chunk = (delta: object, finish_reason: string | null = null) => send(JSON.stringify({
        id: "test", object: "chat.completion.chunk", created: 1, model: "fixture",
        choices: [{ index: 0, delta, finish_reason }],
        usage: finish_reason && report ? usage : undefined,
      }))
      chunk({ role: "assistant", content })
      if (cancel) {
        const timer = setTimeout(() => controller.error(Error("abort timeout")), 1500)
        signal.addEventListener("abort", () => {
          clearTimeout(timer)
          controller.error(new DOMException("aborted", "AbortError"))
        }, { once: true })
        return
      }
      if (call) {
        chunk({ tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "read", arguments: '{"path":' } }] })
        chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(path) + "}" } }] })
      }
      chunk({}, call ? "tool_calls" : "stop")
      send("[DONE]")
      controller.close()
    },
  })
  return new Response(body, { headers: { "content-type": "text/event-stream" } })
}

export function fixture(options: Options) {
  const abort = new AbortController()
  const task = structuredClone(options.explain ? explain : repair)
  if (options.noPack) task.packRevision = "empty-v1"
  const skill = options.noPack ? "" : catalogue
  const limits = { configured: options.window ?? 1536, reserve: 256, margin: 64, catalogue: skill, signal: abort.signal }
  const actions: string[] = []
  const deltas: string[] = []
  const candidates: Wire[] = []
  const sent: Wire[] = []
  const failures: string[] = []
  const calls: { id: string; purpose: "summary" | "turn"; retry: false; input: number | null;
    output: number | null; cached: null; catalogueBytes: number; bodyBytes: number }[] = []
  const observed: ReturnType<typeof inspect>[] = []
  let turns = 0
  let loaded = false
  let firstTextMs: number | null = null
  const start = performance.now()

  // Record only requests that reach the mock. Usage is from the scripted wire,
  // independent of either SDK's treatment of omitted values.
  function record(body: Wire, purpose: "summary" | "turn", reported: boolean) {
    abort.signal.throwIfAborted()
    sent.push(body)
    observed.push(inspect(body, limits, purpose))
    const system = body.messages[0]?.content
    const catalogueBytes = typeof system === "string" && system.includes(skill) ? Buffer.byteLength(skill) : 0
    let bodyBytes = 0
    for (const message of body.messages) {
      if (loaded && message.role === "tool" && message.tool_call_id === "c1" && typeof message.content === "string")
        bodyBytes += Buffer.byteLength(message.content)
    }
    calls.push({ id: String(sent.length), purpose, retry: false, catalogueBytes, bodyBytes,
      input: reported ? usage.prompt_tokens : null, output: reported ? usage.completion_tokens : null, cached: null })
  }

  const host: Host = {
    task, system: "Use only host-approved tools." + skill,
    history: [{ role: "user", text: "Earlier task" }, { role: "assistant", text: "h".repeat(options.historySize ?? 2600) }],
    signal: abort.signal,
    async ask() {
      actions.push("ask")
      if (options.tool === "cancel") abort.abort()
      return options.tool === "deny" ? "deny" : "allow"
    },
    async read() {
      actions.push("read")
      if (options.tool === "fail") throw Error("private host error")
      const body = "Reproduce before editing. Rerun the check.\n" + "r".repeat(options.resultSize ?? 2100)
      loaded = true
      return body
    },
    delta(text) {
      firstTextMs ??= performance.now() - start
      deltas.push(text)
      if (options.cancel) abort.abort()
    },
    async dispatch(raw, signal) {
      const candidate: Wire = JSON.parse(raw)
      if (candidate.model !== "fixture" || !candidate.stream) throw Error("Unexpected offline request")
      candidates.push(candidate)
      const summary = candidate.messages.at(-1)?.content === COMPACTION_PROMPT
      let body = candidate
      if (options.mode === "budgeted") {
        if (summary) throw Error("Unexpected host auto-compaction in paired fixture")
        const result = await prepare(candidate, limits, async request => {
          record(request, "summary", false)
          if (options.summary === "cancel") abort.abort()
          if (options.summary === "fail") throw Error("private mock error")
          return options.summary === "stall" ? "s".repeat(4000) : "Prior work complete."
        })
        if (!result.body) {
          failures.push(result.reason)
          throw Error("Offline preparation stopped")
        }
        body = result.body
      }
      const reported = !options.missingUsage && !options.cancel
      record(body, summary ? "summary" : "turn", reported)
      if (summary) return stream(signal, "Prior work complete.", false, false, reported)
      const call = ++turns === 1 && !options.explain && !options.noPack
      return stream(signal, call ? "start" : "end", call, !!options.cancel, reported)
    },
  }
  function evidence() {
    return {
      version: task.version, fixtureId: task.fixtureId, fixtureRevision: task.fixtureRevision,
      packRevision: task.packRevision, mode: options.mode, calls, actions, failures,
      offered: skill ? ["repair-regression"] : [], selected: actions.includes("ask") ? ["repair-regression"] : [],
      loaded: loaded ? ["repair-regression"] : [], changedPaths: [],
      firstTextMs, elapsedMs: performance.now() - start, retries: 0, corrections: null, peakBytes: null,
      estimated: observed.map(({ input, available, counts }) => ({ input, available, counts })),
    }
  }
  return { host, actions, deltas, candidates, sent, failures, calls, observed, evidence }
}
