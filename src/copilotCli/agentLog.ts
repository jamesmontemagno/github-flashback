import { isCalendarDate } from './calendar.ts'
import { AGENT_USAGE_SCHEMA, COPILOT_CLI_LIMITS as LIMITS, COPILOT_USAGE_SCHEMA, normalizeSurfaceId } from './types.ts'
import type { SurfaceId } from './types.ts'

/**
 * Reads an agent-usage log (`github-wrapped.agent-usage/1`, JSON Lines) written by any coding agent that followed
 * `prompts/export-agent-usage.md`, and adds it up into the same per-surface body a Copilot export has. Several agents'
 * exports can be concatenated: each header starts a new section, a harness may appear only once, and all sections must
 * be for the same year. The result is
 * handed to the normal validator, so both formats pass exactly the same checks. Only the fields listed in
 * SESSION_KEYS are ever read; anything else on a line is ignored and counted as left out.
 */

export type AgentLogResult = { ok: true; raw: Record<string, unknown>; dropped: number } | { ok: false; errors: string[] }

type Json = Record<string, unknown>

const MAX_REPORTED_ERRORS = 6
const SESSION_RE = /^[A-Za-z0-9_-]{1,40}$/
/** Local wall-clock time with no zone: `YYYY-MM-DDTHH:MM`, optionally with `:SS`. */
const START_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const HEADER_KEYS = ['type', 'schema', 'year', 'generatedAt', 'harness']
const COUNT_KEYS = ['prompts', 'responses', 'modelCalls', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'] as const
const SESSION_KEYS = ['type', 'surface', 'session', 'start', 'minutes', 'premiumRequests', 'models', 'tools', ...COUNT_KEYS]
const MODEL_KEYS = ['requests', 'tokens', 'premiumRequests']

interface SurfaceAcc {
  totals: Record<(typeof COUNT_KEYS)[number] | 'premiumRequests' | 'sessionMinutes', number>
  days: Map<string, { sessions: Set<string>; turns: number; tokens: number }>
  hours: number[][]
  models: Map<string, { requests: number; tokens: number; premiumRequests: number }>
  tools: Map<string, number>
  sessions: Map<string, { minutes: number; turns: number; date: string }>
  premiumTracked: boolean
}

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function own(record: Json, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined
}

function countUnknown(record: Json, allowed: readonly string[]): number {
  let unknown = 0
  for (const key of Object.keys(record)) if (!allowed.includes(key)) unknown++
  return unknown
}

function newAcc(): SurfaceAcc {
  return {
    totals: { prompts: 0, responses: 0, modelCalls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, premiumRequests: 0, sessionMinutes: 0 },
    days: new Map(),
    hours: Array.from({ length: 7 }, () => new Array<number>(24).fill(0)),
    models: new Map(),
    tools: new Map(),
    sessions: new Map(),
    premiumTracked: true,
  }
}

/** True when the first line of `text` is an agent-usage header, so the text should be read as JSON Lines. */
export function looksLikeAgentLog(text: string): boolean {
  const first = text.slice(0, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n')).trim()
  try {
    const header: unknown = JSON.parse(first)
    return isRecord(header) && own(header, 'schema') === AGENT_USAGE_SCHEMA
  } catch {
    return false
  }
}

export function agentLogToExport(text: string): AgentLogResult {
  const errors: string[] = []
  let dropped = 0
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0)
  if (lines.length > LIMITS.maxLogLines + LIMITS.maxSurfaces) return { ok: false, errors: [`This log has ${lines.length} lines, but this page accepts at most ${LIMITS.maxLogLines}.`] }

  // A file is one or more sections, each starting with its own header: one agent's export, or several agents'
  // exports concatenated (by the merge step in the prompt, or by dropping several files at once).
  let year = 0
  let generatedAt: string | undefined
  let section = -1
  let harness: SurfaceId = 'other'
  const harnesses = new Set<SurfaceId>()
  const surfaceSection = new Map<SurfaceId, number>()
  const readHeader = (header: Json, where: string): boolean => {
    const headerYear = own(header, 'year')
    if (typeof headerYear !== 'number' || !Number.isInteger(headerYear) || headerYear < LIMITS.minYear || headerYear > LIMITS.maxYear) {
      errors.push(`${where}: "year" in the header should be a whole number between ${LIMITS.minYear} and ${LIMITS.maxYear}.`)
      return false
    }
    if (section >= 0 && headerYear !== year) {
      errors.push(`${where}: this export is for ${headerYear}, but an earlier one is for ${year}. Merge exports for the same year only.`)
      return false
    }
    const id = normalizeSurfaceId(own(header, 'harness'))
    if (id === null) {
      errors.push(`${where}: "harness" in the header should be a known agent such as "claude-code", "codex", or "copilot-cli", or "other:<name>" in lowercase.`)
      return false
    }
    if (harnesses.has(id)) {
      errors.push(`${where}: there are two exports from "${id}". Keep only the newest one.`)
      return false
    }
    harnesses.add(id)
    year = headerYear
    harness = id
    section++
    const stamp = own(header, 'generatedAt')
    if (typeof stamp === 'string' && (generatedAt === undefined || stamp > generatedAt)) generatedAt = stamp
    dropped += countUnknown(header, HEADER_KEYS)
    return true
  }

  let first: unknown
  try {
    first = JSON.parse(lines[0] ?? '')
  } catch {
    first = null
  }
  if (!isRecord(first) || own(first, 'schema') !== AGENT_USAGE_SCHEMA) return { ok: false, errors: ['The first line should be the agent-usage header.'] }
  if (!readHeader(first, 'Line 1')) return { ok: false, errors }

  const surfaces = new Map<SurfaceId, SurfaceAcc>()
  const count = (line: Json, key: string, where: string, integer = true): number | null => {
    const value = own(line, key)
    if (value === undefined || value === null) return null
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > LIMITS.maxCount || (integer && !Number.isInteger(value))) {
      errors.push(`${where}: "${key}" should be ${integer ? 'a whole number' : 'a number'}, 0 or more, or null.`)
      return null
    }
    return value
  }

  for (let i = 1; i < lines.length && errors.length <= MAX_REPORTED_ERRORS; i++) {
    const where = `Line ${i + 1}`
    let line: unknown
    try {
      line = JSON.parse(lines[i] as string)
    } catch {
      errors.push(`${where} is not valid JSON.`)
      continue
    }
    if (isRecord(line) && own(line, 'schema') === AGENT_USAGE_SCHEMA) {
      readHeader(line, where)
      continue
    }
    if (!isRecord(line) || own(line, 'type') !== 'session') {
      dropped++
      continue
    }
    dropped += countUnknown(line, SESSION_KEYS)

    const rawSurface = own(line, 'surface')
    const surface = rawSurface === undefined ? harness : normalizeSurfaceId(rawSurface)
    if (surface === null) {
      errors.push(`${where}: "surface" should be a known agent id or "other:<name>".`)
      continue
    }
    const owner = surfaceSection.get(surface)
    if (owner !== undefined && owner !== section) {
      errors.push(`${where}: "${surface}" also appears in another agent's export, so it would be counted twice. Keep it in one export only.`)
      continue
    }
    surfaceSection.set(surface, section)
    const rawSession = own(line, 'session')
    const sessionId = typeof rawSession === 'number' && Number.isInteger(rawSession) && rawSession >= 0 ? String(rawSession) : rawSession
    if (typeof sessionId !== 'string' || !SESSION_RE.test(sessionId)) {
      errors.push(`${where}: "session" should be a short opaque id such as 1, 2, 3 (letters, digits, -, and _ only).`)
      continue
    }
    const session = `${section}:${sessionId}`
    const start = own(line, 'start')
    const match = typeof start === 'string' ? START_RE.exec(start) : null
    const date = match?.[1]
    if (!match || !date || !isCalendarDate(date)) {
      errors.push(`${where}: "start" should be local time like 2026-03-04T14:05, with no time zone.`)
      continue
    }
    if (date.slice(0, 4) !== String(year)) {
      dropped++
      continue
    }
    if (own(line, 'prompts') === undefined || own(line, 'prompts') === null) {
      errors.push(`${where}: "prompts" is missing. Use 0 if the session had none.`)
      continue
    }

    let acc = surfaces.get(surface)
    if (!acc) {
      if (surfaces.size >= LIMITS.maxSurfaces) {
        dropped++
        continue
      }
      surfaces.set(surface, (acc = newAcc()))
    }
    const values: Partial<Record<(typeof COUNT_KEYS)[number], number>> = {}
    for (const key of COUNT_KEYS) values[key] = count(line, key, where) ?? 0
    for (const key of COUNT_KEYS) acc.totals[key] += values[key] ?? 0
    const turns = values.prompts ?? 0
    const tokens = (values.inputTokens ?? 0) + (values.outputTokens ?? 0)

    const premium = count(line, 'premiumRequests', where, false)
    if (premium === null) acc.premiumTracked = false
    else acc.totals.premiumRequests += premium
    const minutes = Math.min(count(line, 'minutes', where, false) ?? 0, 24 * 60)
    acc.totals.sessionMinutes += minutes

    const day = acc.days.get(date) ?? { sessions: new Set<string>(), turns: 0, tokens: 0 }
    day.sessions.add(session)
    day.turns += turns
    day.tokens += tokens
    acc.days.set(date, day)
    const row = acc.hours[new Date(`${date}T00:00:00Z`).getUTCDay()] as number[]
    const hour = Number(match[2])
    row[hour] = (row[hour] ?? 0) + turns

    const prior = acc.sessions.get(session)
    if (prior) {
      prior.minutes += minutes
      prior.turns += turns
      if (date < prior.date) prior.date = date
    } else acc.sessions.set(session, { minutes, turns, date })

    const models = own(line, 'models')
    if (isRecord(models)) {
      for (const name of Object.keys(models)) {
        const entry = own(models, name)
        if (DANGEROUS_KEYS.has(name) || !isRecord(entry)) {
          dropped++
          continue
        }
        dropped += countUnknown(entry, MODEL_KEYS)
        const m = acc.models.get(name) ?? { requests: 0, tokens: 0, premiumRequests: 0 }
        m.requests += count(entry, 'requests', `${where} model "${name.slice(0, 40)}"`) ?? 0
        m.tokens += count(entry, 'tokens', `${where} model "${name.slice(0, 40)}"`) ?? 0
        m.premiumRequests += count(entry, 'premiumRequests', `${where} model "${name.slice(0, 40)}"`, false) ?? 0
        acc.models.set(name, m)
      }
    } else if (models !== undefined && models !== null) errors.push(`${where}: "models" should be an object.`)

    const tools = own(line, 'tools')
    if (isRecord(tools)) {
      for (const name of Object.keys(tools)) {
        if (DANGEROUS_KEYS.has(name)) {
          dropped++
          continue
        }
        const n = count(tools, name, `${where} tools`)
        if (n !== null) acc.tools.set(name, (acc.tools.get(name) ?? 0) + n)
      }
    } else if (tools !== undefined && tools !== null) errors.push(`${where}: "tools" should be an object.`)
  }

  if (errors.length > 0) {
    const shown = errors.slice(0, MAX_REPORTED_ERRORS)
    return { ok: false, errors: errors.length > shown.length ? [...shown, '…and more problems.'] : shown }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100
  const body = (acc: SurfaceAcc) => {
    let longest: { minutes: number; turns: number; date: string } | null = null
    for (const s of acc.sessions.values()) if (!longest || s.minutes > longest.minutes) longest = s
    return {
      totals: {
        sessions: acc.sessions.size,
        turns: acc.totals.prompts,
        responses: acc.totals.responses,
        activeDays: acc.days.size,
        modelCalls: acc.totals.modelCalls,
        inputTokens: acc.totals.inputTokens,
        outputTokens: acc.totals.outputTokens,
        cacheReadTokens: acc.totals.cacheReadTokens,
        cacheWriteTokens: acc.totals.cacheWriteTokens,
        reasoningTokens: acc.totals.reasoningTokens,
        premiumRequests: acc.premiumTracked ? round2(acc.totals.premiumRequests) : 0,
        sessionMinutes: Math.round(acc.totals.sessionMinutes),
      },
      days: Object.fromEntries([...acc.days].map(([date, d]) => [date, { sessions: d.sessions.size, turns: d.turns, tokens: d.tokens }])),
      hours: acc.hours,
      models: Object.fromEntries([...acc.models].sort((a, b) => b[1].requests - a[1].requests).slice(0, LIMITS.maxModels).map(([n, m]) => [n, { ...m, premiumRequests: round2(m.premiumRequests) }])),
      tools: Object.fromEntries([...acc.tools].sort((a, b) => b[1] - a[1]).slice(0, LIMITS.maxTools)),
      longestSession: longest && longest.minutes >= 1 ? { minutes: Math.round(longest.minutes), turns: longest.turns, date: longest.date } : null,
      premiumTracked: acc.premiumTracked,
    }
  }

  return {
    ok: true,
    dropped,
    raw: {
      schema: COPILOT_USAGE_SCHEMA,
      year,
      ...(generatedAt !== undefined ? { generatedAt } : {}),
      surfaces: Object.fromEntries([...surfaces].map(([id, acc]) => [id, body(acc)])),
    },
  }
}
