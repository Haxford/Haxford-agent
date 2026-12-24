import { expect, test } from "bun:test"
import { inspect, prepare, type Wire } from "./prepare.ts"
import { COMPACTION_MARKER, COMPACTION_PROMPT } from "../../src/agent/context.ts"

const system = { role: "system", content: "fixed" } as const
const user = { role: "user", content: "latest" } as const
const pair = [
  { role: "assistant", tool_calls: [{ id: "a" }, { id: "b" }] },
  { role: "tool", tool_call_id: "a", content: "fresh" },
  { role: "tool", tool_call_id: "b", content: "new" },
] as const
const old = [{ role: "user", content: "earlier" }, { role: "assistant", content: "o".repeat(1200) }] as const
const body: Wire = {
  model: "fixture", stream: true, tools: [{ name: "read", description: "d".repeat(1200) }],
  messages: [system, ...old, user, ...pair],
}
const limits = { configured: 800, reserve: 128, margin: 32, signal: new AbortController().signal }
const fail = async (): Promise<string> => { throw Error("fixture failure") }

test("recount serialized framing, escaped content, schemas and capped output", async () => {
  const raw = { ...body, messages: [system, { ...user, content: 'escaped " 🐝\n' }] }
  const result = await prepare(raw, limits, fail)
  if (!result.body) throw Error(result.reason)
  const final = inspect(result.body, limits)
  expect(final.method).toBe("estimated")
  expect(final.input).toBeGreaterThanOrEqual(Math.ceil(JSON.stringify(result.body).length / 4))
  expect(final.counts.schemas).toBeGreaterThan(300)
  expect(result.body.max_tokens).toBe(limits.reserve)
  const exact = { ...limits, configured: final.input + limits.reserve + limits.margin }
  expect((await prepare(raw, exact, fail)).body).toBeDefined()
  expect((await prepare(raw, { ...exact, server: exact.configured - 1 }, fail)).body).toBeUndefined()
})

test("a stricter caller output cap wins, both spellings, invalid caps never dispatch", async () => {
  const sent: Wire[] = []
  const brief = async (summary: Wire) => { sent.push(summary); return "short" }
  const low = await prepare({ ...body, max_tokens: 24 }, limits, brief)
  expect(low.body?.max_tokens).toBe(24)
  const high = await prepare({ ...body, max_tokens: 4096 }, limits, brief)
  expect(high.body?.max_tokens).toBe(limits.reserve)
  const alt = await prepare({ ...body, max_completion_tokens: 24 }, limits, brief)
  expect(alt.body?.max_tokens).toBe(24)
  expect(alt.body?.max_completion_tokens).toBeUndefined()
  const both = await prepare({ ...body, max_tokens: 96, max_completion_tokens: 24 }, limits, brief)
  expect(both.body?.max_tokens).toBe(24)
  for (const cap of [0, -1, 2.5, Number.NaN]) {
    const result = await prepare({ ...body, max_tokens: cap }, limits, fail)
    expect(result.body).toBeUndefined()
    expect(result.reason).toContain("output cap")
    expect(result.plans).toHaveLength(0)
  }
  expect(sent[0]?.max_tokens).toBe(24)
  expect(sent[0]?.max_completion_tokens).toBeUndefined()
  expect(low.body?.messages.slice(-4)).toEqual([user, ...pair])
  expect(sent[0]?.messages.at(-1)?.content).toBe(COMPACTION_PROMPT)
})

test("one bounded summary of old turns, latest user and active batch kept exactly once", async () => {
  const sent: Wire[] = []
  const result = await prepare(body, limits, async summary => {
    sent.push(summary)
    return "short"
  })
  expect(sent).toHaveLength(1)
  expect(sent[0]?.messages).toEqual([system, ...old, { role: "user", content: COMPACTION_PROMPT }])
  expect(sent[0]?.tools).toBeUndefined()
  expect(sent[0]?.max_tokens).toBe(limits.reserve)
  expect(result.body?.messages).toEqual([system, { role: "user", content: COMPACTION_MARKER + "\n\nshort" }, user, ...pair])
  expect(result.plans.map(p => p.decision)).toEqual(["reduce", "send", "send"])
  expect(result.plans.at(-1)?.counts.results).toBeGreaterThan(0)
  expect(JSON.stringify(result.plans)).not.toContain("fresh")
  expect(body.messages).toEqual([system, ...old, user, ...pair])
})

test("no dispatch for oversized summary, invalid limits or oversized active evidence", async () => {
  let calls = 0
  const summarize = async () => { calls++; return "unused" }
  const huge = { role: "assistant", content: "x".repeat(5000) } as const
  for (const messages of [[system, ...old, huge, user], [system, ...old, user, ...pair, huge]]) {
    const result = await prepare({ ...body, messages }, limits, summarize)
    expect(result.body).toBeUndefined()
    expect(result.plans.at(-1)?.decision).toBe("blocked")
  }
  expect((await prepare(body, { ...limits, configured: -1 }, summarize)).body).toBeUndefined()
  expect(calls).toBe(0)
})

test("a failed, empty, larger or insufficient summary never authorizes a resend", async () => {
  for (const [answer, reason] of [[null, "failed"], [" ", "failed"], ["x".repeat(1500), "no progress"],
    ["x".repeat(1080), "limit reached"]] as const) {
    let count = 0
    const result = await prepare(body, limits, async () => { count++; return answer ?? fail() })
    expect(result.reason).toContain(reason)
    expect(result.body).toBeUndefined()
    expect(count).toBe(1)
  }
})

test("abort during summary and before preparation", async () => {
  const controller = new AbortController()
  let calls = 0
  for (let i = 0; i < 2; i++) {
    const result = await prepare(body, { ...limits, signal: controller.signal }, async () => {
      calls++
      controller.abort()
      return "short"
    })
    expect(result.reason).toBe("cancelled")
    expect(result.body).toBeUndefined()
  }
  expect(calls).toBe(1)
})

test("reject missing, duplicate, mismatched and orphan tool results even across a user boundary", async () => {
  for (const tail of [[pair[0]], [pair[1]], [pair[0], pair[1], pair[1]], [pair[0], user, pair[1], pair[2]],
    [pair[0], pair[1], { ...pair[2], tool_call_id: "other" }], [{ ...pair[0], tool_calls: [{ id: "a" }, { id: "a" }] }]]) {
    expect((await prepare({ ...body, messages: [system, user, ...tail] }, limits, fail)).reason).toContain("pair")
  }
})

test("deduplicate only the host catalogue and preserve an older tool batch at the summary boundary", async () => {
  const catalogue = "\nrepair — reproduce"
  const duplicate = { ...system, content: system.content + catalogue + catalogue }
  const once = { ...system, content: system.content + catalogue }
  const request = { ...body, messages: [duplicate, ...old, ...pair, user, ...pair] }
  const result = await prepare(request, { ...limits, catalogue }, async summary => {
    expect(summary.messages).toEqual([once, ...old, ...pair, { role: "user", content: COMPACTION_PROMPT }])
    return "earlier read"
  })
  expect(result.body?.messages[0]).toEqual(once)
  expect(result.body?.messages.slice(-4)).toEqual([user, ...pair])
  expect(result.plans[0]?.drop).toHaveLength(1)
})
