/** Typings for scripts/export-copilot-usage.mjs, so the tests can import it from TypeScript. */

export declare const SCHEMA: 'github-wrapped.copilot/2'

export declare const EXIT: Readonly<{ ok: 0; failed: 1; usage: 2; database: 3; empty: 4; environment: 5 }>

export type SurfaceId = 'app' | 'cli' | 'vscode' | 'unlabeled' | 'other'
export declare const SURFACE_ORDER: readonly SurfaceId[]
export declare const SURFACE_LABELS: Readonly<Record<SurfaceId, string>>

export declare class ExportError extends Error {
  exitCode: number
  constructor(message: string, exitCode?: number)
}

export declare const HELP: string

export interface ExportOptions {
  year: number
  out: string
  db: string | null
  vscodeDirs: string[]
  vscode: boolean
  timeZone: string | null
  includeRepos: boolean
  dryRun: boolean
  help: boolean
}

export interface ExportedSurface {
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
  premiumTracked: boolean
  /** Only present when HydraFusion ran at least one prompt. Tier id -> prompts. */
  hydraFusion?: { prompts: number; modelCalls: number; tiers: Record<string, number> }
  /** Only present when Auto picked a model at least once. `fusion` counts picks made under a Copilot Fusion tier. */
  autoRouting?: { auto: number; fusion: number; fusionTiers: Record<string, number> }
}

export interface ExportedUsage {
  schema: typeof SCHEMA
  year: number
  generatedAt: string
  surfaces: Partial<Record<SurfaceId, ExportedSurface>>
  repos?: Record<string, number>
}

export interface SurfaceAccumulator {
  premiumTracked: boolean
  [key: string]: unknown
}

export interface Accumulators {
  surfaces: Map<SurfaceId, SurfaceAccumulator>
  sessionIds: Set<string>
}

export interface ChatRequest {
  ts: number | null
  model: string
  prompt: number
  completion: number
  elapsed: number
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
  platform?: NodeJS.Platform
  Database?: SqliteConstructor
  /** Chat logs to read instead of scanning the VS Code folders (for tests). */
  chatFiles?: string[]
  /** Replaces the workspace.yaml lookup (for tests). */
  surfaceOf?: (sessionId: string) => SurfaceId
}

export declare function parseArgs(argv: string[], now?: Date): ExportOptions
export declare function resolveDbPath(options?: { db?: string | null; env?: Record<string, string | undefined>; home?: string }): string
export declare function defaultVsCodeDirs(options?: { env?: Record<string, string | undefined>; home?: string; platform?: NodeJS.Platform }): string[]
export declare function surfaceForClient(client: string | null | undefined, hasVscodeMarker?: boolean): SurfaceId
export declare function createSurfaceResolver(stateDir: string | null, appSessionTypes?: Map<string, string> | null): (sessionId: string) => SurfaceId
export declare function readAppSessionTypes(Database: SqliteConstructor | null | undefined, appDbPath: string): Map<string, string>
export declare function surfaceForAppSessionType(type: string | null | undefined): SurfaceId | null
export declare function createAccumulators(): Accumulators
export declare function createSurfaceAccumulator(): SurfaceAccumulator
export declare function finalizeSurface(acc: SurfaceAccumulator): ExportedSurface | null
export declare function buildDocument(accs: Accumulators, options: { year: number; now?: Date; repos?: Map<string, number> | null }): ExportedUsage
export declare function collectFromDatabase(
  db: SqliteLike,
  options: { year: number; timeZone?: string | null; includeRepos?: boolean; surfaceOf?: (sessionId: string) => SurfaceId },
  accs: Accumulators,
): Map<string, number> | null
export declare function parseChatLog(text: string, options?: { json?: boolean }): { sessionId: string | null; creation: number | null; requests: ChatRequest[] }
export declare function findChatFiles(userDirs: string[]): string[]
export declare function collectRouting(
  stateDir: string,
  options: { year: number; timeZone?: string | null; surfaceOf?: (sessionId: string) => SurfaceId },
  accs: Accumulators,
): Promise<{ skipped: number }>
export declare function collectFromVsCode(
  files: string[],
  options: { year: number; timeZone?: string | null },
  accs: Accumulators,
): { sessionsCounted: number; skipped: number }
export declare function missingDatabaseError(dbPath: string): ExportError
export declare function resolveTimeZone(timeZone?: string | null): string
export declare function yearBounds(year: number, timeZone: string): { start: number; end: number }
export declare function loadSqlite(): Promise<SqliteConstructor>
export declare function openReadOnly(Database: SqliteConstructor, dbPath: string): SqliteLike
export declare function friendlyDatabaseError(error: unknown, dbPath?: string): ExportError
export declare function yearsWithActivity(db: SqliteLike): number[]
export declare function aggregateUsage(
  db: SqliteLike,
  options: { year: number; timeZone?: string | null; includeRepos?: boolean; now?: Date; surfaceOf?: (sessionId: string) => SurfaceId },
): ExportedUsage
export declare function isEmptyYear(usage: ExportedUsage): boolean
export declare function summarize(usage: ExportedUsage): string[]
export declare function privacyNotice(includeRepos: boolean): string[]
export declare function main(argv?: string[], io?: MainIo): Promise<number>
