import { expect, test } from "bun:test"
import { budget, measure, type Request } from "./request.ts"

const base: Request = {
  model: "local/test", configured: 8192, reserve: 1024, margin: 256,
  parts: [
    { category: "instructions", tokens: 200 },
    { category: "schemas", tokens: 100 },
    { category: "user", tokens: 80 },
    { category: "skills", tokens: 32 },
    { category: "memory", tokens: 100 },
    { category: "history", tokens: 6400, omit: "optional" },
  ],
  method: "estimated",
}

test("exact fit sends, one more token requires a fresh plan", () => {
  expect(budget(base)).toMatchObject({ decision: "send", input: 6912, available: 6912 })
  const fresh = { category: "results", tokens: 1 } as const
  const result = budget({ ...base, parts: [...base.parts, fresh] })
  expect(result).toMatchObject({ decision: "reduce", input: 6913, drop: [5] })
  expect(result.counts.results).toBe(1)
  expect(result.counts.skills).toBe(32)
})

test("lower ceiling wins in both directions", () => {
  expect(budget({ ...base, configured: 16384, server: 8192 })).toMatchObject({
    limit: 8192, source: "server",
  })
  expect(budget({ ...base, server: 16384 }).source).toBe("configured")
  expect(budget({ ...base, configured: undefined, server: 8192 }).source).toBe("server")
})

test("inferred limits retain defaults and expose uncertainty", () => {
  for (const [model, limit] of [["local/test", 200000], ["ollama/test", 32000], ["openai/gpt-5", 128000]] as const) {
    const r = budget({ ...base, configured: undefined, model })
    expect(r).toMatchObject({ source: "inferred", limit })
    expect(r.warning).toContain("configured")
  }
})

test("invalid numbers fail closed even if another valid limit exists", () => {
  for (const value of [-1, NaN, Infinity, 1.2, Number.MAX_SAFE_INTEGER + 1]) {
    for (const field of ["configured", "server", "reserve", "margin"]) {
      expect(budget({ ...base, [field]: value }).decision).toBe("blocked")
    }
    expect(budget({ ...base, parts: [{ category: "user", tokens: value }] }).decision).toBe("blocked")
  }
  expect(budget({ ...base, server: 0 }).decision).toBe("blocked")
  expect(budget({ ...base, reserve: 8192 }).decision).toBe("blocked")
})

test("mandatory content including large fresh output cannot be dropped", () => {
  const parts = [...base.parts, { category: "results" as const, tokens: 7000 }]
  expect(budget({ ...base, parts })).toMatchObject({ decision: "blocked", drop: [] })
})

test("summary input and failed or stalled reductions must stop", () => {
  const parts = [{ category: "history" as const, tokens: 7000, omit: "optional" as const }]
  expect(budget({ ...base, parts, purpose: "summary" }).decision).toBe("blocked")
  for (const previous of [null, 7000, 6999, 8000]) {
    expect(budget({ ...base, parts, previous }).decision).toBe("blocked")
  }
  expect(budget({ ...base, previous: 7000 }).decision).toBe("send")
})

test("discard duplicate excerpts first, keep user and active pair as one unit", () => {
  const parts: Request["parts"] = [
    ...base.parts, { category: "results", tokens: 20 },
    { category: "memory", tokens: 40, omit: "duplicate" },
  ]
  const r = budget({ ...base, parts })
  expect(r.drop).toEqual([7, 5])
  const reduced = parts.filter((_, i) => !r.drop.includes(i))
  expect(reduced.filter(p => p.category === "user")).toHaveLength(1)
  expect(reduced.at(-1)).toEqual(parts[6])
  expect(budget({ ...base, parts: reduced, previous: r.input }).decision).toBe("send")
})

test("tokenizer and fallback are labelled without retaining content", () => {
  const chunks = [{ category: "user" as const, text: "PRIVATE!" }]
  expect(measure(chunks).method).toBe("estimated")
  const measured = measure(chunks, text => text.length)
  expect(measured.method).toBe("tokenizer")
  const r = budget({ ...base, ...measured })
  expect(r.counts.user).toBe(8)
  expect(JSON.stringify([measured, r])).not.toContain("PRIVATE!")
})
