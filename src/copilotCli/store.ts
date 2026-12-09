import { useSyncExternalStore } from 'react'
import { exampleUsage } from './fixture.ts'
import { parseCopilotCliUsage } from './parse.ts'
import type { ParseResult } from './parse.ts'
import { COPILOT_USAGE_SCHEMA } from './types.ts'
import type { CopilotCliUsage, CopilotUsageBody } from './types.ts'

export type CopilotCliSource = 'file' | 'example' | 'saved'

export interface CopilotCliState {
  usage: CopilotCliUsage | null
  source: CopilotCliSource | null
  /** True only while the validated numbers are stored in this browser's localStorage. */
  remembered: boolean
  /** Friendly notes from the last successful import, such as how many unused fields were left out. */
  notes: string[]
}

/** localStorage key. Only the validated aggregate numbers are ever stored here, and only when the person opts in. */
export const COPILOT_CLI_STORAGE_KEY = 'github-wrapped.copilot.v2'
/** The key the CLI-only importer used; it holds a v1 file, which the parser still reads. Cleared together with the new key. */
const LEGACY_STORAGE_KEY = 'github-wrapped.copilot-cli.v1'

const EMPTY: CopilotCliState = { usage: null, source: null, remembered: false, notes: [] }

let state: CopilotCliState = EMPTY
let hydrated = false
const listeners = new Set<() => void>()

function emit(next: CopilotCliState) {
  state = next
  for (const listener of listeners) listener()
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function bodyShape(body: CopilotUsageBody): Record<string, unknown> {
  return {
    totals: body.totals,
    days: Object.fromEntries(body.days.map((d) => [d.date, { sessions: d.sessions, turns: d.turns, tokens: d.tokens }])),
    hours: body.hours,
    models: Object.fromEntries(body.models.map((m) => [m.name, { requests: m.requests, tokens: m.tokens, premiumRequests: m.premiumRequests }])),
    tools: Object.fromEntries(body.tools.map((t) => [t.name, t.count])),
    initiators: body.initiators,
    longestSession: body.longestSession,
    premiumTracked: body.premiumTracked,
    ...(body.hydraFusion
      ? { hydraFusion: { prompts: body.hydraFusion.prompts, modelCalls: body.hydraFusion.modelCalls, tiers: Object.fromEntries(body.hydraFusion.tiers.map((t) => [t.name, t.count])) } }
      : {}),
    ...(body.autoRouting
      ? { autoRouting: { auto: body.autoRouting.auto, fusion: body.autoRouting.fusion, fusionTiers: Object.fromEntries(body.autoRouting.fusionTiers.map((t) => [t.name, t.count])) } }
      : {}),
  }
}

/** The in-app shape back into the export file shape, so a saved copy is re-validated by the same strict parser. */
export function toExportShape(usage: CopilotCliUsage): Record<string, unknown> {
  return {
    schema: COPILOT_USAGE_SCHEMA,
    year: usage.year,
    generatedAt: usage.generatedAt,
    surfaces: Object.fromEntries(usage.surfaces.map((s) => [s.id, bodyShape(s)])),
    ...(usage.repos ? { repos: Object.fromEntries(usage.repos.map((r) => [r.name, r.count])) } : {}),
  }
}

function writeSaved(usage: CopilotCliUsage): boolean {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(COPILOT_CLI_STORAGE_KEY, JSON.stringify(toExportShape(usage)))
    store.removeItem(LEGACY_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

function clearSaved() {
  try {
    storage()?.removeItem(COPILOT_CLI_STORAGE_KEY)
    storage()?.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Nothing else to do: the in-memory copy is cleared either way.
  }
}

function hydrate() {
  if (hydrated) return
  hydrated = true
  const store = storage()
  if (!store) return
  let saved: string | null = null
  try {
    saved = store.getItem(COPILOT_CLI_STORAGE_KEY) ?? store.getItem(LEGACY_STORAGE_KEY)
  } catch {
    return
  }
  if (saved === null) return
  const result = parseCopilotCliUsage(saved)
  if (result.ok) state = { usage: result.usage, source: 'saved', remembered: true, notes: [] }
  else clearSaved()
}

function getSnapshot(): CopilotCliState {
  hydrate()
  return state
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Current Copilot CLI import state. Memory-only unless the person chose "Remember on this device". */
export function useCopilotCliUsage(): CopilotCliState {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY)
}

export function getCopilotCliState(): CopilotCliState {
  return getSnapshot()
}

/** Validates the text of an export file and, if it passes, makes it the current data. Returns the parse result either way. */
export function loadCopilotCliText(text: string): ParseResult {
  const result = parseCopilotCliUsage(text)
  if (!result.ok) return result
  const remembered = getSnapshot().remembered
  const saved = remembered ? writeSaved(result.usage) : false
  if (remembered && !saved) clearSaved()
  emit({ usage: result.usage, source: 'file', remembered: saved, notes: result.notes })
  return result
}

/** Shows the built-in synthetic example. It is never saved. */
export function loadCopilotCliExample(year: number) {
  const remembered = getSnapshot().remembered
  if (remembered) clearSaved()
  emit({ usage: exampleUsage(year), source: 'example', remembered: false, notes: [] })
}

/** Drops the data from memory and from this device. */
export function forgetCopilotCliUsage() {
  clearSaved()
  emit(EMPTY)
}

/** Opt in or out of keeping the validated numbers in this browser. Returns false if the browser would not save them. */
export function setRememberCopilotCli(on: boolean): boolean {
  const current = getSnapshot()
  if (!on) {
    clearSaved()
    if (current.remembered) emit({ ...current, remembered: false })
    return true
  }
  if (!current.usage || current.source === 'example') return false
  const saved = writeSaved(current.usage)
  if (saved) emit({ ...current, remembered: true })
  return saved
}

/** Test helper: back to a clean, un-hydrated store. */
export function resetCopilotCliStore() {
  hydrated = false
  state = EMPTY
  for (const listener of listeners) listener()
}
