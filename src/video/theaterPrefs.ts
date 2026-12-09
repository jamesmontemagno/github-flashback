/** Opens the full-screen video only when the viewer explicitly opted in. */
export function shouldOpenTheater(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem('wrapped:theater') === 'on'
      && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
