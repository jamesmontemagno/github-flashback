/** Pure view-models for the Copilot-only cards and video scenes. No drawing, no canvas. */
import type { WrappedStats } from '../stats/types.ts'
import { type Chronotype, chronotype, hourTotals, modelLabel } from './derive.ts'
import { surfaceShares } from './blend.ts'
import type { CopilotCliModel, CopilotCliUsage, SurfaceId } from './types.ts'

/** The three surfaces that get their own card and scene. "SDK & other" only shows up in the totals. */
export const MAIN_COPILOT_SURFACES = ['app', 'cli', 'vscode'] as const
export type MainCopilotSurface = (typeof MAIN_COPILOT_SURFACES)[number]

export interface ModelRow {
  id: string
  label: string
  calls: number
  tokens: number
  /** Fraction of all model calls in the slice, 0-1. */
  share: number
}

function rowsOf(models: readonly CopilotCliModel[], limit: number): { rows: ModelRow[]; total: number; count: number } {
  const total = models.reduce((sum, m) => sum + Math.max(0, m.requests), 0)
  const rows = models
    .filter((m) => m.requests > 0)
    .slice(0, limit)
    .map((m) => ({ id: m.name, label: modelLabel(m.name), calls: m.requests, tokens: m.tokens, share: total > 0 ? m.requests / total : 0 }))
  return { rows, total, count: models.filter((m) => m.requests > 0).length }
}

export interface ModelsModel {
  /** Busiest first. */
  rows: ModelRow[]
  top: ModelRow
  /** Models used at all, not only the ones listed. */
  count: number
  calls: number
  tokens: number
  /** Prompts run by HydraFusion, 0 when none. */
  hydraFusionPrompts: number
  /** Prompts where Copilot Fusion picked the model, 0 when none. */
  fusionPicks: number
  /** Prompts where plain Auto picked the model, 0 when none. */
  autoPicks: number
}

/** The model leaderboard across every surface, or null when the export has no model calls. */
export function modelsModel(usage: CopilotCliUsage, limit = 5): ModelsModel | null {
  const { rows, total, count } = rowsOf(usage.models, limit)
  const top = rows[0]
  if (!top) return null
  return {
    rows,
    top,
    count,
    calls: total,
    tokens: usage.totals.inputTokens + usage.totals.outputTokens,
    hydraFusionPrompts: usage.hydraFusion?.prompts ?? 0,
    fusionPicks: usage.autoRouting?.fusion ?? 0,
    autoPicks: usage.autoRouting?.auto ?? 0,
  }
}

export interface SurfaceModel {
  id: SurfaceId
  label: string
  prompts: number
  sessions: number
  activeDays: number
  tokens: number
  /** Fraction of all prompts across surfaces, 0-1. */
  share: number
  /** True when more than one surface has activity, so a share is worth printing. */
  shared: boolean
  /** Prompts per hour of day (24 entries, exporter-local time). */
  hours: number[]
  peakHour: number | null
  rhythm: { kind: Chronotype; share: number }
  /** Top three models on this surface. */
  models: ModelRow[]
}

/** One surface's slice of the export, or null when that surface has no activity. */
export function surfaceModel(usage: CopilotCliUsage, id: SurfaceId): SurfaceModel | null {
  const shares = surfaceShares(usage)
  const entry = shares.find((s) => s.id === id)
  if (!entry) return null
  const { surface } = entry
  const hours = hourTotals(surface.hours)
  const peak = hours.reduce((best, n, h) => (n > (hours[best] ?? 0) ? h : best), 0)
  return {
    id,
    label: entry.label,
    prompts: surface.totals.turns,
    sessions: surface.totals.sessions,
    activeDays: surface.totals.activeDays,
    tokens: surface.totals.inputTokens + surface.totals.outputTokens,
    share: entry.share,
    shared: shares.length > 1,
    hours,
    peakHour: (hours[peak] ?? 0) > 0 ? peak : null,
    rhythm: chronotype(surface.hours),
    models: rowsOf(surface.models, 3).rows,
  }
}

/** The surfaces to draw cards and scenes for, busiest first. */
export function activeSurfaces(usage: CopilotCliUsage): SurfaceModel[] {
  return MAIN_COPILOT_SURFACES.map((id) => surfaceModel(usage, id)).filter((m): m is SurfaceModel => m !== null).sort((a, b) => b.prompts - a.prompts)
}

export const hasLocalSurface =
  (id: MainCopilotSurface) =>
  (stats: WrappedStats): boolean =>
    stats.localCopilot !== undefined && surfaceModel(stats.localCopilot, id) !== null

export const hasLocalModels = (stats: WrappedStats): boolean => stats.localCopilot !== undefined && modelsModel(stats.localCopilot) !== null
