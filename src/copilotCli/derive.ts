import { formatDate, hourLabel, formatInt, WEEKDAY_NAMES } from '../app/fmt.ts'
import type { CopilotCliDay, CopilotCliModel, CopilotCliUsage } from './types.ts'

export type HeatLevel = 0 | 1 | 2 | 3 | 4

/** Monday-first display order of the exporter's Sunday-first weekday indexes. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

/** Maps a count to a 0-4 heat level using the quartiles of the non-zero values, so a single huge day does not wash out the rest. */
export function heatLevels(values: readonly number[]): (value: number) => HeatLevel {
  const positive = values.filter((v) => v > 0).sort((a, b) => a - b)
  if (positive.length === 0) return () => 0
  const at = (p: number) => positive[Math.min(positive.length - 1, Math.floor(p * positive.length))] ?? 0
  const [q1, q2, q3] = [at(0.25), at(0.5), at(0.75)]
  const flat = positive[0] === positive[positive.length - 1]
  return (value) => (value <= 0 ? 0 : flat ? 3 : value > q3 ? 4 : value > q2 ? 3 : value > q1 ? 2 : 1)
}

/** Active days are sorted. Don't project the export past its last recorded month. */
export function monthlyPrompts(days: readonly CopilotCliDay[]): number[] {
  const last = days.at(-1)
  if (!last) return []
  const totals = new Array<number>(Number(last.date.slice(5, 7))).fill(0)
  for (const day of days) totals[Number(day.date.slice(5, 7)) - 1]! += day.turns
  return totals
}

export function hourTotals(hours: readonly (readonly number[])[]): number[] {
  return Array.from({ length: 24 }, (_, h) => hours.reduce((sum, row) => sum + (row[h] ?? 0), 0))
}

export function weekdayTotals(hours: readonly (readonly number[])[]): number[] {
  return Array.from({ length: 7 }, (_, d) => (hours[d] ?? []).reduce((sum, n) => sum + n, 0))
}

/** The single busiest weekday-and-hour slot, or null when there are no prompts at all. */
export function peakSlot(hours: readonly (readonly number[])[]): { weekday: number; hour: number; count: number } | null {
  let best: { weekday: number; hour: number; count: number } | null = null
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const count = hours[d]?.[h] ?? 0
      if (count > 0 && (!best || count > best.count)) best = { weekday: d, hour: h, count }
    }
  }
  return best
}

export type Chronotype = 'night-owl' | 'early-bird' | 'daytime'

export function chronotype(hours: readonly (readonly number[])[]): { kind: Chronotype; share: number } {
  const byHour = hourTotals(hours)
  const total = byHour.reduce((a, b) => a + b, 0)
  if (total === 0) return { kind: 'daytime', share: 0 }
  const night = byHour.reduce((sum, n, h) => sum + (h >= 22 || h < 5 ? n : 0), 0) / total
  const morning = byHour.reduce((sum, n, h) => sum + (h >= 5 && h < 9 ? n : 0), 0) / total
  if (night >= 0.2) return { kind: 'night-owl', share: night }
  if (morning >= 0.25) return { kind: 'early-bird', share: morning }
  return { kind: 'daytime', share: 1 - night - morning }
}

export function weekendShare(hours: readonly (readonly number[])[]): number {
  const byDay = weekdayTotals(hours)
  const total = byDay.reduce((a, b) => a + b, 0)
  return total === 0 ? 0 : ((byDay[0] ?? 0) + (byDay[6] ?? 0)) / total
}

/** "45m", "7h 20m", "4d 1h". */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 === 0 ? `${h}h` : `${h}h ${m % 60}m`
  const d = Math.floor(h / 24)
  return h % 24 === 0 ? `${d}d` : `${d}d ${h % 24}h`
}

export interface CalendarCell {
  date: string
  col: number
  row: number
  turns: number
  sessions: number
  level: HeatLevel
}

export interface CalendarLayout {
  cells: CalendarCell[]
  weeks: number
  months: Array<{ label: string; col: number }>
}

const DAY_MS = 86_400_000
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Every day of the year as a GitHub-style grid: columns are weeks (Sunday first), rows are weekdays. */
export function calendarLayout(year: number, days: readonly CopilotCliDay[]): CalendarLayout {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const level = heatLevels(days.map((d) => d.turns))
  const start = Date.UTC(year, 0, 1)
  const offset = new Date(start).getUTCDay()
  const total = Math.round((Date.UTC(year + 1, 0, 1) - start) / DAY_MS)
  const cells: CalendarCell[] = []
  const months: Array<{ label: string; col: number }> = []
  for (let i = 0; i < total; i++) {
    const at = new Date(start + i * DAY_MS)
    const date = `${year}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`
    const col = Math.floor((i + offset) / 7)
    const day = byDate.get(date)
    cells.push({ date, col, row: (i + offset) % 7, turns: day?.turns ?? 0, sessions: day?.sessions ?? 0, level: level(day?.turns ?? 0) })
    if (at.getUTCDate() === 1 || i === 0) {
      const previous = months[months.length - 1]
      if (!previous || col - previous.col >= 3) months.push({ label: MONTH_SHORT[at.getUTCMonth()] as string, col })
    }
  }
  const lastCell = cells[cells.length - 1]
  return { cells, weeks: (lastCell?.col ?? 0) + 1, months }
}

export function topDays(days: readonly CopilotCliDay[], count: number): CopilotCliDay[] {
  return [...days].sort((a, b) => b.turns - a.turns || b.tokens - a.tokens || (a.date < b.date ? -1 : 1)).slice(0, count)
}

export interface Share {
  name: string
  value: number
  fraction: number
}

/** Top entries by value plus an "Other" bucket, as fractions of the whole. */
export function shares(items: ReadonlyArray<{ name: string; value: number }>, limit: number): Share[] {
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const total = sorted.reduce((sum, i) => sum + i.value, 0)
  if (total === 0) return []
  const head = sorted.slice(0, limit)
  const rest = sorted.slice(limit).reduce((sum, i) => sum + i.value, 0)
  const rows = rest > 0 ? [...head, { name: 'Other', value: rest }] : head
  return rows.map((r) => ({ ...r, fraction: r.value / total }))
}

export interface ModelRow {
  name: string
  requests: number
  tokens: number
  premiumRequests: number
  /** Share of all model calls. */
  fraction: number
}

/** Every model merged by display name, busiest first. */
export function modelRows(models: readonly CopilotCliModel[]): ModelRow[] {
  const byLabel = new Map<string, Omit<ModelRow, 'fraction'>>()
  for (const m of models) {
    const name = modelLabel(m.name)
    const row = byLabel.get(name) ?? { name, requests: 0, tokens: 0, premiumRequests: 0 }
    row.requests += m.requests
    row.tokens += m.tokens
    row.premiumRequests += m.premiumRequests
    byLabel.set(name, row)
  }
  const total = [...byLabel.values()].reduce((sum, r) => sum + r.requests, 0)
  return [...byLabel.values()]
    .sort((a, b) => b.requests - a.requests || b.tokens - a.tokens || a.name.localeCompare(b.name))
    .map((r) => ({ ...r, fraction: total > 0 ? r.requests / total : 0 }))
}

const TOOL_NAMES: Record<string, string> = {
  edit: 'Edited existing files',
  create: 'Created new files',
  apply_patch: 'Applied patches',
}

export function friendlyToolName(name: string): string {
  return Object.prototype.hasOwnProperty.call(TOOL_NAMES, name) ? (TOOL_NAMES[name] as string) : name
}

const MODEL_WORDS: Record<string, string> = {
  mai: 'MAI',
  gguf: 'GGUF',
  gpu: 'GPU',
  npu: 'NPU',
  cpu: 'CPU',
  eap: 'EAP',
  xhigh: 'XHigh',
}

/**
 * "claude-sonnet-4.5" -> "Claude Sonnet 4.5", "gpt-5-mini" -> "GPT-5 Mini", "qwen2.5-coder:1.5b" -> "Qwen2.5 Coder 1.5B".
 * Local model ids lose their "owner/" prefix and non-size tags (":latest", ":Q4_K_M", ":5"). Unknown ids stay readable.
 */
export function modelLabel(id: string): string {
  const [base = '', tag = ''] = (id.split('/').pop() ?? id).split(':')
  const size = /^\d+(\.\d+)?[bm]$/i.test(tag) ? tag.toUpperCase() : ''
  const parts = [...base.split(/[-_\s]+/), size].filter(Boolean)
  if (parts.length === 0) return id
  const words: string[] = []
  for (const part of parts) {
    const previous = words[words.length - 1]
    if (/^\d+$/.test(part) && previous !== undefined && /^\d+(\.\d+)*$/.test(previous)) words[words.length - 1] = `${previous}.${part}`
    else words.push(part)
  }
  const [first = '', ...rest] = words
  const head = first.toLowerCase() === 'gpt' && rest[0] !== undefined && /^\d/.test(rest[0]) ? `GPT-${rest.shift()}` : titleWord(first)
  return [head, ...rest.map(titleWord)].join(' ')
}

function titleWord(word: string): string {
  const known = MODEL_WORDS[word.toLowerCase()]
  if (known) return known
  if (/^\d+(\.\d+)?b$/.test(word)) return word.toUpperCase()
  if (/^\d/.test(word)) return word
  return word.charAt(0).toUpperCase() + word.slice(1)
}

export interface Headline {
  title: string
  lines: string[]
}

/** Warm, never-mean copy about the shape of the year. */
export function headline(usage: CopilotCliUsage): Headline {
  const { activeDays, sessions, turns, modelCalls } = usage.totals
  const title =
    activeDays >= 250
      ? 'Daily ritual unlocked.'
      : activeDays >= 120
        ? 'That is a proper habit.'
        : activeDays >= 40
          ? 'A regular, prompt after prompt.'
          : activeDays >= 10
            ? 'Getting comfortable in there.'
            : 'A promising start.'
  const lines = [`${formatInt(sessions)} ${sessions === 1 ? 'session' : 'sessions'} across ${formatInt(activeDays)} ${activeDays === 1 ? 'day' : 'days'}.`]
  const peak = peakSlot(usage.hours)
  if (peak) lines.push(`Your sweet spot: ${WEEKDAY_NAMES[peak.weekday]}s around ${hourLabel(peak.hour)}.`)
  const rhythm = chronotype(usage.hours)
  if (rhythm.kind === 'night-owl') lines.push(`Night-owl energy: ${Math.round(rhythm.share * 100)}% of your prompts landed after 10 PM.`)
  else if (rhythm.kind === 'early-bird') lines.push(`Early-bird energy: ${Math.round(rhythm.share * 100)}% of your prompts came before 9 AM.`)
  else if (weekendShare(usage.hours) >= 0.28) lines.push('Weekends count too: you kept building when most people clocked out.')
  else if (turns > 0 && modelCalls / turns >= 5) lines.push(`Every prompt you typed set about ${Math.round(modelCalls / turns)} model calls in motion.`)
  return { title, lines }
}

/** One-sentence description of the hour-of-week heatmap for assistive tech. */
export function hoursSummary(hours: readonly (readonly number[])[]): string {
  const peak = peakSlot(hours)
  if (!peak) return 'No prompts to chart.'
  const busiestHour = hourTotals(hours).reduce((best, n, h, all) => (n > (all[best] ?? 0) ? h : best), 0)
  const busiestDay = weekdayTotals(hours).reduce((best, n, d, all) => (n > (all[best] ?? 0) ? d : best), 0)
  return `Busiest slot: ${WEEKDAY_NAMES[peak.weekday]} at ${hourLabel(peak.hour)} with ${formatInt(peak.count)} prompts. Busiest day overall: ${WEEKDAY_NAMES[busiestDay]}. Busiest hour overall: ${hourLabel(busiestHour)}.`
}

export function describeDay(day: { date: string; turns: number; sessions: number }): string {
  return `${formatDate(day.date, 'short')}: ${formatInt(day.turns)} ${day.turns === 1 ? 'prompt' : 'prompts'} in ${formatInt(day.sessions)} ${day.sessions === 1 ? 'session' : 'sessions'}`
}

/** Prompts where Copilot chose the models: HydraFusion multi-model runs plus Copilot Fusion and Auto picks. */
export function fusionAutoPrompts(usage: Pick<CopilotCliUsage, 'hydraFusion' | 'autoRouting'>): number {
  return (usage.hydraFusion?.prompts ?? 0) + (usage.autoRouting?.fusion ?? 0) + (usage.autoRouting?.auto ?? 0)
}
