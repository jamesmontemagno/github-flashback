/**
 * Mona Sans loading + canvas font strings. Only Mona Sans / Mona Sans Mono, default width axis, default tracking.
 * Always `await loadFonts()` before the first text draw (canvas silently falls back otherwise).
 */
import { brandConfig } from '../brand/brand.config.ts'

const EMOJI_FALLBACK = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"'

/** Full CSS family stack for Mona Sans (with safe fallbacks + colour emoji). */
export const SANS = `"${brandConfig.fonts.sans.family}", ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, ${EMOJI_FALLBACK}`
/** Full CSS family stack for Mona Sans Mono. */
export const MONO = `"${brandConfig.fonts.mono.family}", ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace, ${EMOJI_FALLBACK}`

/**
 * Canvas font shorthand: `font(700, 48)` -> `700 48px "Mona Sans", ...`. `family` is a CSS stack (use `MONO` for mono).
 * Size is in canvas px; weight 200..900 (variable axis).
 */
export function font(weight: number, sizePx: number, family: string = SANS): string {
  const w = Math.min(900, Math.max(200, Math.round(weight)))
  const s = Math.max(1, Math.round(sizePx * 100) / 100)
  return `${w} ${s}px ${family}`
}

interface FontScope {
  fonts?: FontFaceSet
}

function fontSet(): FontFaceSet | null {
  const scope = (typeof document !== 'undefined' ? document : globalThis) as unknown as FontScope
  return scope.fonts ?? null
}

let loading: Promise<void> | null = null
let loaded = false

/** True once `loadFonts()` has resolved successfully. */
export function fontsLoaded(): boolean {
  return loaded
}

/**
 * Loads (once) both Mona Sans families with the FontFace API into `document.fonts` (or the worker's `self.fonts`).
 * Idempotent: concurrent/repeated calls share one promise; a failed load can be retried by calling again.
 */
export function loadFonts(): Promise<void> {
  if (loading) return loading
  const set = fontSet()
  if (!set || typeof FontFace === 'undefined') {
    loaded = true
    loading = Promise.resolve()
    return loading
  }
  const specs = [brandConfig.fonts.sans, brandConfig.fonts.mono]
  loading = Promise.all(
    specs.map(async (spec) => {
      const face = new FontFace(spec.family, `url(${spec.url}) format("woff2")`, {
        weight: '200 900',
        // The file also has a width axis; declared so the browser maps it correctly, but we only ever draw at 100%.
        stretch: '75% 125%',
        style: 'normal',
        display: 'block',
      })
      await face.load()
      set.add(face)
    }),
  ).then(
    () => {
      loaded = true
    },
    (err: unknown) => {
      loading = null
      throw err
    },
  )
  return loading
}
