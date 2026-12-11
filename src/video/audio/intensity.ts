/** Maps video scenes to a musical intensity curve (0 sparse .. 1 full) that drives which layers play. */
import type { VideoScene } from '../types.ts'

export type SceneSpan = Pick<VideoScene, 'id' | 'start' | 'end'>

/** Known scene ids -> target intensity. Unknown ids fall back to a rising arc over their position. */
const SCENE_INTENSITY: Readonly<Record<string, number>> = {
  intro: 0.18,
  totals: 0.42,
  busiest: 0.55,
  rhythm: 0.6,
  languages: 0.6,
  streak: 0.64,
  repos: 0.66,
  years: 0.62,
  prs: 0.68,
  boost: 0.72,
  spotlight: 0.64,
  copilotOpen: 0.18,
  copilot: 0.78,
  copilotSurfaces: 0.58,
  copilotModels: 0.68,
  copilotRhythm: 0.82,
  'credits-0': 0.54,
  'credits-1': 0.68,
  archetype: 0.88,
  outro: 1,
}

const smoothstep = (x: number): number => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}

export function sceneIntensities(scenes: readonly SceneSpan[]): number[] {
  const n = scenes.length
  return scenes.map((scene, i) => {
    // The AI-only cut introduces Copilot on its second track, not at the end of the full drive.
    if (scene.id === 'copilot' && scenes[0]?.id === 'copilotOpen') return 0.46
    const known = SCENE_INTENSITY[scene.id]
    if (known !== undefined) return known
    return 0.2 + 0.78 * smoothstep(n <= 1 ? 1 : i / (n - 1))
  })
}

/** How long (seconds) intensity eases from the previous scene's level into the next one. */
export const INTENSITY_RAMP = 0.5

/**
 * Intensity at time `t`. Within a scene it drifts slightly upward (sense of motion) and eases in from the previous
 * scene over `ramp` seconds so layer changes feel like builds, not switches.
 */
export function intensityAt(
  scenes: readonly SceneSpan[],
  levels: readonly number[],
  t: number,
  ramp = INTENSITY_RAMP,
): number {
  if (scenes.length === 0) return 0.5
  let idx = scenes.findIndex((s) => t >= s.start && t < s.end)
  if (idx < 0) idx = t < (scenes[0] as SceneSpan).start ? 0 : scenes.length - 1
  const scene = scenes[idx] as SceneSpan
  const level = levels[idx] as number
  const length = Math.max(0.001, scene.end - scene.start)
  const progress = Math.min(1, Math.max(0, (t - scene.start) / length))
  const drifted = Math.min(1, level + 0.06 * progress)
  if (idx === 0) return drifted
  const since = t - scene.start
  if (since >= ramp) return drifted
  const prevLevel = levels[idx - 1] as number
  return prevLevel + (drifted - prevLevel) * smoothstep(since / ramp)
}

export function sceneAt(scenes: readonly SceneSpan[], t: number): SceneSpan | null {
  return scenes.find((s) => t >= s.start && t < s.end) ?? null
}
