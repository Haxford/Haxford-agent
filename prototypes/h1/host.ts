import { z } from "zod"
import type { PermissionDecision, PermissionRequest } from "../../src/types/tool.ts"

// Local projection of coordination's offline v1 task. Only a synthetic read is implemented.
export interface Task {
  version: 1
  fixtureId: "S03" | "S05"
  fixtureRevision: string
  request: string
  capabilities: readonly ("read" | "check" | "edit")[]
  packRevision: string
}

export const path = "repair-regression/SKILL.md"
export const catalogue = "\nrepair-regression — reproduce and verify a repair (" + path + ")"
export const description = "Read the synthetic skill"
export const parameters = z.strictObject({ path: z.literal(path) })
export const baseURL = "http://127.0.0.1:1/v1"

export interface Host {
  task: Task
  system: string
  history: readonly { role: "user" | "assistant"; text: string }[]
  signal: AbortSignal
  ask(request: PermissionRequest): Promise<PermissionDecision>
  read(path: string, signal: AbortSignal): Promise<string>
  delta(text: string): void
  // In-memory endpoint receives no headers or credentials.
  dispatch(body: string, signal: AbortSignal): Promise<Response>
}

export function offered(host: Host) {
  return host.task.packRevision === "h1-synthetic-v1" && host.task.fixtureId === "S03" && host.task.capabilities.includes("read")
}

export function transport(host: Host): typeof fetch {
  const send = async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url) !== baseURL + "/chat/completions" || init?.method !== "POST" ||
      typeof init.body !== "string" || !init.signal) throw Error("Unexpected offline route")
    host.signal.throwIfAborted()
    init.signal.throwIfAborted()
    return host.dispatch(init.body, init.signal)
  }
  return Object.assign(send, { preconnect: () => {} })
}

export async function read(host: Host, input: unknown) {
  const parsed = parameters.safeParse(input)
  const denied = { output: "error: read denied", isError: true }
  if (!offered(host) || !parsed.success || host.signal.aborted) return denied
  try {
    const decision = await host.ask({ sessionID: "offline", tool: "read", title: description, args: { ...parsed.data } })
    if ((decision !== "allow" && decision !== "always") || host.signal.aborted) return denied
    const text = await host.read(parsed.data.path, host.signal)
    const output = text.length > 8192 ? text.slice(0, 8192) + "\n[truncated, see " + path + "]" : text
    return { output, isError: false }
  } catch {
    return { output: "error: read failed", isError: true }
  }
}
