/** Pure helpers for the Copilot chapter's pearl orb canvas. */

export const MAX_DPR = 2

/** Sphere radius as a share of the canvas size; the halo reaches 2x the radius, so it always fits. */
const RADIUS_SHARE = 0.22

/** The frame that is painted when motion is reduced. */
export const STATIC_ORB_TIME = 2.4

export function clampDpr(dpr: number | undefined): number {
  if (typeof dpr !== 'number' || !Number.isFinite(dpr) || dpr < 1) return 1
  return Math.min(dpr, MAX_DPR)
}

export interface OrbGeometry {
  /** Backing-store size (square) in device pixels. */
  pixels: number
  /** Orb centre, in device pixels. */
  center: number
  /** Sphere radius, in device pixels. */
  radius: number
}

export function orbGeometry(cssSize: number, dpr: number | undefined): OrbGeometry {
  const pixels = Math.max(1, Math.round(Math.max(0, cssSize) * clampDpr(dpr)))
  return { pixels, center: pixels / 2, radius: pixels * RADIUS_SHARE }
}

export interface OrbFrame {
  t: number
  glow: number
  /** Multiplier for the sphere radius; a slow breath. */
  breath: number
}

/** The zero state gets a calmer orb: slower drift, softer glow, barely any breathing. */
export function orbFrame(elapsedSeconds: number, calm: boolean): OrbFrame {
  const seconds = Math.max(0, elapsedSeconds)
  if (calm) return { t: seconds * 0.55, glow: 0.55, breath: 1 + 0.008 * Math.sin(seconds * 0.7) }
  return { t: seconds, glow: 1, breath: 1 + 0.018 * Math.sin(seconds * 0.9) }
}
