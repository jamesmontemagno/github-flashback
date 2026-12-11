/** Allow time to scan separate values as well as read the words around them. */
export function readingTime(text: readonly string[]): number {
  const fields = text.filter((value) => value.trim().length > 0)
  const words = fields.reduce((total, value) => total + (value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0), 0)
  return Math.max(1.5, words / 3 + fields.length * 0.2 - 1)
}

/** Preserve existing minimums and keep the reading hold clear of the outgoing tape scrub. */
export function readableDuration(minimum: number, revealEnd: number, text: readonly string[]): number {
  return Math.max(minimum, revealEnd + readingTime(text) + 0.25)
}
