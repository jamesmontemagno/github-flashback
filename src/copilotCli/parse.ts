import { agentLogToExport, looksLikeAgentLog } from './agentLog.ts'
import { isCalendarDate, longestStreakOf } from './calendar.ts'
import { buildUsage, completeBody } from './merge.ts'
import { COPILOT_CLI_LIMITS as LIMITS, COPILOT_CLI_SCHEMA, COPILOT_USAGE_SCHEMA, normalizeSurfaceId } from './types.ts'
import type {
  CopilotAutoRouting,
  CopilotCliCount,
  CopilotCliDay,
  CopilotCliInitiators,
  CopilotCliModel,
  CopilotCliTotals,
  CopilotCliUsage,
  CopilotFusionUsage,
  CopilotSurfaceUsage,
  CopilotUsageBody,
} from './types.ts'

export { isCalendarDate, longestStreakOf }

export type ParseResult =
  | { ok: true; usage: CopilotCliUsage; notes: string[] }
  | { ok: false; errors: string[] }

type Json = Record<string, unknown>

interface Ctx {
  errors: string[]
  /** Fields or entries that were left out because the page does not use them or they were not valid. */
  dropped: number
}

const MAX_REPORTED_ERRORS = 6
const MAX_REPO_NAME = 140
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const REPO_RE = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/
const INVISIBLE_RE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

const BODY_KEYS = ['totals', 'days', 'hours', 'models', 'tools', 'initiators', 'longestSession', 'longestStreak', 'busiestDay', 'premiumTracked', 'hydraFusion', 'autoRouting'] as const
const TOP_LEVEL_V1 = ['schema', 'year', 'generatedAt', 'repos', ...BODY_KEYS] as const
const TOP_LEVEL_V2 = ['schema', 'year', 'generatedAt', 'repos', 'surfaces'] as const
const TOTAL_KEYS = [
  'sessions',
  'turns',
  'responses',
  'activeDays',
  'modelCalls',
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'reasoningTokens',
  'premiumRequests',
  'sessionMinutes',
] as const
const DAY_KEYS = ['sessions', 'turns', 'tokens'] as const
const MODEL_KEYS = ['requests', 'tokens', 'premiumRequests'] as const
const INITIATOR_KEYS = ['user', 'agent', 'subAgent', 'other'] as const
const SESSION_KEYS = ['minutes', 'turns', 'date'] as const
const FUSION_KEYS = ['prompts', 'modelCalls', 'tiers'] as const
const AUTO_ROUTING_KEYS = ['auto', 'fusion', 'fusionTiers'] as const
const FUSION_TIER_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads only own properties, so inherited or `__proto__` tricks can never leak in. */
function own(record: Json, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined
}

function countUnknown(record: Json, allowed: readonly string[]): number {
  let unknown = 0
  for (const key of Object.keys(record)) if (!allowed.includes(key)) unknown++
  return unknown
}

function describe(max: number, integer: boolean): string {
  return `${integer ? 'a whole number' : 'a number'} from 0 to ${new Intl.NumberFormat('en-US').format(max)}`
}

function readNumber(
  ctx: Ctx,
  record: Json,
  key: string,
  where: string,
  options: { required?: boolean; integer?: boolean; max?: number } = {},
): number {
  const { required = false, integer = true, max = LIMITS.maxCount } = options
  const value = own(record, key)
  if (value === undefined) {
    if (required) ctx.errors.push(`"${where}" is missing. This file may be incomplete.`)
    return 0
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isInteger(value))) {
    ctx.errors.push(`"${where}" should be ${describe(max, integer)}.`)
    return 0
  }
  return value
}

function cleanName(raw: string, maxLength: number): string {
  return raw.replace(INVISIBLE_RE, '').replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function readRecordEntries(ctx: Ctx, value: unknown, where: string, max: number): Array<[string, unknown]> {
  if (value === undefined) return []
  if (!isRecord(value)) {
    ctx.errors.push(`"${where}" should be an object.`)
    return []
  }
  const keys = Object.keys(value)
  if (keys.length > max) {
    ctx.errors.push(`"${where}" has ${keys.length} entries, but this page accepts at most ${max}.`)
    return []
  }
  const entries: Array<[string, unknown]> = []
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) {
      ctx.dropped++
      continue
    }
    entries.push([key, own(value, key)])
  }
  return entries
}

function readTotals(ctx: Ctx, value: unknown, dayCount: number): CopilotCliTotals {
  const totals = {} as CopilotCliTotals
  if (!isRecord(value)) {
    ctx.errors.push('"totals" is missing or is not an object.')
    return Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0])) as unknown as CopilotCliTotals
  }
  ctx.dropped += countUnknown(value, TOTAL_KEYS)
  for (const key of TOTAL_KEYS) {
    const isFraction = key === 'premiumRequests'
    totals[key] = readNumber(ctx, value, key, `totals.${key}`, {
      required: key === 'sessions' || key === 'turns',
      integer: !isFraction,
    })
  }
  totals.activeDays = dayCount
  return totals
}

function readDays(ctx: Ctx, value: unknown, year: number): CopilotCliDay[] {
  const days: CopilotCliDay[] = []
  if (value === undefined) {
    ctx.errors.push('"days" is missing. This file may be incomplete.')
    return days
  }
  for (const [date, raw] of readRecordEntries(ctx, value, 'days', LIMITS.maxDays)) {
    if (!isCalendarDate(date)) {
      ctx.errors.push(`"${cleanName(date, 24)}" is not a valid date (use YYYY-MM-DD).`)
      continue
    }
    if (date.slice(0, 4) !== String(year)) {
      ctx.errors.push(`${date} is outside ${year}, the year this file says it covers.`)
      continue
    }
    if (!isRecord(raw)) {
      ctx.errors.push(`The entry for ${date} should be an object.`)
      continue
    }
    ctx.dropped += countUnknown(raw, DAY_KEYS)
    days.push({
      date,
      sessions: readNumber(ctx, raw, 'sessions', `days.${date}.sessions`),
      turns: readNumber(ctx, raw, 'turns', `days.${date}.turns`, { required: true }),
      tokens: readNumber(ctx, raw, 'tokens', `days.${date}.tokens`),
    })
  }
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return days
}

function readHours(ctx: Ctx, value: unknown): number[][] {
  const empty = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  if (value === undefined) {
    ctx.errors.push('"hours" is missing. This file may be incomplete.')
    return empty
  }
  if (!Array.isArray(value) || value.length !== 7 || value.some((row) => !Array.isArray(row) || row.length !== 24)) {
    ctx.errors.push('"hours" should be 7 rows (Sunday to Saturday) of 24 hourly counts.')
    return empty
  }
  const rows: number[][] = []
  for (const row of value as unknown[][]) {
    const cells: number[] = []
    for (const cell of row) {
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell > LIMITS.maxCount) {
        ctx.errors.push('"hours" should only contain whole numbers, 0 or more.')
        return empty
      }
      cells.push(cell)
    }
    rows.push(cells)
  }
  return rows
}

function readModels(ctx: Ctx, value: unknown): CopilotCliModel[] {
  const merged = new Map<string, CopilotCliModel>()
  for (const [rawName, raw] of readRecordEntries(ctx, value, 'models', LIMITS.maxModels)) {
    const name = cleanName(rawName, LIMITS.maxNameLength)
    if (!name || !isRecord(raw)) {
      ctx.dropped++
      continue
    }
    ctx.dropped += countUnknown(raw, MODEL_KEYS)
    const where = `models.${name}`
    const next = {
      requests: readNumber(ctx, raw, 'requests', `${where}.requests`, { required: true }),
      tokens: readNumber(ctx, raw, 'tokens', `${where}.tokens`),
      premiumRequests: readNumber(ctx, raw, 'premiumRequests', `${where}.premiumRequests`, { integer: false }),
    }
    const prior = merged.get(name)
    merged.set(
      name,
      prior
        ? {
            name,
            requests: prior.requests + next.requests,
            tokens: prior.tokens + next.tokens,
            premiumRequests: prior.premiumRequests + next.premiumRequests,
          }
        : { name, ...next },
    )
  }
  return [...merged.values()].sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name))
}

function readCounts(ctx: Ctx, value: unknown, where: string, max: number, nameLength: number, nameRe?: RegExp): CopilotCliCount[] {
  const merged = new Map<string, number>()
  for (const [rawName, raw] of readRecordEntries(ctx, value, where, max)) {
    const name = cleanName(rawName, nameLength)
    if (!name || (nameRe && !nameRe.test(name))) {
      ctx.dropped++
      continue
    }
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > LIMITS.maxCount) {
      ctx.errors.push(`"${where}.${name}" should be a whole number, 0 or more.`)
      continue
    }
    merged.set(name, (merged.get(name) ?? 0) + raw)
  }
  return [...merged].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function readInitiators(ctx: Ctx, value: unknown): CopilotCliInitiators {
  const result: CopilotCliInitiators = { user: 0, agent: 0, subAgent: 0, other: 0 }
  if (value === undefined) return result
  if (!isRecord(value)) {
    ctx.errors.push('"initiators" should be an object.')
    return result
  }
  ctx.dropped += countUnknown(value, INITIATOR_KEYS)
  for (const key of INITIATOR_KEYS) result[key] = readNumber(ctx, value, key, `initiators.${key}`)
  return result
}

function readLongestSession(ctx: Ctx, value: unknown, year: number): CopilotCliUsage['longestSession'] {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) {
    ctx.errors.push('"longestSession" should be an object or null.')
    return null
  }
  ctx.dropped += countUnknown(value, SESSION_KEYS)
  const minutes = readNumber(ctx, value, 'minutes', 'longestSession.minutes', { integer: false, max: LIMITS.maxDays * 24 * 60 })
  const turns = readNumber(ctx, value, 'turns', 'longestSession.turns')
  const date = own(value, 'date')
  if (minutes < 1) return null
  return { minutes: Math.round(minutes), turns, date: isCalendarDate(date) && date.slice(0, 4) === String(year) ? date : null }
}

function readFusion(ctx: Ctx, value: unknown): CopilotFusionUsage | null {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) {
    ctx.errors.push('"hydraFusion" should be an object or null.')
    return null
  }
  ctx.dropped += countUnknown(value, FUSION_KEYS)
  const prompts = readNumber(ctx, value, 'prompts', 'hydraFusion.prompts', { required: true })
  const modelCalls = readNumber(ctx, value, 'modelCalls', 'hydraFusion.modelCalls')
  const tiers = readCounts(ctx, own(value, 'tiers'), 'hydraFusion.tiers', LIMITS.maxFusionTiers, 40, FUSION_TIER_RE)
  return prompts > 0 ? { prompts, modelCalls, tiers } : null
}

function readAutoRouting(ctx: Ctx, value: unknown): CopilotAutoRouting | null {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) {
    ctx.errors.push('"autoRouting" should be an object or null.')
    return null
  }
  ctx.dropped += countUnknown(value, AUTO_ROUTING_KEYS)
  const auto = readNumber(ctx, value, 'auto', 'autoRouting.auto')
  const fusion = readNumber(ctx, value, 'fusion', 'autoRouting.fusion')
  const fusionTiers = readCounts(ctx, own(value, 'fusionTiers'), 'autoRouting.fusionTiers', LIMITS.maxFusionTiers, 40, FUSION_TIER_RE)
  return auto + fusion > 0 ? { auto, fusion, fusionTiers } : null
}

function readGeneratedAt(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null
  return /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null
}

function finish(ctx: Ctx, usage: CopilotCliUsage): ParseResult {
  if (ctx.errors.length > 0) {
    const shown = ctx.errors.slice(0, MAX_REPORTED_ERRORS)
    const more = ctx.errors.length - shown.length
    return { ok: false, errors: more > 0 ? [...shown, `…and ${more} more problem${more === 1 ? '' : 's'}.`] : shown }
  }
  const notes: string[] = []
  if (ctx.dropped > 0) notes.push(`Left out ${ctx.dropped} ${ctx.dropped === 1 ? 'item' : 'items'} this page does not use.`)
  return { ok: true, usage, notes }
}

/** Reads the measured fields shared by a v1 file and every v2 surface. */
function readBody(ctx: Ctx, raw: Json, year: number): CopilotUsageBody | null {
  const days = readDays(ctx, own(raw, 'days'), year)
  const totals = readTotals(ctx, own(raw, 'totals'), days.length)
  const premium = own(raw, 'premiumTracked')
  return completeBody({
    totals,
    days,
    hours: readHours(ctx, own(raw, 'hours')),
    models: readModels(ctx, own(raw, 'models')),
    tools: readCounts(ctx, own(raw, 'tools'), 'tools', LIMITS.maxTools, 40),
    initiators: readInitiators(ctx, own(raw, 'initiators')),
    longestSession: readLongestSession(ctx, own(raw, 'longestSession'), year),
    premiumTracked: premium === false ? false : true,
    hydraFusion: readFusion(ctx, own(raw, 'hydraFusion')),
    autoRouting: readAutoRouting(ctx, own(raw, 'autoRouting')),
  })
}

function readSurfaces(ctx: Ctx, value: unknown, year: number): CopilotSurfaceUsage[] {
  if (!isRecord(value)) {
    ctx.errors.push('"surfaces" is missing or is not an object.')
    return []
  }
  const surfaces: CopilotSurfaceUsage[] = []
  const seen = new Set<string>()
  for (const key of Object.keys(value)) {
    const id = DANGEROUS_KEYS.has(key) ? null : normalizeSurfaceId(key)
    if (id === null || seen.has(id) || seen.size >= LIMITS.maxSurfaces) {
      ctx.dropped++
      continue
    }
    seen.add(id)
    const raw = own(value, key)
    if (!isRecord(raw)) {
      ctx.errors.push(`"surfaces.${key}" should be an object.`)
      continue
    }
    ctx.dropped += countUnknown(raw, BODY_KEYS)
    const before = ctx.errors.length
    const body = readBody(ctx, raw, year)
    for (let i = before; i < ctx.errors.length; i++) ctx.errors[i] = `In ${key}: ${ctx.errors[i]}`
    if (body && body.days.length > 0) surfaces.push({ id, ...body })
  }
  return surfaces
}

/** Validates an already-parsed value (for example the synthetic example) with exactly the same rules as a dropped file. */
export function validateCopilotCliUsage(raw: unknown, alreadyDropped = 0): ParseResult {
  const ctx: Ctx = { errors: [], dropped: alreadyDropped }
  if (!isRecord(raw)) return { ok: false, errors: ['The file should contain one JSON object (starting with “{”).'] }

  const schema = own(raw, 'schema')
  if (typeof schema !== 'string') {
    return { ok: false, errors: ['This does not look like a GitHub Unwrapped Copilot export (no "schema" field).'] }
  }
  if (schema !== COPILOT_CLI_SCHEMA && schema !== COPILOT_USAGE_SCHEMA) {
    return {
      ok: false,
      errors: [
        schema.startsWith('github-wrapped.copilot')
          ? 'This file was made by a newer version of the export script than this page understands. Refresh the page, or re-run the script from this repo.'
          : 'This does not look like a GitHub Unwrapped Copilot export (unknown "schema").',
      ],
    }
  }

  const rawYear = own(raw, 'year')
  if (typeof rawYear !== 'number' || !Number.isInteger(rawYear) || rawYear < LIMITS.minYear || rawYear > LIMITS.maxYear) {
    return { ok: false, errors: [`"year" should be a whole number between ${LIMITS.minYear} and ${LIMITS.maxYear}.`] }
  }
  const year = rawYear
  const isV2 = schema === COPILOT_USAGE_SCHEMA
  ctx.dropped += countUnknown(raw, isV2 ? TOP_LEVEL_V2 : TOP_LEVEL_V1)

  let surfaces: CopilotSurfaceUsage[]
  if (isV2) surfaces = readSurfaces(ctx, own(raw, 'surfaces'), year)
  else {
    const body = readBody(ctx, raw, year)
    surfaces = body && body.days.length > 0 ? [{ id: 'cli', ...body }] : []
  }
  if (surfaces.length === 0 && ctx.errors.length === 0) ctx.errors.push('There are no active days in this file, so there is nothing to show yet.')

  const repos = own(raw, 'repos') === undefined ? null : readCounts(ctx, own(raw, 'repos'), 'repos', LIMITS.maxRepos, MAX_REPO_NAME, REPO_RE)
  const usage = buildUsage({ schema: isV2 ? COPILOT_USAGE_SCHEMA : COPILOT_CLI_SCHEMA, year, generatedAt: readGeneratedAt(own(raw, 'generatedAt')), surfaces, repos })
  return finish(ctx, usage)
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

/** Parses and strictly validates the text of an exported Copilot CLI usage file. Never throws. */
export function parseCopilotCliUsage(text: unknown): ParseResult {
  if (typeof text !== 'string') return { ok: false, errors: ['Could not read that file as text.'] }
  const megabytes = LIMITS.maxBytes / 1024 / 1024
  if (text.length > LIMITS.maxBytes || byteLength(text) > LIMITS.maxBytes) {
    return { ok: false, errors: [`That is larger than ${megabytes} MB. A real export is only a few dozen kilobytes, so this is probably the wrong file.`] }
  }
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed) return { ok: false, errors: ['That looks empty. Paste the contents of the JSON file the export script wrote.'] }
  if (looksLikeAgentLog(trimmed)) {
    const log = agentLogToExport(trimmed)
    return log.ok ? validateCopilotCliUsage(log.raw, log.dropped) : log
  }
  let raw: unknown
  try {
    raw = JSON.parse(trimmed)
  } catch {
    return {
      ok: false,
      errors: ['That is not valid JSON. Drop the file the export script wrote (copilot-usage.json), or paste its whole contents.'],
    }
  }
  return validateCopilotCliUsage(raw)
}
