/** Typings for scripts/export-copilot-usage.mjs, so the tests can import it from TypeScript. */

export declare const SCHEMA: 'github-wrapped.copilot-cli/1'

export declare const EXIT: Readonly<{ ok: 0; failed: 1; usage: 2; database: 3; empty: 4; environment: 5 }>

export declare class ExportError extends Error {
  exitCode: number
  constructor(message: string, exitCode?: number)
}

export declare const HELP: string

export interface ExportOptions {
  year: number
  out: string
  db: string | null
  timeZone: string | null
  includeRepos: boolean
  dryRun: boolean
  help: boolean
}

export interface ExportedUsage {
  schema: typeof SCHEMA
  year: number
  generatedAt: string
  totals: {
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
  days: Record<string, { sessions: number; turns: number; tokens: number }>
  hours: number[][]
  models: Record<string, { requests: number; tokens: number; premiumRequests: number }>
  tools: Record<string, number>
  initiators: { user: number; agent: number; subAgent: number; other: number }
  longestSession: { minutes: number; turns: number; date: string } | null
  longestStreak: { days: number; start: string; end: string } | null
  busiestDay: { date: string; turns: number; sessions: number } | null
  repos?: Record<string, number>
}

/** The slice of `node:sqlite`'s Database that the exporter relies on. */
export interface SqliteLike {
  exec(sql: string): void
  prepare(sql: string): { all(...params: unknown[]): Record<string, unknown>[] }
  close(): void
}

export type SqliteConstructor = new (path: string, options?: { readOnly?: boolean }) => SqliteLike

export interface MainIo {
  stdout?: (line: string) => void
  stderr?: (line: string) => void
  env?: Record<string, string | undefined>
  now?: Date
  cwd?: string
  home?: string
  Database?: SqliteConstructor
}

export declare function parseArgs(argv: string[], now?: Date): ExportOptions
export declare function resolveDbPath(options?: { db?: string | null; env?: Record<string, string | undefined>; home?: string }): string
export declare function resolveTimeZone(timeZone?: string | null): string
export declare function yearBounds(year: number, timeZone: string): { start: number; end: number }
export declare function loadSqlite(): Promise<SqliteConstructor>
export declare function openReadOnly(Database: SqliteConstructor, dbPath: string): SqliteLike
export declare function friendlyDatabaseError(error: unknown, dbPath?: string): ExportError
export declare function yearsWithActivity(db: SqliteLike): number[]
export declare function aggregateUsage(
  db: SqliteLike,
  options: { year: number; timeZone?: string | null; includeRepos?: boolean; now?: Date },
): ExportedUsage
export declare function isEmptyYear(usage: ExportedUsage): boolean
export declare function summarize(usage: ExportedUsage): string[]
export declare function privacyNotice(includeRepos: boolean): string[]
export declare function main(argv?: string[], io?: MainIo): Promise<number>
