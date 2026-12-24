import { expect, test } from "bun:test"
import { COMPACTION_PROMPT } from "../../src/agent/context.ts"
import { runControl } from "./control.ts"
import { fixture } from "./fixture.ts"
import { catalogue, path, read, transport } from "./host.ts"
import { runPi } from "./pi.ts"

for (const runtime of ["vercel", "pi"] as const) {
  async function replay(options: Parameters<typeof fixture>[0]) {
    const run = fixture(options)
    const outcome = await (runtime === "pi" ? runPi(run.host) : runControl(run.host, 7))
    return { ...run, outcome }
  }

  test(runtime + " | same candidates, fresh read crosses limit, bounded summary retains pair", async () => {
    const current = await replay({ mode: "current" })
    const budgeted = await replay({ mode: "budgeted" })
    for (const run of [current, budgeted]) {
      expect(run.outcome).toBe("end_turn")
      expect(run.deltas).toEqual(["start", "end"])
      expect(run.actions).toEqual(["ask", "read"])
      const last = run.sent.at(-1)!
      expect(last.messages.filter(m => m.content === run.host.task.request)).toHaveLength(1)
      expect(last.messages.filter(m => m.tool_calls?.[0]?.id === "c1")).toHaveLength(1)
      expect(last.messages.filter(m => m.tool_call_id === "c1")).toHaveLength(1)
      expect(last.messages.at(-1)?.content).toContain("Reproduce before editing")
      expect(run.observed.at(-1)?.counts.results).toBeGreaterThan(500)
      expect(run.observed[0]?.counts.skills).toBeGreaterThan(0)
      expect(JSON.stringify(run.evidence())).not.toContain(run.host.task.request)
      expect(JSON.stringify(run.evidence())).not.toContain("Reproduce")
      console.log(JSON.stringify({ runtime, ...run.evidence() }))
    }
    expect(budgeted.candidates).toEqual(current.candidates)
    expect(current.calls.map(c => c.purpose)).toEqual(["turn", "turn"])
    expect(current.observed[1]!.input).toBeGreaterThan(current.observed[1]!.available)
    expect(budgeted.calls.map(c => c.purpose)).toEqual(["turn", "summary", "turn"])
    expect(budgeted.sent[1]?.tools).toBeUndefined()
    expect(budgeted.sent[1]?.messages.at(-1)?.content).toBe(COMPACTION_PROMPT)
    expect(budgeted.sent[1]?.messages.some(m => m.content === budgeted.host.task.request)).toBe(false)
    expect(budgeted.sent.every(body => body.max_tokens === 256 && body.max_completion_tokens === undefined)).toBe(true)
    expect(budgeted.observed.every(plan => plan.decision === "send")).toBe(true)
    expect(budgeted.calls.map(c => c.input)).toEqual([7, null, 7])
  })

  test(runtime + " | block oversized mandatory results, no second dispatch", async () => {
    const run = await replay({ mode: "budgeted", resultSize: 9000 })
    expect(run.outcome).toBe("error")
    expect(run.sent).toHaveLength(1)
    expect(run.actions).toEqual(["ask", "read"])
    expect(run.failures[0]).toContain("Mandatory")
    expect(run.candidates[1]?.messages.at(-1)?.content).toContain("[truncated, see " + path + "]")
  })

  test(runtime + " | no oversized summary, no resend on failed, cancelled or stalled reduction", async () => {
    const huge = await replay({ mode: "budgeted", historySize: 8000 })
    expect(huge.sent).toHaveLength(0)
    expect(huge.failures[0]).toContain("Bound summary")
    for (const summary of ["fail", "cancel", "stall"] as const) {
      const run = await replay({ mode: "budgeted", summary })
      expect(run.calls.map(c => c.purpose)).toEqual(["turn", "summary"])
      expect(run.outcome).toBe(summary === "cancel" ? "aborted" : "error")
      expect(run.failures[0]).toContain(summary === "stall" ? "no progress" : summary === "cancel" ? "cancelled" : "failed")
      expect(run.deltas).toEqual(["start"])
    }
  })

  test(runtime + " | host denies or fails with string result, cancellation prevents read", async () => {
    for (const tool of ["deny", "fail", "cancel"] as const) {
      const run = await replay({ mode: "budgeted", tool, missingUsage: true })
      expect(run.actions).toEqual(tool === "fail" ? ["ask", "read"] : ["ask"])
      expect(run.calls.every(c => c.input === null && c.output === null)).toBe(true)
      if (tool === "cancel") {
        expect(run.sent).toHaveLength(1)
        expect(run.outcome).toBe("aborted")
      } else {
        expect(run.outcome).toBe("end_turn")
        expect(run.sent.at(-1)?.messages.at(-1)?.content).toBe(tool === "deny" ? "error: read denied" : "error: read failed")
      }
    }
  })

  test(runtime + " | cancel after first delta with no continuation", async () => {
    for (const mode of ["current", "budgeted"] as const) {
      const run = await replay({ mode, cancel: true })
      expect(run.outcome).toBe("aborted")
      expect(run.deltas).toEqual(["start"])
      expect(run.sent).toHaveLength(1)
      expect(run.actions).toEqual([])
      expect(run.calls[0]?.input).toBeNull()
    }
  })

  test(runtime + " | explanation offers no workspace tools, no skill loaded with or without index", async () => {
    for (const noPack of [true, false]) {
      for (const mode of ["budgeted", "current"] as const) {
        const run = await replay({ mode, noPack, explain: true })
        expect(run.outcome).toBe("end_turn")
        expect(run.actions).toEqual([])
        expect(run.sent).toHaveLength(1)
        expect(run.sent[0]?.tools ?? []).toHaveLength(0)
        expect(run.calls[0]).toMatchObject({ catalogueBytes: noPack ? 0 : Buffer.byteLength(catalogue), bodyBytes: 0 })
        expect(run.observed[0]!.counts.skills > 0).toBe(!noPack)
      }
    }
  })
}

test("locked loop auto-summary captures the entire context without tools or a response cap", async () => {
  const run = fixture({ mode: "current", historySize: 8000, explain: true })
  expect(await runControl(run.host, 190_000)).toBe("end_turn")
  expect(run.calls.map(c => c.purpose)).toEqual(["summary", "turn"])
  const summary = run.sent[0]!
  expect(summary.messages.at(-2)?.content).toBe(run.host.task.request)
  expect(summary.tools).toBeUndefined()
  expect(summary.max_tokens).toBeUndefined()
  expect(run.observed[0]?.decision).toBe("blocked")
})

test("no fallback route, and a skill cannot add a capability", async () => {
  const run = fixture({ mode: "budgeted" })
  await expect(transport(run.host)("https://example.invalid/v1/chat/completions", {
    method: "POST", signal: run.host.signal, body: "{}",
  })).rejects.toThrow("Unexpected offline route")
  expect(run.sent).toHaveLength(0)
  run.host.task.capabilities = []
  expect((await read(run.host, { path })).isError).toBe(true)
  expect(run.actions).toEqual([])
})

test("Pi and Vercel receive identical logical fixtures in both orders", async () => {
  for (const mode of ["budgeted", "current"] as const) {
    const control = fixture({ mode })
    const pi = fixture({ mode })
    if (mode === "budgeted") {
      await runPi(pi.host)
      await runControl(control.host, 7)
    } else {
      await runControl(control.host, 7)
      await runPi(pi.host)
    }
    const logical = (run: typeof pi) => run.sent.map(body => ({
      model: body.model, stream: body.stream, toolCount: body.tools?.length ?? 0,
      messages: body.messages.map(m => [m.role, m.content, m.tool_call_id, m.tool_calls?.map(call => call.id)]),
    }))
    expect(logical(pi)).toEqual(logical(control))
    expect(pi.calls).toEqual(control.calls)
    expect(pi.calls.at(-1)?.bodyBytes).toBe(2143)
    expect(pi.evidence().loaded).toEqual(["repair-regression"])
    expect(pi.calls.every(call => call.catalogueBytes === Buffer.byteLength(catalogue))).toBe(true)
  }
})
