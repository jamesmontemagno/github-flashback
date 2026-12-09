import type { VideoAspectId } from '../render/types.ts'

export const theaterAspect = (): VideoAspectId => window.innerWidth >= window.innerHeight ? 'landscape' : 'vertical'

/** Opens the full-screen video whenever a Wrapped opens; skipped for reduced motion and automated browsers. */
export function shouldOpenTheater(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (window.localStorage.getItem('wrapped:theater') === 'off') return false
    if (window.localStorage.getItem('wrapped:theater') !== 'on') {
      if (navigator.webdriver) return false
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
    }
    return true
  } catch {
    return false
  }
}
