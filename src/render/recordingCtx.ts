/** Test helper: a 2D context that records every call and property write, with deterministic text metrics. */
import type { Ctx2D } from './types.ts'

export interface RecordedText {
  text: string
  x: number
  y: number
  size: number
}

export interface Recording {
  ctx: Ctx2D
  /** Every method call and property write, in order, as comparable strings. */
  log: string[]
  texts: RecordedText[]
  /** Every colour string handed to fillStyle or a gradient stop (strokes are text outlines and are not tracked). */
  colors: string[]
  /** Every globalAlpha write. */
  alphas: number[]
}

const fmt = (v: unknown): string => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : typeof v === 'string' ? v : typeof v)

export function recordingCtx(canvas = { width: 1000, height: 1000 }): Recording {
  const log: string[] = []
  const texts: RecordedText[] = []
  const colors: string[] = []
  const alphas: number[] = []
  const state: Record<string, unknown> = { font: '10px sans-serif', textAlign: 'left', globalAlpha: 1, canvas }
  const sizeOf = (): number => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 10)
  const gradient = { addColorStop: (_o: number, c: string) => void (colors.push(c), log.push(`stop ${c}`)) }
  const methods: Record<string, (...a: unknown[]) => unknown> = {
    measureText: (t) => ({ width: [...String(t)].length * sizeOf() * 0.56 }),
    fillText: (t, x, y) => void texts.push({ text: String(t), x: x as number, y: y as number, size: sizeOf() }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  }
  const ctx = new Proxy(state, {
    get: (target, prop: string) => {
      if (prop in methods) {
        return (...args: unknown[]) => {
          log.push(`${prop}(${args.map(fmt).join(',')})`)
          return methods[prop]!(...args)
        }
      }
      if (prop in target) return target[prop]
      return (...args: unknown[]) => void log.push(`${prop}(${args.map(fmt).join(',')})`)
    },
    set: (target, prop: string, value) => {
      target[prop] = value
      log.push(`${prop}=${fmt(value)}`)
      if (prop === 'fillStyle' && typeof value === 'string') colors.push(value)
      if (prop === 'globalAlpha' && typeof value === 'number') alphas.push(value)
      return true
    },
  }) as unknown as Ctx2D
  return { ctx, log, texts, colors, alphas }
}

/** The alpha channel of every `rgba(...)` colour in the list (hex and named colours count as opaque and are skipped). */
export function rgbaAlphas(colors: readonly string[]): number[] {
  const out: number[] = []
  for (const c of colors) {
    const m = /rgba\(([^)]+)\)/.exec(c)
    if (m) out.push(Number(m[1]!.split(',').pop()))
  }
  return out
}
