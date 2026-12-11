import { longestStreakOf } from './calendar.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'
import type {
  CopilotAutoRouting,
  CopilotCliCount,
  CopilotCliDay,
  CopilotCliModel,
  CopilotCliTotals,
  CopilotCliUsage,
  CopilotFusionUsage,
  CopilotSurfaceUsage,
  CopilotUsageBody,
} from './types.ts'

type BodyInput = Omit<CopilotUsageBody, 'longestStreak' | 'busiestDay'>

const TOTAL_KEYS: ReadonlyArray<keyof CopilotCliTotals> = [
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
]

/** Adds the values that follow from the days themselves: the streak, the busiest day, and the active-day count. */
export function completeBody(input: BodyInput): CopilotUsageBody {
  let busiest: CopilotCliDay | null = null
  for (const day of input.days) {
    if (!busiest || day.turns > busiest.turns || (day.turns === busiest.turns && day.tokens > busiest.tokens)) busiest = day
  }
  return {
    ...input,
    totals: { ...input.totals, activeDays: input.days.length },
    longestStreak: longestStreakOf(input.days.map((d) => d.date)),
    busiestDay: busiest ? { date: busiest.date, turns: busiest.turns, sessions: busiest.sessions } : null,
  }
}

function sumCounts(lists: ReadonlyArray<readonly CopilotCliCount[]>): CopilotCliCount[] {
  const merged = new Map<string, number>()
  for (const list of lists) for (const item of list) merged.set(item.name, (merged.get(item.name) ?? 0) + item.count)
  return [...merged]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function mergeFusion(bodies: readonly CopilotUsageBody[]): CopilotFusionUsage | null {
  const parts = bodies.map((b) => b.hydraFusion).filter((f): f is CopilotFusionUsage => f !== null && f.prompts > 0)
  if (parts.length === 0) return null
  return {
    prompts: parts.reduce((n, f) => n + f.prompts, 0),
    modelCalls: parts.reduce((n, f) => n + f.modelCalls, 0),
    tiers: sumCounts(parts.map((f) => f.tiers)).slice(0, COPILOT_CLI_LIMITS.maxFusionTiers),
  }
}

function mergeAutoRouting(bodies: readonly CopilotUsageBody[]): CopilotAutoRouting | null {
  const parts = bodies.map((b) => b.autoRouting).filter((a): a is CopilotAutoRouting => a !== null && a.auto + a.fusion > 0)
  if (parts.length === 0) return null
  return {
    auto: parts.reduce((n, a) => n + a.auto, 0),
    fusion: parts.reduce((n, a) => n + a.fusion, 0),
    fusionTiers: sumCounts(parts.map((a) => a.fusionTiers)).slice(0, COPILOT_CLI_LIMITS.maxFusionTiers),
  }
}

/** Combines surface bodies into one: sums counts, merges days, models, and tools, and recomputes everything derived. */
export function mergeBodies(bodies: readonly CopilotUsageBody[]): CopilotUsageBody {
  const totals = Object.fromEntries(TOTAL_KEYS.map((k) => [k, 0])) as unknown as CopilotCliTotals
  const days = new Map<string, CopilotCliDay>()
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  const models = new Map<string, CopilotCliModel>()
  const initiators = { user: 0, agent: 0, subAgent: 0, other: 0 }
  let longestSession: CopilotUsageBody['longestSession'] = null

  for (const body of bodies) {
    for (const key of TOTAL_KEYS) totals[key] += body.totals[key]
    for (const day of body.days) {
      const prior = days.get(day.date)
      days.set(
        day.date,
        prior ? { date: day.date, sessions: prior.sessions + day.sessions, turns: prior.turns + day.turns, tokens: prior.tokens + day.tokens } : { ...day },
      )
    }
    body.hours.forEach((row, d) => row.forEach((n, h) => ((hours[d] as number[])[h] = ((hours[d] as number[])[h] ?? 0) + n)))
    for (const model of body.models) {
      const prior = models.get(model.name)
      models.set(
        model.name,
        prior
          ? {
              name: model.name,
              requests: prior.requests + model.requests,
              tokens: prior.tokens + model.tokens,
              premiumRequests: prior.premiumRequests + model.premiumRequests,
            }
          : { ...model },
      )
    }
    for (const key of ['user', 'agent', 'subAgent', 'other'] as const) initiators[key] += body.initiators[key]
    if (body.longestSession && (!longestSession || body.longestSession.minutes > longestSession.minutes)) longestSession = body.longestSession
  }

  totals.premiumRequests = Math.round(totals.premiumRequests * 100) / 100
  return completeBody({
    totals,
    days: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    hours,
    models: [...models.values()].sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name)).slice(0, COPILOT_CLI_LIMITS.maxModels),
    tools: sumCounts(bodies.map((b) => b.tools)).slice(0, COPILOT_CLI_LIMITS.maxTools),
    initiators,
    longestSession,
    premiumTracked: bodies.some((b) => b.premiumTracked),
    hydraFusion: mergeFusion(bodies),
    autoRouting: mergeAutoRouting(bodies),
  })
}

/** Assembles the in-memory usage: the merged headline body plus the busiest-first surface list. */
export function buildUsage(input: {
  schema: CopilotCliUsage['schema']
  year: number
  generatedAt: string | null
  surfaces: CopilotSurfaceUsage[]
  repos: CopilotCliCount[] | null
}): CopilotCliUsage {
  const surfaces = [...input.surfaces].sort((a, b) => b.totals.turns - a.totals.turns || b.totals.sessions - a.totals.sessions)
  return {
    schema: input.schema,
    year: input.year,
    generatedAt: input.generatedAt,
    ...mergeBodies(surfaces),
    surfaces,
    repos: input.repos,
  }
}
