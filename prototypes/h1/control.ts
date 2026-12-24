// Load only in the explicit comparison test process. Keep the real loop and locked
// serializer, substituting a deterministic system and injected model at their seams.
import { mock } from "bun:test"
import { createOpenAI } from "@ai-sdk/openai"
import { baseURL, description, offered, parameters, read, transport, type Host } from "./host.ts"

export async function runControl(host: Host, priorInput: number) {
  const model = createOpenAI({ baseURL, apiKey: "mock", fetch: transport(host) }).chat("fixture")
  mock.module("../../src/providers/index.ts", () => ({ resolveModel: () => model }))
  mock.module("../../src/agent/prompt.ts", () => ({ assembleSystemPrompt: () => host.system }))
  const { runAgentLoop } = await import("../../src/agent/loop.ts")
  const loop = runAgentLoop({
    sessionID: "offline", agent: "build", cwd: ".", model: "local/fixture", abort: host.signal,
    userText: host.task.request, askPermission: host.ask,
    config: { maxTurns: 2 }, retry: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0 },
    history: host.history.map(({ role, text }, i) => ({
      role, id: String(i), sessionID: "offline", parts: [{ id: String(i), type: "text", text }],
      time: { created: 0 }, usage: role === "assistant" ? { input: priorInput, output: 1 } : undefined,
    })),
    tools: offered(host) ? [{
      id: "read", description, parameters,
      async execute(args, ctx) {
        const { output } = await read({ ...host, ask: ctx.askPermission }, args)
        return { title: "read", output }
      },
    }] : [],
  })
  for await (const event of loop) {
    if (event.type === "part.delta") host.delta(event.delta)
    if (event.type === "loop.end") return event.reason
  }
  return "error"
}
