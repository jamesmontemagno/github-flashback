import { mulberry32 } from '../util/rng.ts'
import type { Rng } from '../util/rng.ts'
import { validateCopilotCliUsage } from './parse.ts'
import { COPILOT_USAGE_SCHEMA } from './types.ts'
import type { CopilotCliUsage, CopilotSurfaceId } from './types.ts'

/**
 * A made-up Copilot year for "Try an example". Generated from a fixed seed; it is not derived from anyone's real
 * usage and never touches the exporter or a database.
 */

const WORKDAY_HOURS = [0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.3, 0.8, 2, 4, 5, 5, 3, 3.5, 5, 5.5, 5, 4, 2.5, 1.5, 1.5, 1.5, 1, 0.5]
const WEEKEND_HOURS = [0.4, 0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.3, 0.8, 1.5, 2.5, 3, 3, 2.5, 3, 3, 2.5, 2, 2, 2.5, 3, 3, 2, 1]
const EVENING_HOURS = [0.6, 0.3, 0.1, 0.05, 0.05, 0.05, 0.1, 0.3, 0.6, 1, 1.2, 1.2, 1, 1, 1.2, 1.4, 1.6, 2, 3, 4, 4.5, 4, 3, 1.5]

interface ModelSpec {
  name: string
  share: number
  multiplier: number
}

interface SurfaceSpec {
  id: CopilotSurfaceId
  seed: number
  /** Chance of activity on a weekday; weekends use a quarter of it. */
  chance: number
  /** Prompts per active day, relative to the app. */
  scale: number
  hours: { weekday: readonly number[]; weekend: readonly number[] }
  models: readonly ModelSpec[]
  premiumTracked: boolean
  tools: Record<string, number>
  /** Share of prompts run through HydraFusion (Copilot Fusion and Auto picks are derived from it). */
  fusionShare?: number
}

const SURFACES: readonly SurfaceSpec[] = [
  {
    id: 'app',
    seed: 0xc0de,
    chance: 0.82,
    scale: 1,
    hours: { weekday: WORKDAY_HOURS, weekend: WEEKEND_HOURS },
    models: [
      { name: 'gpt-5', share: 0.4, multiplier: 1 },
      { name: 'claude-sonnet-4.5', share: 0.36, multiplier: 1 },
      { name: 'gpt-5-mini', share: 0.16, multiplier: 0 },
      { name: 'claude-haiku-4.5', share: 0.08, multiplier: 0.33 },
    ],
    premiumTracked: true,
    tools: { edit: 0.22, create: 0.18, apply_patch: 0.15 },
    fusionShare: 0.12,
  },
  {
    id: 'cli',
    seed: 0xc11,
    chance: 0.5,
    scale: 0.55,
    hours: { weekday: EVENING_HOURS, weekend: EVENING_HOURS },
    models: [
      { name: 'claude-sonnet-4.5', share: 0.5, multiplier: 1 },
      { name: 'gpt-5', share: 0.3, multiplier: 1 },
      { name: 'gemini-2.5-pro', share: 0.2, multiplier: 1 },
    ],
    premiumTracked: true,
    tools: { edit: 0.3, create: 0.12, apply_patch: 0.1 },
    fusionShare: 0.06,
  },
  {
    id: 'vscode',
    seed: 0x5c0de,
    chance: 0.4,
    scale: 0.3,
    hours: { weekday: WORKDAY_HOURS, weekend: WEEKEND_HOURS },
    models: [
      { name: 'auto', share: 0.55, multiplier: 0 },
      { name: 'claude-sonnet-4.5', share: 0.3, multiplier: 0 },
      { name: 'gpt-5-mini', share: 0.15, multiplier: 0 },
    ],
    premiumTracked: false,
    tools: {},
  },
]

const DAY_MS = 86_400_000

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function pickHour(rng: Rng, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  let roll = rng() * total
  for (let hour = 0; hour < weights.length; hour++) {
    roll -= weights[hour] as number
    if (roll <= 0) return hour
  }
  return 12
}

function buildSurface(spec: SurfaceSpec, year: number, today: Date): Record<string, unknown> {
  const rng = mulberry32(spec.seed ^ year)
  const start = Date.UTC(year, 0, 1)
  const isCurrentYear = today.getFullYear() === year
  const last = isCurrentYear ? Date.UTC(year, today.getMonth(), today.getDate()) : Date.UTC(year, 11, 31)
  const dayCount = Math.round((last - start) / DAY_MS) + 1
  const vacationStart = Math.round(dayCount * 0.62)

  const days: Record<string, { sessions: number; turns: number; tokens: number }> = {}
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  let sessionsTotal = 0
  let turnsTotal = 0
  let tokensTotal = 0
  let busiestDate = ''
  let busiestTurns = -1

  for (let i = 0; i < dayCount; i++) {
    const date = new Date(start + i * DAY_MS)
    const weekday = date.getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    const onVacation = i >= vacationStart && i < vacationStart + 9
    const ramp = 0.4 + 0.6 * (i / Math.max(1, dayCount - 1))
    const chance = (weekend ? spec.chance * 0.27 : spec.chance) * ramp
    const lastChance = i === dayCount - 1 && Object.keys(days).length === 0
    if ((onVacation || rng() > chance) && !lastChance) continue

    const turns = Math.max(1, Math.round((3 + Math.floor(rng() ** 2 * 46) + (i === Math.round(dayCount * 0.4) ? 38 : 0)) * spec.scale))
    const sessions = Math.max(1, Math.round(turns / (3 + rng() * 5)))
    const tokens = Math.round(turns * (90_000 + rng() * 260_000))
    const key = `${year}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
    days[key] = { sessions, turns, tokens }
    sessionsTotal += sessions
    turnsTotal += turns
    tokensTotal += tokens
    if (turns > busiestTurns) {
      busiestTurns = turns
      busiestDate = key
    }
    const row = hours[weekday] as number[]
    const weights = weekend ? spec.hours.weekend : spec.hours.weekday
    for (let t = 0; t < turns; t++) {
      const hour = pickHour(rng, weights)
      row[hour] = (row[hour] ?? 0) + 1
    }
  }

  const modelCalls = Math.round(turnsTotal * 11.4)
  const outputTokens = Math.round(tokensTotal * 0.005)
  const inputTokens = tokensTotal - outputTokens
  const models: Record<string, { requests: number; tokens: number; premiumRequests: number }> = {}
  let premiumRequests = 0
  for (const model of spec.models) {
    const premium = spec.premiumTracked ? Math.round(turnsTotal * model.share * model.multiplier * 100) / 100 : 0
    premiumRequests += premium
    models[model.name] = {
      requests: Math.round(modelCalls * model.share),
      tokens: Math.round(tokensTotal * model.share),
      premiumRequests: premium,
    }
  }

  return {
    totals: {
      sessions: sessionsTotal,
      turns: turnsTotal,
      responses: Math.round(turnsTotal * 0.6),
      activeDays: Object.keys(days).length,
      modelCalls,
      inputTokens,
      outputTokens,
      cacheReadTokens: Math.round(inputTokens * 0.9),
      cacheWriteTokens: Math.round(inputTokens * 0.04),
      reasoningTokens: Math.round(outputTokens * 0.4),
      premiumRequests: Math.round(premiumRequests * 100) / 100,
      sessionMinutes: Math.round(sessionsTotal * 23),
    },
    days,
    hours,
    models,
    tools: Object.fromEntries(Object.entries(spec.tools).map(([name, share]) => [name, Math.round(turnsTotal * share)])),
    initiators: {
      user: turnsTotal,
      agent: Math.round(modelCalls * 0.52),
      subAgent: Math.round(modelCalls * 0.3),
      other: Math.max(0, modelCalls - turnsTotal - Math.round(modelCalls * 0.82)),
    },
    longestSession: { minutes: Math.round(187 * spec.scale + 20), turns: Math.round(41 * spec.scale + 3), date: busiestDate },
    premiumTracked: spec.premiumTracked,
    ...fusionOf(spec, turnsTotal),
  }
}

function fusionOf(spec: SurfaceSpec, turns: number): Record<string, unknown> {
  const prompts = Math.round(turns * (spec.fusionShare ?? 0))
  if (prompts <= 0) return {}
  const max = Math.round(prompts * 0.3)
  const picks = Math.round(prompts * 0.4)
  const auto = Math.round(prompts * 0.25)
  return {
    hydraFusion: { prompts, modelCalls: prompts * 14, tiers: { hydrafusion: prompts - max, 'hydrafusion-max': max } },
    autoRouting: { auto, fusion: picks, fusionTiers: { hydrafusion: picks } },
  }
}

/** The raw, export-format object (exactly what `scripts/export-copilot-usage.mjs` writes), made of invented numbers. */
export function buildExampleExport(year: number, today: Date = new Date()): Record<string, unknown> {
  const last = today.getFullYear() === year ? Date.UTC(year, today.getMonth(), today.getDate()) : Date.UTC(year, 11, 31)
  return {
    schema: COPILOT_USAGE_SCHEMA,
    year,
    generatedAt: new Date(last + DAY_MS / 2).toISOString(),
    surfaces: Object.fromEntries(SURFACES.map((spec) => [spec.id, buildSurface(spec, year, today)])),
  }
}

/** The example as the validated in-app shape. Throws only if the fixture itself is broken (a test guards that). */
export function exampleUsage(year: number, today: Date = new Date()): CopilotCliUsage {
  const result = validateCopilotCliUsage(buildExampleExport(year, today))
  if (!result.ok) throw new Error(`The built-in Copilot example is invalid: ${result.errors.join(' ')}`)
  return result.usage
}
