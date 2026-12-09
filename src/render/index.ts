/**
 * GitHub Unwrapped render core: one deterministic Canvas 2D toolkit used by the image cards AND the video frames.
 *
 * Conventions (every primitive):
 *   drawX(env, ...geometry, opts?)   env = { ctx, theme } (a `RenderEnv` works)
 *   - logical px, origin top-left; scale design values with `makeLayout(size).u`
 *   - pure: animation comes only from explicit `progress` (0..1) / `t` (seconds) / `seed`
 *   - each primitive saves/restores ctx state; call order does not matter
 * Call `await loadFonts()` (and `loadLogo`/`loadAvatar`/`loadMascot` as needed) BEFORE the first frame.
 */
export * from './types.ts'
export * from './themes.ts'
export * from './env.ts'
export * from './color.ts'
export * from './motion.ts'
export * from './layout.ts'
export * from './surface.ts'
export * from './fonts.ts'
export * from './assets.ts'
export * from './text-layout.ts'
export * from './text.ts'
export * from './shapes.ts'
export * from './background.ts'
export * from './number.ts'
export * from './heatmap.ts'
export * from './bars.ts'
export * from './rings.ts'
export * from './lines.ts'
export * from './particles.ts'
export * from './motifs.ts'
export * from './chrome.ts'
