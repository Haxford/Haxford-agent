import { expect, test } from "bun:test"
import React from "react"
import { ModelPicker } from "../src/tui/components/ModelPicker.tsx"
import { SessionPicker } from "../src/tui/components/SessionPicker.tsx"
import { renderFixed, type FixedRenderResult } from "./helpers/ink.ts"

const down = "\x1b[B"
const up = "\x1b[A"
const next = "\x1b[6~"
const prev = "\x1b[5~"
const enter = "\r"
const esc = "\x1b"
const erase = "\x7f"

async function press(view: FixedRenderResult, ...keys: string[]) {
  for (const key of keys) {
    view.stdin.write(key)
    await Bun.sleep(key === esc ? 65 : 25)
  }
}

function frame(view: FixedRenderResult) {
  return Bun.stripANSI(view.lastFrame() ?? "")
}

const sessions = Array.from({ length: 30 }, (_, i) => ({
  id: `session${i}-suffix-${i}`,
  title: i === 0 ? "start " + "long ".repeat(30) : `work item ${i}`,
  directory: "/demo",
  time: { created: 0, updated: 0 },
}))

for (const columns of [60, 80]) {
  test(`sessions at ${columns} columns scroll, filter by title and resume only the highlighted match`, async () => {
    const selected: string[] = []
    const view = renderFixed(React.createElement(SessionPicker, {
      sessions, onSelect: id => selected.push(id), onCancel() {},
    }), { columns, rows: 24 })
    try {
      await Bun.sleep(25)
      const initial = frame(view)
      expect(initial).toContain("1/30")
      expect(initial).toContain("…")
      expect(initial).not.toContain("work item 29")
      expect(initial.split("\n").length).toBeLessThanOrEqual(11)
      expect(initial.split("\n").every(line => Bun.stringWidth(line) <= columns)).toBe(true)
      await press(view, up)
      expect(frame(view)).toMatch(/▸.*work item 29/)
      expect(frame(view)).toContain("30/30")
      await press(view, "ITEM 2", down)
      expect(frame(view)).toContain("ITEM 2")
      expect(frame(view)).toMatch(/▸.*work item 20/)
      await press(view, enter)
      expect(selected).toEqual(["session20-suffix-20"])
    } finally {
      view.unmount()
    }
  })
}

test("sessions search the full ID, ignore Enter without matches, and support backspace and Esc", async () => {
  const events: string[] = []
  const view = renderFixed(React.createElement(SessionPicker, {
    sessions, onSelect: id => events.push(id), onCancel: () => events.push("close"),
  }), { columns: 60 })
  try {
    await Bun.sleep(25)
    await press(view, "SUFFIX-18x", down, enter)
    expect(frame(view)).toContain("no matches")
    expect(frame(view)).toContain("esc close")
    expect(events).toEqual([])
    await press(view, erase)
    expect(frame(view)).toMatch(/▸.*work item 18/)
    await press(view, enter, esc)
    expect(events).toEqual(["session18-suffix-18", "close"])
  } finally {
    view.unmount()
  }
})

const models = Array.from({ length: 25 }, (_, i) => ({
  spec: "local/model-" + String(i).padStart(2, "0"), available: i !== 24,
  label: i === 0 ? "Wide " + "界".repeat(80) : undefined,
  contextLength: 128000, promptPricePerMtok: 1, completionPricePerMtok: 2,
}))

function picker(columns: number) {
  const events: string[] = []
  const view = renderFixed(React.createElement(ModelPicker, {
    models: [...models, ...models.map((_, i) => ({ spec: "remote" + i + "/demo", available: true }))],
    providerCatalog: [{ name: "offline", connected: false }],
    current: "local/model-00",
    onSelect: spec => events.push(spec),
    onProviderConnect: name => events.push(name),
    onCancel: () => events.push("close"),
  }), { columns, rows: 24 })
  return { view, events }
}

test("no hidden connection on Enter, both visible connection paths work", async () => {
  const { view, events } = picker(60)
  try {
    await Bun.sleep(25)
    await press(view, "offlinex", up, enter)
    expect(frame(view)).toContain("offlinex")
    expect(frame(view)).toContain("no providers")
    expect(events).toEqual([])
    await press(view, erase, enter)
    expect(events).toEqual(["offline"])
    await press(view, down)
    expect(frame(view)).toMatch(/▸.*connect a provider/)
    await press(view, enter)
    expect(events).toEqual(["offline", "__connect__"])
  } finally {
    view.unmount()
  }
})

for (const columns of [60, 80]) {
  test(`model picker at ${columns} columns pages both levels and selects only available matches`, async () => {
    const { view, events } = picker(columns)
    try {
      await Bun.sleep(25)
      await press(view, next)
      expect(frame(view)).toMatch(/page 2\//)
      expect(frame(view)).toMatch(/▸.*remote/)
      await press(view, prev, "LOC")
      expect(frame(view)).toContain("LOC")
      expect(frame(view)).toMatch(/▸.*●.*local/)
      await press(view, enter)
      const first = frame(view)
      expect(first.match(/local/g)).toHaveLength(1)
      expect(first).toMatch(/▸.*●.*Wide.*….*128k ctx/)
      expect(first.split("\n").length).toBeLessThanOrEqual(11)
      expect(first.split("\n").every(line => Bun.stringWidth(line) <= columns)).toBe(true)
      expect(first).toMatch(/←→ page.*tab providers.*esc back/)
      expect(first).toContain("$1.00/M · $2.00/M")
      await press(view, "\t")
      expect(frame(view)).toContain("switch model")
      await press(view, enter)
      await press(view, next)
      expect(frame(view)).toMatch(/page 2\//)
      await press(view, "MODEL-24", enter)
      expect(frame(view)).toContain("MODEL-24")
      expect(frame(view)).toContain("needs setup")
      // An unavailable model is not a dead end: Enter routes to the
      // provider's connect flow (the silent dead end on first run).
      expect(events).toEqual(["local"])
      await press(view, "x", down, enter)
      expect(frame(view)).toContain("no matches")
      // No matches, nothing to route: the count stays at one.
      expect(events).toEqual(["local"])
      await press(view, erase, erase, down, enter)
      expect(events).toEqual(["local", "local/model-21"])
      await press(view, esc)
      expect(frame(view)).toContain("switch model")
      await press(view, esc)
      // The connect routing from the unavailable model stays in the log.
      expect(events).toEqual(["local", "local/model-21", "close"])
    } finally {
      view.unmount()
    }
  })
}
