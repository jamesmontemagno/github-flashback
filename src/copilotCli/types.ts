/** Schema id written by `scripts/export-copilot-usage.mjs` and accepted by the importer. */
export const COPILOT_CLI_SCHEMA = 'github-wrapped.copilot-cli/1'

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

/** The validated, in-memory shape of an exported Copilot CLI usage file. Collections are arrays, never dictionaries. */
export interface CopilotCliUsage {
  schema: typeof COPILOT_CLI_SCHEMA
  year: number
  generatedAt: string | null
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
  /** Present only when the exporter used `--include-repos`. */
  repos: CopilotCliCount[] | null
}
