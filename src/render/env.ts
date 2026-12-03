/**
 * Convention used by EVERY draw primitive in src/render:
 *
 *   drawX(env, ...positional geometry, opts?)
 *
 * - `env` is a `RenderEnv` (or anything with `{ ctx, theme }`; `drawBackground` additionally needs `size`).
 * - Units are canvas (logical) px, origin top-left. Multiply design values by `layout.u` for resolution independence.
 * - Primitives are PURE functions of their arguments: time/animation arrives as explicit `progress` (0..1) / `t`
 *   (seconds) / `seed` parameters. No Date.now, no Math.random.
 * - Each primitive saves/restores ctx state, so it is safe to call in any order.
 */
import type { Ctx2D, RenderEnv } from './types.ts'

export type DrawEnv = Pick<RenderEnv, 'ctx' | 'theme'>

/** Runs `fn` between `ctx.save()` and `ctx.restore()` (restored even if `fn` throws). */
export function withState<T>(ctx: Ctx2D, fn: () => T): T {
  ctx.save()
  try {
    return fn()
  } finally {
    ctx.restore()
  }
}
