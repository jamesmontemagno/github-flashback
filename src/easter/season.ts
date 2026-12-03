/** Seasonal surprise: a tiny new-year greeting, shown at most once per browser session. */

const SESSION_KEY = 'wrapped:easter:new-year'

/** Dec 31 or Jan 1 on the visitor's own calendar. */
export function isNewYearsWindow(date: Date = new Date()): boolean {
  const month = date.getMonth()
  const day = date.getDate()
  return (month === 11 && day === 31) || (month === 0 && day === 1)
}

export function newYearCopy(date: Date = new Date()): { text: string; emoji: string } {
  return date.getMonth() === 11
    ? { text: "Happy New Year's Eve! Ship it, then celebrate.", emoji: '🥳' }
    : { text: 'Happy New Year! A fresh contribution graph awaits.', emoji: '🎆' }
}

let shownThisPageLoad = false

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/**
 * True the first time it is called on a new-year day within a session, then false. `sessionStorage` only holds the
 * "already shown" flag; where it is unavailable the greeting falls back to once per page load.
 */
export function claimNewYearGreeting(date: Date = new Date(), storage: Storage | null = sessionStore()): boolean {
  if (!isNewYearsWindow(date) || shownThisPageLoad) return false
  try {
    if (storage?.getItem(SESSION_KEY)) return false
    storage?.setItem(SESSION_KEY, '1')
  } catch {
    // Storage can be blocked; the page-load flag below still keeps it to once.
  }
  shownThisPageLoad = true
  return true
}

/** Test hook: forgets the in-memory flag. */
export function resetNewYearGreeting(): void {
  shownThisPageLoad = false
}
