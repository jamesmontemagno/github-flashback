/** The original, CLI-only schema. Still read, and treated as a single "cli" surface. */
export const COPILOT_CLI_SCHEMA = 'github-wrapped.copilot-cli/1'
/** Current schema written by `scripts/export-copilot-usage.mjs`: one aggregate body per Copilot surface. */
export const COPILOT_USAGE_SCHEMA = 'github-wrapped.copilot/2'

/**
 * Where a Copilot session ran. `unlabeled` is an app or CLI session that does not record which one (older
 * sessions, or ones whose folder was removed). `other` covers SDK and custom clients.
 */
export type CopilotSurfaceId = 'app' | 'cli' | 'vscode' | 'unlabeled' | 'other'
export const COPILOT_SURFACE_IDS: readonly CopilotSurfaceId[] = ['app', 'cli', 'vscode', 'unlabeled', 'other']

export const COPILOT_SURFACE_LABELS: Readonly<Record<CopilotSurfaceId, string>> = {
  app: 'Copilot app',
  cli: 'Copilot CLI',
  vscode: 'VS Code',
  unlabeled: 'App or CLI (unlabeled)',
  other: 'SDK & other',
}

export const COPILOT_CLI_LIMITS = {
  maxBytes: 2 * 1024 * 1024,
  maxDays: 366,
  maxModels: 200,
  maxTools: 100,
  maxRepos: 100,
  maxNameLength: 64,
  minYear: 2020,
  maxYear: 2100,
  /** A single count can never be larger than this (guards against absurd or hostile numbers). */
  maxCount: 1e12,
} as const

export interface CopilotCliTotals {
  sessions: number
  turns: number
  responses: number
  activeDays: number
  modelCalls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
  premiumRequests: number
  sessionMinutes: number
}

export interface CopilotCliDay {
  /** `YYYY-MM-DD`, local to the person who exported. */
  date: string
  sessions: number
  turns: number
  tokens: number
}

export interface CopilotCliModel {
  name: string
  requests: number
  tokens: number
  premiumRequests: number
}

export interface CopilotCliCount {
  name: string
  count: number
}

export interface CopilotCliInitiators {
  user: number
  agent: number
  subAgent: number
  other: number
}

/** Everything measured for one slice of Copilot usage: a single surface, or all surfaces merged. */
export interface CopilotUsageBody {
  totals: CopilotCliTotals
  /** Active days only, sorted ascending. */
  days: CopilotCliDay[]
  /** 7 rows (Sunday = 0) of 24 hourly prompt counts, in the exporter's local time. */
  hours: number[][]
  /** Sorted by requests, descending. */
  models: CopilotCliModel[]
  /** File-edit tools, sorted by count, descending. */
  tools: CopilotCliCount[]
  initiators: CopilotCliInitiators
  longestSession: { minutes: number; turns: number; date: string | null } | null
  longestStreak: { days: number; start: string; end: string } | null
  busiestDay: { date: string; turns: number; sessions: number } | null
  /** False when the source does not record premium requests (VS Code chat logs do not), so 0 means "unknown". */
  premiumTracked: boolean
}

export interface CopilotSurfaceUsage extends CopilotUsageBody {
  id: CopilotSurfaceId
}

/**
 * The validated, in-memory shape of an exported Copilot usage file. The top-level body is every surface merged
 * together (what the headline numbers use); `surfaces` keeps the per-surface split. Collections are arrays, never
 * dictionaries. The name is historical: it covers the Copilot app, CLI and VS Code.
 */
export interface CopilotCliUsage extends CopilotUsageBody {
  schema: typeof COPILOT_CLI_SCHEMA | typeof COPILOT_USAGE_SCHEMA
  year: number
  generatedAt: string | null
  /** Surfaces that have activity, busiest first. */
  surfaces: CopilotSurfaceUsage[]
  /** Present only when the exporter used `--include-repos`. */
  repos: CopilotCliCount[] | null
}

export type CopilotUsage = CopilotCliUsage
