/**
 * After a deploy, a tab (or a cached index.html) still points at the previous build's chunk names, which no longer
 * exist on GitHub Pages. Loading a lazy page then fails. Reloading picks up the new build; the guard stops a reload
 * loop when the failure is a genuine network problem rather than a stale build.
 */
const RELOAD_KEY = 'github-wrapped.stale-build-reload'
const RELOAD_WINDOW_MS = 30_000

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|is not a valid JavaScript MIME type|Unable to preload CSS|Loading (CSS )?chunk .* failed/i

export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR.test(error.message)
}

/** Reloads the page unless it already reloaded for this reason moments ago. Returns whether it reloaded. */
export function reloadForStaleBuild(now = Date.now(), reload = () => window.location.reload()): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY))
    if (last && now - last < RELOAD_WINDOW_MS) return false
    window.sessionStorage.setItem(RELOAD_KEY, String(now))
  } catch {
    // Without storage there is no loop guard, so leave it to the crash screen's Reload button.
    return false
  }
  reload()
  return true
}

export function installStaleBuildRecovery(): void {
  window.addEventListener('vite:preloadError', () => {
    reloadForStaleBuild()
  })
}
