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

/**
 * JSON Lines written by any coding agent that follows `prompts/export-agent-usage.md`: a header line, then one line
 * per session per local day. The page aggregates it into the same in-memory shape as a Copilot export.
 */
export const AGENT_USAGE_SCHEMA = 'github-wrapped.agent-usage/1'

/** Agent harnesses with a display name. Anything else is written as `other:<name>`. */
export const HARNESS_LABELS: Readonly<Record<string, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  openclaw: 'OpenClaw',
  cursor: 'Cursor',
  'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode',
  aider: 'Aider',
  cline: 'Cline',
  windsurf: 'Windsurf',
}

/** Agent-log names for the Copilot surfaces, so a Copilot log lands on the existing Copilot surfaces and cards. */
export const COPILOT_HARNESS_ALIASES: Readonly<Record<string, CopilotSurfaceId>> = {
  'copilot-app': 'app',
  'copilot-cli': 'cli',
  'copilot-vscode': 'vscode',
  'copilot-other': 'other',
}

const OTHER_HARNESS_RE = /^other:[a-z0-9][a-z0-9._-]{0,31}$/

/**
 * Where a session ran: one of the Copilot surfaces, a known harness id (`claude-code`, `codex`, ...) or
 * `other:<name>`. Use `normalizeSurfaceId` to check a value from a file.
 */
export type SurfaceId = CopilotSurfaceId | (string & {})

/** The canonical surface id for a value read from a file, or null when it is not one this page knows how to show. */
export function normalizeSurfaceId(raw: unknown): SurfaceId | null {
  if (typeof raw !== 'string') return null
  if ((COPILOT_SURFACE_IDS as readonly string[]).includes(raw)) return raw
  if (Object.prototype.hasOwnProperty.call(COPILOT_HARNESS_ALIASES, raw)) return COPILOT_HARNESS_ALIASES[raw] ?? null
  if (Object.prototype.hasOwnProperty.call(HARNESS_LABELS, raw)) return raw
  return OTHER_HARNESS_RE.test(raw) ? raw : null
}

export function isCopilotSurface(id: SurfaceId): id is CopilotSurfaceId {
  return (COPILOT_SURFACE_IDS as readonly string[]).includes(id)
}

/** The display name for a surface id. */
export function surfaceLabel(id: SurfaceId): string {
  if (isCopilotSurface(id)) return COPILOT_SURFACE_LABELS[id]
  if (Object.prototype.hasOwnProperty.call(HARNESS_LABELS, id)) return HARNESS_LABELS[id] ?? id
  return id.startsWith('other:') ? id.slice('other:'.length) : id
}

export const COPILOT_CLI_LIMITS = {
  maxBytes: 8 * 1024 * 1024,
  /** Lines in an agent-usage log (one per session per day). */
  maxLogLines: 50_000,
  maxSurfaces: 12,
  maxDays: 366,
  maxModels: 200,
  maxTools: 100,
  maxRepos: 100,
  maxFusionTiers: 20,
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

/** Fusion tier ids (HydraFusion and Copilot Fusion share them) with a display name. Anything else is shown as its raw id. */
export const FUSION_TIER_LABELS: Readonly<Record<string, string>> = {
  hydrafusion: 'High',
  'hydrafusion-max': 'Max',
}

/** HydraFusion runs: several models draft, critique and revise one prompt. Their calls are already counted in `models`. */
export interface CopilotFusionUsage {
  prompts: number
  /** Model calls HydraFusion made for those prompts, when the session log recorded them. */
  modelCalls: number
  /** Prompts per Fusion tier, sorted by count, descending. */
  tiers: CopilotCliCount[]
}

/** Prompts where Auto picked a single model. The picked models are already counted in `models`. */
export interface CopilotAutoRouting {
  /** Picks made by plain Auto (no Fusion tier). */
  auto: number
  /** Picks made under a Copilot Fusion tier. */
  fusion: number
  /** Copilot Fusion picks per tier, sorted by count, descending. */
  fusionTiers: CopilotCliCount[]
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
  /** Null when no prompt in this slice went through HydraFusion. */
  hydraFusion: CopilotFusionUsage | null
  /** Null when Auto never picked a model in this slice. */
  autoRouting: CopilotAutoRouting | null
}

export interface CopilotSurfaceUsage extends CopilotUsageBody {
  id: SurfaceId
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
