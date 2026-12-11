/** Pure planning for the Flashback video: which scenes play, when, and which audio cues fire. No drawing here. */
import type { WrappedStats } from '../../stats/types.ts'
import { hasBoost, hasYears } from '../../cards/mediaModel.ts'
import { hourTotals } from '../../copilotCli/derive.ts'
import { activeSurfaces, hasLocalModels } from '../../copilotCli/mediaModel.ts'
import type { VideoAspectId } from '../../render/types.ts'
import { LATCH_AT, type AudioCue, type VideoScene } from '../types.ts'
import { readableDuration } from '../readingTime.ts'
import { sceneText } from './sceneText.ts'

export type MainSceneId =
  | 'intro'
  | 'totals'
  | 'busiest'
  | 'rhythm'
  | 'languages'
  | 'repos'
  | 'streak'
  | 'years'
  | 'prs'
  | 'boost'
  | 'copilot'
  | 'archetype'
  | 'outro'

/** Scenes drawn from the visitor's own Copilot export. They only exist when one is blended in. */
export type CopilotSceneId = 'copilotOpen' | 'copilotSurfaces' | 'copilotModels' | 'copilotRhythm'

export type SceneId = MainSceneId | CopilotSceneId

/** `main` is the full year; `copilot` is the short Copilot-only cut (needs an export, else it falls back to `main`). */
export type VideoKind = 'main' | 'copilot'

export const isCopilotScene = (id: string): id is CopilotSceneId => id.startsWith('copilot') && id !== 'copilot'

/** Extra time every content scene holds its finished frame, so viewers can read it before the next scene arrives. */
export const READ_HOLD = 1.2

const hold = (n: number) => n + READ_HOLD

/** Seconds each scene is on screen before the video is fitted to `TARGET_DURATION`. */
export const SCENE_LENGTH: Record<SceneId, number> = {
  intro: 4,
  totals: hold(4.4),
  busiest: hold(4.2),
  rhythm: hold(3.8),
  languages: hold(3.8),
  repos: hold(3.8),
  streak: hold(3.8),
  years: hold(3.8),
  prs: hold(3.6),
  boost: hold(3.8),
  copilot: hold(4.2),
  archetype: hold(4.4),
  outro: 4.4,
  copilotOpen: 3.6,
  copilotSurfaces: hold(3.6),
  copilotModels: hold(3.6),
  copilotRhythm: hold(3.6),
}

/** The full video aims for this many seconds, whatever the number of scenes. */
export const TARGET_DURATION = 75

/** Tape-scrub window centred on each scene boundary, in seconds. The rewind cue uses the same window. */
export const TRANSITION = 0.5

/** Bookends keep their own length; the content scenes between them stretch or shrink to fill the budget. */
const FIXED_SCENES: ReadonlySet<SceneId> = new Set(['intro', 'outro', 'copilotOpen'])
/** How far content scenes may be squeezed or stretched to hit the budget (short cuts stay short). */
const MIN_SCALE = 0.7
const MAX_SCALE = 1.15
/** Shortest any content scene may get: its reveals plus the read hold. */
const MIN_CONTENT = 3.4 + READ_HOLD
/** Wordier scenes get a share of their extra reading time, capped so one scene cannot hog the budget. */
const READING_WEIGHT = 0.4
const READING_CAP = 1.2
const FIXED_READING_CAP = 1

const TITLES: Record<SceneId, string> = {
  intro: 'Intro',
  totals: 'Contributions',
  busiest: 'Busiest day',
  rhythm: 'Rhythm',
  languages: 'Languages',
  repos: 'Repositories',
  streak: 'Streak',
  years: 'Your years',
  prs: 'Pull request facts',
  boost: 'The exact numbers',
  copilot: 'Copilot',
  archetype: 'Archetype',
  outro: 'Get yours',
  copilotOpen: 'Your AI year',
  copilotSurfaces: 'Where you prompt',
  copilotModels: 'Your models',
  copilotRhythm: 'Prompt rhythm',
}

const ORDER: SceneId[] = [
  'intro',
  'totals',
  'busiest',
  'rhythm',
  'languages',
  'repos',
  'streak',
  'years',
  'prs',
  'boost',
  'copilot',
  'copilotSurfaces',
  'copilotModels',
  'copilotRhythm',
  'archetype',
  'outro',
]

/** The short Copilot-only cut: the opener, the blended Copilot scene, then the export's own scenes. */
const COPILOT_ORDER: SceneId[] = ['copilotOpen', 'copilot', 'copilotSurfaces', 'copilotModels', 'copilotRhythm', 'outro']

/** Asks for the Copilot-only cut but only gets it when there is an export to build it from. */
export function resolveKind(stats: WrappedStats, kind: VideoKind = 'main'): VideoKind {
  return kind === 'copilot' && stats.localCopilot !== undefined ? 'copilot' : 'main'
}

/** Scenes whose data is empty are dropped. */
export function hasScene(stats: WrappedStats, id: SceneId): boolean {
  switch (id) {
    case 'copilotOpen':
      return stats.localCopilot !== undefined
    case 'copilotSurfaces':
      return stats.localCopilot !== undefined && activeSurfaces(stats.localCopilot).length >= 2
    case 'copilotModels':
      return hasLocalModels(stats)
    case 'copilotRhythm':
      return stats.localCopilot !== undefined && hourTotals(stats.localCopilot.hours).some((n) => n > 0)
    case 'copilot':
      return stats.copilot.detected
    case 'years':
      return hasYears(stats)
    case 'boost':
      return hasBoost(stats)
    case 'prs': {
      const p = stats.prs
      return Boolean(p.fastestMerge || p.longestLived || p.hottestThread || stats.commitText.topWord || stats.commitText.emoji.length > 0 || (stats.totals.mergeRate.provenance !== 'unavailable' && stats.totals.mergeRate.value != null))
    }
    case 'languages':
      return stats.languages.length > 0
    case 'repos':
      return stats.topRepos.length > 0 || stats.collaborators.length > 0
    case 'rhythm':
      return stats.timing.sampleSize > 0 || stats.calendar.total > 0
    default:
      return true
  }
}

/** A scene's own length before budgeting: its base length plus a capped share of the time its visible copy needs. */
export function sceneLength(id: SceneId, stats: WrappedStats, kind: VideoKind = 'main', aspect: VideoAspectId = 'vertical'): number {
  const base = SCENE_LENGTH[id]
  const revealEnd = id === 'intro' || id === 'copilotOpen' ? 2.1 : id === 'outro' ? 2 : base - READ_HOLD
  const extra = Math.max(0, readableDuration(base, revealEnd, sceneText(stats, id, kind, aspect)) - base)
  return base + (FIXED_SCENES.has(id) ? Math.min(FIXED_READING_CAP, extra * READING_WEIGHT) : Math.min(READING_CAP, extra * READING_WEIGHT))
}

export function planScenes(stats: WrappedStats, kind: VideoKind = 'main', aspect: VideoAspectId = 'vertical'): { scenes: VideoScene[]; ids: SceneId[]; duration: number } {
  const resolvedKind = resolveKind(stats, kind)
  const ids = (resolvedKind === 'copilot' ? COPILOT_ORDER : ORDER).filter((id) => hasScene(stats, id))
  const natural = ids.map((id) => sceneLength(id, stats, resolvedKind, aspect))
  let fixed = 0
  let content = 0
  ids.forEach((id, i) => {
    if (FIXED_SCENES.has(id)) fixed += natural[i]
    else content += natural[i]
  })
  const scale = content > 0 ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, (TARGET_DURATION - fixed) / content)) : 1
  const scenes: VideoScene[] = []
  let at = 0
  ids.forEach((id, i) => {
    const len = FIXED_SCENES.has(id) ? natural[i] : Math.max(MIN_CONTENT, natural[i] * scale)
    const end = round(at + len)
    scenes.push({ id, title: TITLES[id], start: at, end })
    at = end
  })
  return { scenes, ids, duration: round(at) }
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Count-up tick times across [from, to]: dense at the start, thinning out as the number settles. */
function ticks(from: number, to: number, count: number): AudioCue[] {
  const out: AudioCue[] = []
  for (let i = 0; i < count; i++) {
    const p = i / Math.max(1, count - 1)
    out.push({ t: round(from + (to - from) * (1 - (1 - p) ** 1.6)), kind: 'tick', intensity: 0.35 + 0.4 * p })
  }
  return out
}

/** Beats relative to each scene's start. The picture uses the same offsets, so sound and visuals stay locked. */
export function sceneCues(id: SceneId, start: number, end: number): AudioCue[] {
  const at = (dt: number) => round(Math.min(end - 0.05, start + dt))
  const whoosh: AudioCue = { t: round(Math.max(0, start - 0.1)), kind: 'whoosh', intensity: 0.7 }
  switch (id) {
    case 'intro':
      return [
        { t: 0.05, kind: 'whoosh', intensity: 0.5 },
        { t: at(0.5), kind: 'pop', intensity: 0.6 },
        { t: at(LATCH_AT), kind: 'latch', intensity: 0.9 },
        { t: at(1.55), kind: 'hit', intensity: 0.7 },
      ]
    case 'totals':
      return [
        whoosh,
        ...ticks(at(0.45), at(1.9), 12),
        { t: at(2.0), kind: 'hit', intensity: 1 },
        { t: at(2.18), kind: 'pop', intensity: 0.55 },
        { t: at(2.39), kind: 'pop', intensity: 0.55 },
        { t: at(2.6), kind: 'pop', intensity: 0.55 },
      ]
    case 'busiest':
      return [whoosh, ...ticks(at(0.4), at(1.4), 5), { t: at(1.6), kind: 'chime', intensity: 0.9 }, { t: at(2.8), kind: 'hit', intensity: 0.6 }]
    case 'rhythm':
      return [whoosh, ...ticks(at(0.4), at(1.5), 4), { t: at(1.7), kind: 'chime', intensity: 0.8 }, { t: at(2.5), kind: 'pop', intensity: 0.5 }]
    case 'languages':
      return [whoosh, { t: at(0.5), kind: 'pop', intensity: 0.5 }, { t: at(0.9), kind: 'pop', intensity: 0.5 }, { t: at(1.3), kind: 'hit', intensity: 0.8 }, { t: at(2.0), kind: 'chime', intensity: 0.7 }]
    case 'repos':
      return [whoosh, { t: at(0.6), kind: 'pop', intensity: 0.6 }, { t: at(1.0), kind: 'pop', intensity: 0.6 }, { t: at(1.4), kind: 'pop', intensity: 0.6 }, { t: at(2.4), kind: 'chime', intensity: 0.7 }]
    case 'streak':
      return [whoosh, ...ticks(at(0.4), at(1.6), 8), { t: at(1.8), kind: 'hit', intensity: 0.9 }, { t: at(2.5), kind: 'chime', intensity: 0.5 }]
    case 'years':
      return [whoosh, ...ticks(at(0.3), at(1.7), 9), { t: at(1.85), kind: 'hit', intensity: 0.85 }, { t: at(2.15), kind: 'chime', intensity: 0.7 }, { t: at(2.4), kind: 'pop', intensity: 0.5 }]
    case 'boost':
      return [whoosh, { t: at(0.35), kind: 'pop', intensity: 0.6 }, ...ticks(at(0.5), at(1.6), 8), { t: at(1.75), kind: 'hit', intensity: 0.85 }, { t: at(2.05), kind: 'chime', intensity: 0.7 }, { t: at(2.4), kind: 'pop', intensity: 0.5 }]
    case 'prs':
      return [whoosh, { t: at(0.6), kind: 'pop', intensity: 0.6 }, { t: at(1.3), kind: 'pop', intensity: 0.6 }, { t: at(2.0), kind: 'chime', intensity: 0.7 }]
    case 'copilot':
      return [
        { t: round(Math.max(0, start - 0.5)), kind: 'riser', intensity: 0.6, duration: 0.5 },
        { t: at(0.1), kind: 'sparkle', intensity: 1 },
        { t: at(0.9), kind: 'pop', intensity: 0.6 },
        { t: at(1.6), kind: 'sparkle', intensity: 0.7 },
        { t: at(2.3), kind: 'pop', intensity: 0.6 },
        { t: at(3.0), kind: 'sparkle', intensity: 0.7 },
      ]
    case 'archetype':
      return [{ t: round(Math.max(0, start - 0.1)), kind: 'whoosh', intensity: 0.5 }, { t: at(0.3), kind: 'riser', intensity: 0.9, duration: 1.2 }, { t: at(1.6), kind: 'hit', intensity: 1 }, { t: at(1.65), kind: 'chime', intensity: 1 }, { t: at(2.6), kind: 'pop', intensity: 0.5 }, { t: at(3.0), kind: 'pop', intensity: 0.5 }]
    case 'outro':
      return [whoosh, { t: at(0.4), kind: 'pop', intensity: 0.6 }, { t: at(1.0), kind: 'chime', intensity: 0.8 }, { t: at(1.4), kind: 'finale', intensity: 1 }]
    case 'copilotOpen':
      return [
        { t: 0.05, kind: 'whoosh', intensity: 0.5 },
        { t: at(0.3), kind: 'sparkle', intensity: 1 },
        { t: at(LATCH_AT), kind: 'latch', intensity: 0.9 },
        { t: at(1.55), kind: 'hit', intensity: 0.7 },
        { t: at(2.4), kind: 'chime', intensity: 0.7 },
      ]
    case 'copilotSurfaces':
      return [whoosh, { t: at(0.4), kind: 'sparkle', intensity: 0.7 }, { t: at(0.9), kind: 'pop', intensity: 0.5 }, { t: at(1.2), kind: 'hit', intensity: 0.8 }, { t: at(2.0), kind: 'chime', intensity: 0.7 }]
    case 'copilotModels':
      return [whoosh, { t: at(0.5), kind: 'pop', intensity: 0.6 }, { t: at(0.9), kind: 'pop', intensity: 0.55 }, { t: at(1.3), kind: 'pop', intensity: 0.5 }, { t: at(1.7), kind: 'sparkle', intensity: 0.7 }, { t: at(2.2), kind: 'chime', intensity: 0.7 }]
    case 'copilotRhythm':
      return [whoosh, ...ticks(at(0.4), at(1.5), 4), { t: at(1.7), kind: 'chime', intensity: 0.8 }, { t: at(2.4), kind: 'sparkle', intensity: 0.6 }]
  }
}

/** One downward tape-rewind sweep centred on every scene boundary, so the sound lands on the scrub transition. */
export function rewindCues(scenes: readonly VideoScene[]): AudioCue[] {
  return scenes.slice(1).map((s) => ({ t: round(s.start - TRANSITION / 2), kind: 'rewind', duration: TRANSITION, intensity: 0.5 }))
}

export function buildCues(_stats: WrappedStats, scenes: readonly VideoScene[]): AudioCue[] {
  const cues = [...scenes.flatMap((s) => sceneCues(s.id as SceneId, s.start, s.end)), ...rewindCues(scenes)]
  const duration = scenes.length ? scenes[scenes.length - 1].end : 0
  return cues
    .map((c) => ({ ...c, t: Math.max(0, Math.min(duration - 0.02, c.t)) }))
    .sort((a, b) => a.t - b.t)
}
