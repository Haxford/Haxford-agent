import { COMPACTION_MARKER, COMPACTION_PROMPT } from "../../src/agent/context.ts"
import { budget, measure, type Request } from "../../src/budget/request.ts"

// Narrow, in-memory Chat Completions fixture. No session or provider contracts.
interface Message {
  role: "system" | "user" | "assistant" | "tool"
  content?: unknown
  tool_calls?: readonly { id: string }[]
  tool_call_id?: string
}

export interface Wire {
  model: string
  stream: boolean
  messages: readonly Message[]
  tools?: readonly unknown[]
  max_tokens?: number
  max_completion_tokens?: number
}

export interface Limits extends Pick<Request, "configured" | "server" | "reserve" | "margin"> {
  signal: AbortSignal
  catalogue?: string
}

type Plan = ReturnType<typeof budget>
interface Prepared {
  body?: Wire
  reason: string
  plans: Plan[]
}

function paired(messages: Wire["messages"]) {
  const pending = new Set<string>()
  for (const message of messages) {
    if (message.role === "tool") {
      if (!message.tool_call_id || !pending.delete(message.tool_call_id)) return false
      continue
    }
    if (pending.size) return false
    for (const call of message.tool_calls ?? []) {
      if (message.role !== "assistant" || !call.id || pending.has(call.id)) return false
      pending.add(call.id)
    }
  }
  return pending.size === 0
}

// Partition the compact JSON including commas, escaping and provider fields.
// Rounding up per fragment is deliberate. This remains an estimate of model input.
export function inspect(body: Wire, limits: Limits, purpose: Request["purpose"] = "turn", previous?: number | null) {
  const { messages, tools, ...fields } = body
  const latest = messages.findLastIndex(m => m.role === "user")
  const chunks: Parameters<typeof measure>[0][number][] = []
  const framing = JSON.stringify(fields).slice(0, -1) + ',"messages":[]}'
  if (tools) chunks.push({ category: "schemas", text: ',"tools":' + JSON.stringify(tools) })
  chunks.push({ category: "instructions", text: framing })
  const catalogue = limits.catalogue && JSON.stringify(limits.catalogue).slice(1, -1)
  const system = JSON.stringify(messages[0])
  if (catalogue && system.includes(catalogue)) {
    chunks.push({ category: "skills", text: catalogue })
    chunks.push({ category: "instructions", text: system.replace(catalogue, "") })
  } else chunks.push({ category: "instructions", text: system })
  // A drop index must never refer to only half of a tool exchange.
  const group = (start: number, end?: number) =>
    messages.slice(start, end).map(m => "," + JSON.stringify(m)).join("")
  chunks.push({ category: "history", text: group(1, latest), omit: "optional" })
  chunks.push({ category: "user", text: group(latest, latest + 1) })
  chunks.push({ category: "results", text: group(latest + 1) })
  return budget({ ...limits, model: "local/" + body.model, purpose, previous, ...measure(chunks) })
}

/** One reduction at most. Summarize only complete older turns, never the active suffix. */
export async function prepare(
  candidate: Wire,
  limits: Limits,
  summarize: (request: Wire, signal: AbortSignal) => Promise<string>,
): Promise<Prepared> {
  const plans: Plan[] = []
  const stop = (reason: string): Prepared => ({ reason, plans })
  const { signal, reserve } = limits
  if (signal.aborted) return stop("cancelled")
  const { messages, max_tokens: _ceiling, max_completion_tokens: _alt, ...fields } = candidate
  const system = messages[0]
  const latest = messages.findLastIndex(m => m.role === "user")
  if (system?.role !== "system" || messages.slice(1).some(m => m.role === "system") || latest < 1)
    return stop("Expected one leading system and a user request")
  if (!paired(messages)) return stop("Incomplete tool pair")

  // A caller-supplied output cap (either Chat Completions spelling) is a hard
  // ceiling on every dispatch, including the summary. Keep the stricter of it
  // and the reserve; never dispatch on an invalid cap.
  const caps = [candidate.max_tokens, candidate.max_completion_tokens]
    .filter((n): n is number => n !== undefined)
  if (caps.some(n => !Number.isSafeInteger(n) || n < 1)) return stop("Invalid output cap")
  const cap = Math.min(reserve, ...caps)

  // Only deduplicate the host's exact repeated catalogue suffix. Never infer
  // duplicates from repeated user turns, tool output or arbitrary instructions.
  const suffix = limits.catalogue
  const fixed = suffix && typeof system.content === "string" && system.content.endsWith(suffix + suffix)
    ? { ...system, content: system.content.slice(0, -suffix.length) }
    : system
  const body = { ...fields, max_tokens: cap, messages: [fixed, ...messages.slice(1)] }
  const initial = inspect(body, limits)
  plans.push(initial)
  if (initial.decision === "send") return { body, plans, reason: initial.reason }
  if (initial.decision === "blocked") return stop(initial.reason)

  const summary: Wire = {
    model: body.model, stream: true, max_tokens: cap,
    messages: [fixed, ...messages.slice(1, latest), { role: "user", content: COMPACTION_PROMPT }],
  }
  const check = inspect(summary, limits, "summary")
  plans.push(check)
  if (check.decision !== "send") return stop(check.reason)
  let text = ""
  try {
    text = (await summarize(summary, signal)).trim()
  } catch {
    // Keep raw transport errors out of model input and reports.
  }
  if (signal.aborted) return stop("cancelled")
  const reduced: Wire = {
    ...body,
    messages: [fixed, { role: "user", content: COMPACTION_MARKER + "\n\n" + text }, ...messages.slice(latest)],
  }
  const final = inspect(reduced, limits, "turn", text ? initial.input : null)
  plans.push(final)
  return final.decision === "send" ? { body: reduced, plans, reason: final.reason } : stop(final.reason)
}
