import { Agent, type AgentTool } from "@earendil-works/pi-agent-core"
import type { Message, Model } from "@earendil-works/pi-ai"
import { streamSimple } from "@earendil-works/pi-ai/api/openai-completions"
import { z } from "zod"
import { baseURL, description, offered, parameters, read, transport, type Host } from "./host.ts"

const model: Model<"openai-completions"> = {
  id: "fixture", name: "fixture", api: "openai-completions", provider: "mock",
  baseUrl: baseURL, reasoning: false, input: ["text"], contextWindow: 8192, maxTokens: 512,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  compat: { supportsDeveloperRole: false, maxTokensField: "max_tokens" },
}

function skillReader(host: Host): AgentTool {
  return {
    name: "read", label: "read", description, parameters: z.toJSONSchema(parameters),
    async execute(_, args) {
      const { output, isError } = await read(host, args)
      return { content: [{ type: "text", text: output }], details: undefined, isError }
    },
  }
}

// Synthetic history only. Pi requires numeric usage here. Never use these zeros as measurements.
function history(host: Host): Message[] {
  return host.history.map(({ role, text }): Message => role === "user"
    ? { role, content: text, timestamp: 0 }
    : {
        role, content: [{ type: "text", text }], timestamp: 0, stopReason: "stop",
        api: model.api, model: model.id, provider: model.provider,
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      })
}

export async function runPi(host: Host) {
  if (host.signal.aborted) return "aborted"
  let remaining = 2
  const agent = new Agent({
    initialState: { model, systemPrompt: host.system, tools: offered(host) ? [skillReader(host)] : [] },
    toolExecution: "sequential",
    streamFn: (_, context, options) => {
      if (remaining-- <= 0) throw Error("Offline turn limit")
      host.signal.throwIfAborted()
      return streamSimple(model, context, {
        signal: options?.signal, apiKey: "mock", fetch: transport(host), maxRetries: 0,
        transport: "sse", cacheRetention: "none",
      })
    },
  })
  const abort = () => agent.abort()
  host.signal.addEventListener("abort", abort, { once: true })
  const unsubscribe = agent.subscribe(event => {
    if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta")
      host.delta(event.assistantMessageEvent.delta)
  })
  try {
    await agent.prompt([...history(host), { role: "user", content: host.task.request, timestamp: 0 }])
    const last = agent.state.messages.at(-1)
    if (host.signal.aborted) return "aborted"
    return last?.role === "assistant" && last.stopReason === "stop" ? "end_turn" : "error"
  } catch {
    return host.signal.aborted ? "aborted" : "error"
  } finally {
    unsubscribe()
    host.signal.removeEventListener("abort", abort)
  }
}
