import { contextLimit } from "../agent/context.ts"

const categories = ["instructions", "schemas", "user", "skills", "memory", "history", "results"] as const
type Category = (typeof categories)[number]
type Chunk = { category: Category; omit?: "duplicate" | "optional" }
type Part = Chunk & { tokens: number }
type Method = "estimated" | "tokenizer"

export interface Request {
  model: string
  configured?: number
  server?: number
  reserve: number
  margin: number
  parts: readonly Part[]
  method: Method
  purpose?: "turn" | "summary"
  /** Absent for the first check. After one reduction, pass prior size or null on failure. */
  previous?: number | null
}

/** Price serialized chunks, including provider framing supplied by the caller. */
export function measure(
  chunks: readonly (Chunk & { text: string })[],
  tokenizer?: (serialized: string) => number,
): Pick<Request, "parts" | "method"> {
  return {
    method: tokenizer ? "tokenizer" : "estimated",
    parts: chunks.map(({ category, text, omit }) => ({
      category, omit, tokens: tokenizer ? tokenizer(text) : Math.ceil(text.length / 4),
    })),
  }
}

function valid(n: number, min = 0) {
  return Number.isSafeInteger(n) && n >= min
}

/**
 * A part is indivisible. Give active exchanges one mandatory results part,
 * complete older exchanges one history part each, and the latest user turn
 * its own part exactly once. Drop indices refer only to this candidate.
 * A reduce decision never authorizes sending the original or edited payload.
 */
export function budget(request: Request) {
  const { configured, server, reserve, margin, parts, method, previous } = request
  const source = server !== undefined && (configured === undefined || server < configured)
    ? "server" : configured !== undefined ? "configured" : "inferred"
  const limit = source === "server" ? server! : configured ?? contextLimit(request.model)
  const warning = source === "inferred"
    ? "Capacity inferred. Supply configured or a trusted server window before relying on this limit."
    : undefined
  const counts = Object.fromEntries(categories.map(key => [key, 0])) as Record<Category, number>
  const available = limit - reserve - margin
  let input = 0
  function result(decision: "send" | "reduce" | "blocked", reason: string, drop: number[] = []) {
    return { decision, reason, limit, source, warning, method, counts, input, available, drop }
  }
  if (!valid(limit, 1) || (configured !== undefined && !valid(configured, 1))
    || (server !== undefined && !valid(server, 1))) {
    return result("blocked", "Invalid context window")
  }
  if (!valid(reserve, 1) || !valid(margin) || available < 1) {
    return result("blocked", "Invalid reserve or margin, or no input space remains")
  }

  const duplicates: number[] = []
  const optional: number[] = []
  for (const [index, part] of parts.entries()) {
    if (!categories.includes(part.category) || !valid(part.tokens) || !valid(input + part.tokens)) {
      return result("blocked", "Invalid category or token count")
    }
    counts[part.category] += part.tokens
    input += part.tokens
    if (part.category === "skills" || part.category === "memory" || part.category === "history") {
      if (part.omit === "duplicate") duplicates.push(index)
      if (part.omit === "optional") optional.push(index)
    }
  }
  if (previous === null) return result("blocked", "Reduction failed. Shorten the request locally.")
  if (input <= available) return result("send", "Within input budget")
  if (request.purpose === "summary") return result("blocked", "Bound summary input locally first")
  if (previous !== undefined) {
    return result("blocked", input >= previous ? "Reduction made no progress" : "Reduction limit reached")
  }

  let remaining = input
  const drop: number[] = []
  for (const i of [...duplicates, ...optional]) {
    const part = parts[i]
    if (!part?.tokens) continue
    drop.push(i)
    remaining -= part.tokens
    if (remaining <= available) return result("reduce", "Remove listed excerpts and recount", drop)
  }
  return result("blocked", "Mandatory content exceeds budget. Shorten input or increase capacity.")
}
