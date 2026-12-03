/** Tiny narrowing helpers for untyped GitHub JSON. Parsers throw TypeError on a wrong shape. */

export type JsonRecord = Record<string, unknown>

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function expectRecord(value: unknown, what: string): JsonRecord {
  if (!isRecord(value)) throw new TypeError(`Expected ${what} to be an object`)
  return value
}

export function expectArray(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`Expected ${what} to be an array`)
  return value
}

export function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

export function strOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function bool(value: unknown): boolean {
  return value === true
}

/** `obj.a.b` access that tolerates missing/non-object intermediates. */
export function dig(value: unknown, ...keys: string[]): unknown {
  let current: unknown = value
  for (const key of keys) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return current
}
