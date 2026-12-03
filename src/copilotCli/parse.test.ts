import { describe, expect, it } from 'vitest'
import { buildExampleExport } from './fixture.ts'
import { isCalendarDate, longestStreakOf, parseCopilotCliUsage, validateCopilotCliUsage } from './parse.ts'
import type { ParseResult } from './parse.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'

const TODAY = new Date('2026-12-31T12:00:00Z')

type Mutable = Record<string, any>

function base(): Mutable {
  return JSON.parse(JSON.stringify(buildExampleExport(2025, TODAY)))
}

function parse(raw: unknown): ParseResult {
  return parseCopilotCliUsage(typeof raw === 'string' ? raw : JSON.stringify(raw))
}

function errorsOf(result: ParseResult): string[] {
  if (result.ok) throw new Error('expected the file to be rejected')
  return result.errors
}

describe('parseCopilotCliUsage: valid files', () => {
  it('accepts the synthetic example and derives the streak, busiest day and active days', () => {
    const raw = base()
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const { usage } = result
    expect(usage.year).toBe(2025)
    expect(usage.days).toHaveLength(Object.keys(raw.days).length)
    expect(usage.totals.activeDays).toBe(usage.days.length)
    expect(usage.hours).toHaveLength(7)
    expect(usage.hours.every((row) => row.length === 24)).toBe(true)
    expect(usage.longestStreak?.days).toBeGreaterThan(0)
    const mostTurns = Math.max(...usage.days.map((d) => d.turns))
    expect(usage.days.find((d) => d.date === usage.busiestDay?.date)?.turns).toBe(mostTurns)
    expect(usage.repos).toBeNull()
  })

  it('tolerates a byte-order mark and surrounding whitespace', () => {
    expect(parse(`\uFEFF  \n${JSON.stringify(base())}\n `).ok).toBe(true)
  })

  it('accepts a minimal file and fills optional parts with zeros', () => {
    const result = parse({
      schema: 'github-wrapped.copilot-cli/1',
      year: 2025,
      totals: { sessions: 1, turns: 2 },
      days: { '2025-03-04': { turns: 2 } },
      hours: Array.from({ length: 7 }, () => new Array(24).fill(0)),
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.usage.models).toEqual([])
    expect(result.usage.longestSession).toBeNull()
    expect(result.usage.totals.premiumRequests).toBe(0)
  })

  it('allows fractional premium requests but nothing else fractional', () => {
    const raw = base()
    raw.totals.premiumRequests = 12.5
    expect(parse(raw).ok).toBe(true)
    raw.totals.turns = 1.5
    expect(errorsOf(parse(raw)).join(' ')).toMatch(/totals\.turns/)
  })

  it('accepts well-formed repository names only when present, and drops odd ones', () => {
    const raw = base()
    raw.repos = { 'octo/hello-world': 4, 'C:/Users/someone/secret': 9, 'no-slash': 1 }
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.usage.repos).toEqual([{ name: 'octo/hello-world', count: 4 }])
    expect(result.notes.join(' ')).toMatch(/Left out 2 items/)
  })

  it('recomputes derived values instead of trusting the file', () => {
    const raw = base()
    raw.totals.activeDays = 9999
    raw.busiestDay = { date: '2025-01-01', turns: 1_000_000, sessions: 1 }
    raw.longestStreak = { days: 400, start: '2025-01-01', end: '2026-02-05' }
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.usage.totals.activeDays).toBe(result.usage.days.length)
    expect(result.usage.busiestDay?.turns).toBeLessThan(1_000_000)
    expect(result.usage.longestStreak?.days).toBeLessThan(400)
  })
})

describe('parseCopilotCliUsage: rejected files', () => {
  it('explains empty and non-JSON input', () => {
    expect(errorsOf(parse('   '))[0]).toMatch(/empty/)
    expect(errorsOf(parse('{not json'))[0]).toMatch(/not valid JSON/)
    expect(errorsOf(parseCopilotCliUsage(undefined))[0]).toMatch(/text/)
    expect(errorsOf(parse('[1,2,3]'))[0]).toMatch(/one JSON object/)
    expect(errorsOf(parse('"hello"'))[0]).toMatch(/one JSON object/)
  })

  it('rejects other JSON and newer schema versions with different advice', () => {
    expect(errorsOf(parse({ hello: 'world' }))[0]).toMatch(/no "schema"/)
    expect(errorsOf(parse({ schema: 'something-else/1' }))[0]).toMatch(/unknown "schema"/)
    expect(errorsOf(parse({ schema: 'github-wrapped.copilot-cli/2' }))[0]).toMatch(/newer version/)
  })

  it('rejects bad years', () => {
    for (const year of [1999, 2101, 2025.5, '2025', null]) {
      const raw = base()
      raw.year = year
      expect(errorsOf(parse(raw))[0]).toMatch(/"year"/)
    }
  })

  it('rejects impossible, malformed and out-of-year dates', () => {
    const cases: Array<[string, RegExp]> = [
      ['2025-02-30', /not a valid date/],
      ['2025-13-01', /not a valid date/],
      ['25-01-01', /not a valid date/],
      ['2025-1-1', /not a valid date/],
      ['<img src=x onerror=alert(1)>', /not a valid date/],
      ['2024-12-31', /outside 2025/],
    ]
    for (const [date, message] of cases) {
      const raw = base()
      raw.days[date] = { sessions: 1, turns: 1, tokens: 1 }
      expect(errorsOf(parse(raw)).join(' ')).toMatch(message)
    }
  })

  it('rejects negative, fractional, non-numeric and absurd counts', () => {
    const date = '2025-06-01'
    for (const turns of [-1, 0.5, '12', null, Number.MAX_SAFE_INTEGER, true, [1]]) {
      const raw = base()
      raw.days[date] = { sessions: 1, turns, tokens: 1 }
      expect(errorsOf(parse(raw)).join(' ')).toContain(`days.${date}.turns`)
    }
  })

  it('requires days, hours and the headline totals', () => {
    for (const key of ['days', 'hours', 'totals']) {
      const raw = base()
      delete raw[key]
      expect(parse(raw).ok).toBe(false)
    }
    const raw = base()
    raw.days = {}
    expect(errorsOf(parse(raw))[0]).toMatch(/no active days/)
  })

  it('rejects a malformed hour grid', () => {
    const raw = base()
    raw.hours = raw.hours.slice(0, 6)
    expect(errorsOf(parse(raw))[0]).toMatch(/7 rows/)
    const negative = base()
    negative.hours[2][5] = -3
    expect(errorsOf(parse(negative))[0]).toMatch(/whole numbers/)
    const wide = base()
    wide.hours[0] = wide.hours[0].slice(1)
    expect(errorsOf(parse(wide))[0]).toMatch(/7 rows/)
  })

  it('rejects more than a year of days', () => {
    const raw = base()
    raw.days = {}
    for (let i = 0; i < COPILOT_CLI_LIMITS.maxDays + 1; i++) {
      raw.days[`2025-01-${String(i)}`] = { turns: 1 }
    }
    expect(errorsOf(parse(raw))[0]).toMatch(/at most 366/)
  })

  it('rejects oversize input before parsing it', () => {
    const huge = ' '.repeat(COPILOT_CLI_LIMITS.maxBytes + 1)
    expect(errorsOf(parse(huge))[0]).toMatch(/larger than 2 MB/)
    // Multi-byte characters count by bytes, not characters.
    const wide = `{"x":"${'€'.repeat(Math.ceil(COPILOT_CLI_LIMITS.maxBytes / 3) + 1)}"}`
    expect(errorsOf(parse(wide))[0]).toMatch(/larger than 2 MB/)
  })

  it('caps how many problems it reports', () => {
    const raw = base()
    for (let i = 1; i <= 20; i++) raw.days[`2025-02-${String(i).padStart(2, '0')}`] = { turns: -1 }
    const errors = errorsOf(parse(raw))
    expect(errors.length).toBeLessThanOrEqual(7)
    expect(errors[errors.length - 1]).toMatch(/more problems?/)
  })
})

describe('parseCopilotCliUsage: hostile input', () => {
  it('drops __proto__, constructor and prototype keys everywhere and never pollutes Object.prototype', () => {
    const text = JSON.stringify(base())
      .replace('"models":{', '"models":{"__proto__":{"requests":1},"constructor":{"requests":2},"prototype":{"requests":3},')
      .replace('"tools":{', '"tools":{"__proto__":4,"constructor":5,')
      .replace('"days":{', '"days":{"__proto__":{"turns":1},')
      .replace('"totals":{', '"__proto__":{"polluted":"yes"},"totals":{')
    expect(text).toContain('"__proto__":{"polluted"')
    const result = parse(text)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(({} as Mutable).polluted).toBeUndefined()
    expect(Object.getPrototypeOf(result.usage)).toBe(Object.prototype)
    const names = [...result.usage.models.map((m) => m.name), ...result.usage.tools.map((t) => t.name)]
    expect(names.some((n) => ['__proto__', 'constructor', 'prototype'].includes(n))).toBe(false)
    expect(result.usage.days.every((d) => /^2025-\d\d-\d\d$/.test(d.date))).toBe(true)
    expect(result.notes.join(' ')).toMatch(/Left out/)
  })

  it('does not read inherited properties', () => {
    const raw = Object.create({ schema: 'github-wrapped.copilot-cli/1', year: 2025 }) as unknown
    expect(validateCopilotCliUsage(raw).ok).toBe(false)
  })

  it('strips control characters, collapses whitespace and clamps long names', () => {
    const raw = base()
    raw.models = {
      'gpt\u0000-5\u202e   x': { requests: 3, tokens: 10 },
      ['m'.repeat(500)]: { requests: 1, tokens: 1 },
    }
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const names = result.usage.models.map((m) => m.name)
    expect(names).toContain('gpt-5 x')
    expect(Math.max(...names.map((n) => n.length))).toBeLessThanOrEqual(COPILOT_CLI_LIMITS.maxNameLength)
  })

  it('merges names that collide after cleaning rather than overwriting them', () => {
    const raw = base()
    raw.models = { 'gpt-5': { requests: 2, tokens: 5 }, 'gpt-5\u200b': { requests: 3, tokens: 7 } }
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.usage.models).toEqual([{ name: 'gpt-5', requests: 5, tokens: 12, premiumRequests: 0 }])
  })

  it('keeps markup as inert text and counts unknown keys instead of keeping them', () => {
    const raw = base()
    raw.models = { '<script>alert(1)</script>': { requests: 1, tokens: 1, secret: 'x' } }
    raw.sneaky = { prompt: 'SECRET_PROMPT_TEXT' }
    const result = parse(raw)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(JSON.stringify(result.usage)).not.toContain('SECRET_PROMPT_TEXT')
    expect(JSON.stringify(result.usage)).not.toContain('secret')
    expect(result.notes.join(' ')).toMatch(/Left out 2 items/)
  })

  it('never throws, whatever it is given', () => {
    const inputs: unknown[] = [null, undefined, 0, NaN, {}, [], '{}', '[]', 'null', '{"schema":{"toString":1}}', new Uint8Array(4)]
    for (const input of inputs) expect(() => parseCopilotCliUsage(input)).not.toThrow()
  })
})

describe('helpers', () => {
  it('validates real calendar dates', () => {
    expect(isCalendarDate('2024-02-29')).toBe(true)
    expect(isCalendarDate('2025-02-29')).toBe(false)
    expect(isCalendarDate('2025-04-31')).toBe(false)
    expect(isCalendarDate(20250101)).toBe(false)
  })

  it('finds the longest streak, across month ends', () => {
    expect(longestStreakOf([])).toBeNull()
    expect(longestStreakOf(['2025-01-30', '2025-01-31', '2025-02-01', '2025-02-05', '2025-02-06'])).toEqual({
      days: 3,
      start: '2025-01-30',
      end: '2025-02-01',
    })
  })
})
