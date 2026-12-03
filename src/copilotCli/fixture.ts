import { mulberry32 } from '../util/rng.ts'
import type { Rng } from '../util/rng.ts'
import { validateCopilotCliUsage } from './parse.ts'
import { COPILOT_CLI_SCHEMA } from './types.ts'
import type { CopilotCliUsage } from './types.ts'

/**
 * A made-up Copilot CLI year for "Try an example". Generated from a fixed seed; it is not derived from anyone's real
 * usage and never touches the exporter or a database.
 */

const WORKDAY_HOURS = [0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.3, 0.8, 2, 4, 5, 5, 3, 3.5, 5, 5.5, 5, 4, 2.5, 1.5, 1.5, 1.5, 1, 0.5]
const WEEKEND_HOURS = [0.4, 0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.3, 0.8, 1.5, 2.5, 3, 3, 2.5, 3, 3, 2.5, 2, 2, 2.5, 3, 3, 2, 1]

const MODELS = [
  { name: 'gpt-5', share: 0.34, multiplier: 1 },
  { name: 'claude-sonnet-4.5', share: 0.3, multiplier: 1 },
  { name: 'gpt-5-mini', share: 0.2, multiplier: 0 },
  { name: 'claude-haiku-4.5', share: 0.1, multiplier: 0.33 },
  { name: 'gemini-2.5-pro', share: 0.06, multiplier: 1 },
] as const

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

/** The raw, export-format object (exactly what `scripts/export-copilot-usage.mjs` writes), made of invented numbers. */
export function buildExampleExport(year: number, today: Date = new Date()): Record<string, unknown> {
  const rng = mulberry32(0xc0de ^ year)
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
  let busiest = { date: '', turns: -1 }

  for (let i = 0; i < dayCount; i++) {
    const date = new Date(start + i * DAY_MS)
    const weekday = date.getUTCDay()
    const weekend = weekday === 0 || weekday === 6
    const onVacation = i >= vacationStart && i < vacationStart + 9
    const ramp = 0.4 + 0.6 * (i / Math.max(1, dayCount - 1))
    const chance = (weekend ? 0.22 : 0.82) * ramp
    const lastChance = i === dayCount - 1 && Object.keys(days).length === 0
    if ((onVacation || rng() > chance) && !lastChance) continue

    const turns = 3 + Math.floor(rng() ** 2 * 46) + (i === Math.round(dayCount * 0.4) ? 38 : 0)
    const sessions = Math.max(1, Math.round(turns / (3 + rng() * 5)))
    const tokens = Math.round(turns * (90_000 + rng() * 260_000))
    const key = `${year}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
    days[key] = { sessions, turns, tokens }
    sessionsTotal += sessions
    turnsTotal += turns
    tokensTotal += tokens
    if (turns > busiest.turns) busiest = { date: key, turns }
    const row = hours[weekday] as number[]
    for (let t = 0; t < turns; t++) {
      const hour = pickHour(rng, weekend ? WEEKEND_HOURS : WORKDAY_HOURS)
      row[hour] = (row[hour] ?? 0) + 1
    }
  }

  const modelCalls = Math.round(turnsTotal * 11.4)
  const outputTokens = Math.round(tokensTotal * 0.005)
  const inputTokens = tokensTotal - outputTokens
  const models: Record<string, { requests: number; tokens: number; premiumRequests: number }> = {}
  let premiumRequests = 0
  for (const model of MODELS) {
    const premium = Math.round(turnsTotal * model.share * model.multiplier * 100) / 100
    premiumRequests += premium
    models[model.name] = {
      requests: Math.round(modelCalls * model.share),
      tokens: Math.round(tokensTotal * model.share),
      premiumRequests: premium,
    }
  }

  return {
    schema: COPILOT_CLI_SCHEMA,
    year,
    generatedAt: new Date(last + DAY_MS / 2).toISOString(),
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
    tools: {
      edit: Math.round(turnsTotal * 0.22),
      create: Math.round(turnsTotal * 0.18),
      apply_patch: Math.round(turnsTotal * 0.15),
    },
    initiators: {
      user: turnsTotal,
      agent: Math.round(modelCalls * 0.52),
      subAgent: Math.round(modelCalls * 0.3),
      other: Math.max(0, modelCalls - turnsTotal - Math.round(modelCalls * 0.82)),
    },
    longestSession: { minutes: 187, turns: 41, date: busiest.date },
  }
}

/** The example as the validated in-app shape. Throws only if the fixture itself is broken (a test guards that). */
export function exampleUsage(year: number, today: Date = new Date()): CopilotCliUsage {
  const result = validateCopilotCliUsage(buildExampleExport(year, today))
  if (!result.ok) throw new Error(`The built-in Copilot CLI example is invalid: ${result.errors.join(' ')}`)
  return result.usage
}
