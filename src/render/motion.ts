/**
 * Pure animation maths. Every function is a deterministic function of its inputs so a frame at time `t`
 * always renders identically (preview, export, tests). Times are in seconds unless stated otherwise.
 */

/** Clamps `v` into [min, max] (default 0..1). */
export function clamp(v: number, min = 0, max = 1): number {
  return v < min ? min : v > max ? max : v
}

/** Linear interpolation, unclamped. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Inverse of `lerp`: where `v` sits between a and b (unclamped). Returns 0 when a === b. */
export function invLerp(a: number, b: number, v: number): number {
  return a === b ? 0 : (v - a) / (b - a)
}

/** Remaps `v` from [inMin, inMax] to [outMin, outMax], clamped to the output range. */
export function remap(v: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  return lerp(outMin, outMax, clamp(invLerp(inMin, inMax, v)))
}

/** 0..1 progress of time `t` through the window [start, end]. Degenerate windows act as a step at `end`. */
export function progress(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0
  return clamp((t - start) / (end - start))
}

/** Fractional part, always in [0, 1) (also for negatives). Handy for looping phases. */
export function fract(v: number): number {
  return v - Math.floor(v)
}

export type Easing = (t: number) => number

export const easeLinear: Easing = (t) => clamp(t)
export const easeInCubic: Easing = (t) => clamp(t) ** 3
export const easeOutCubic: Easing = (t) => 1 - (1 - clamp(t)) ** 3
export const easeOutQuart: Easing = (t) => 1 - (1 - clamp(t)) ** 4
export const easeInOutCubic: Easing = (t) => {
  const x = clamp(t)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}
export const easeInOutQuart: Easing = (t) => {
  const x = clamp(t)
  return x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2
}
export const easeOutExpo: Easing = (t) => {
  const x = clamp(t)
  return x >= 1 ? 1 : 1 - 2 ** (-10 * x)
}
/** Overshoots past 1 then settles; `overshoot` 1.70158 is the classic ~10% bounce. Exactly 0 at 0 and 1 at 1. */
export const easeOutBack = (t: number, overshoot = 1.70158): number => {
  const x = clamp(t)
  if (x === 0 || x === 1) return x
  const c3 = overshoot + 1
  return 1 + c3 * (x - 1) ** 3 + overshoot * (x - 1) ** 2
}
/** Springy overshoot with decaying wobble. Exactly 0 at 0 and 1 at 1. */
export const easeOutElastic: Easing = (t) => {
  const x = clamp(t)
  if (x === 0 || x === 1) return x
  return 2 ** (-10 * x) * Math.sin(((x * 10 - 0.75) * (2 * Math.PI)) / 3) + 1
}

export interface SpringOptions {
  /** Spring constant k (default 170). Higher = snappier. */
  stiffness?: number
  /** Damping coefficient c (default 15, underdamped = a little overshoot). */
  damping?: number
  /** Mass (default 1). */
  mass?: number
}

/**
 * Closed-form damped spring step response: 0 at t<=0, settling to 1. Underdamped springs overshoot >1.
 * `t` in seconds. No integration, so it is safe to sample at any time in any order.
 */
export function spring(t: number, { stiffness = 170, damping = 15, mass = 1 }: SpringOptions = {}): number {
  if (t <= 0) return 0
  const w0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))
  if (Math.abs(zeta - 1) < 1e-4) return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta)
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
  }
  const wd = w0 * Math.sqrt(zeta * zeta - 1)
  return 1 - Math.exp(-zeta * w0 * t) * (Math.cosh(wd * t) + ((zeta * w0) / wd) * Math.sinh(wd * t))
}

/** Progress (0..1) of item `i` in a staggered list: starts at `i * delay`, lasts `dur` (same time units as `t`). */
export function stagger(i: number, t: number, delay: number, dur: number): number {
  return progress(t, i * delay, i * delay + dur)
}

/**
 * Staggered progress driven by one master progress `p` (0..1): item `i` of `n` starts at `spread * i/(n-1)` and
 * runs for `1 - spread`. With spread 0 everything animates together; with spread 0.6 it is a clear wave.
 */
export function spreadProgress(i: number, n: number, p: number, spread = 0.5): number {
  const s = clamp(spread, 0, 0.95)
  const start = n <= 1 ? 0 : (i / (n - 1)) * s
  return progress(p, start, start + (1 - s))
}

/**
 * Count-up value for a number reveal. `p` is master progress 0..1 (eased with `ease`, default easeOutCubic).
 * Integer targets stay integers (p=1 returns `target` exactly); fractional targets are interpolated unrounded.
 */
export function countUp(target: number, p: number, ease: Easing = easeOutCubic): number {
  const v = target * ease(clamp(p))
  return Number.isInteger(target) ? Math.round(v) : v
}

/** True when the user asked the OS/browser to reduce motion. Safe in workers/SSR/tests (returns false). */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
