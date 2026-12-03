/** Counts rapid repeat clicks inside a sliding window (7 taps in ~6 s by default). */

export const SECRET_CLICKS = 7
export const SECRET_CLICK_WINDOW_MS = 6000

export interface ClickCounter {
  /** Registers one click; true when it completes the run (the counter then starts over). */
  hit(): boolean
  reset(): void
}

export interface ClickCounterOptions {
  count?: number
  windowMs?: number
  now?: () => number
}

export function createClickCounter(options: ClickCounterOptions = {}): ClickCounter {
  const count = options.count ?? SECRET_CLICKS
  const windowMs = options.windowMs ?? SECRET_CLICK_WINDOW_MS
  const now = options.now ?? Date.now
  let stamps: number[] = []

  return {
    hit() {
      const at = now()
      stamps = stamps.filter((stamp) => at - stamp <= windowMs)
      stamps.push(at)
      if (stamps.length >= count) {
        stamps = []
        return true
      }
      return false
    },
    reset() {
      stamps = []
    },
  }
}
