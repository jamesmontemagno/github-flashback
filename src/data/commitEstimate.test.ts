import { describe, expect, it } from 'vitest'
import { hasFastEstimate, projectDistinct, SearchLedger, secondsLeft } from './commitEstimate.ts'
import type { Counted } from './types.ts'

describe('projectDistinct', () => {
  it('is exact once every range has been read', () => {
    expect(projectDistinct([{ total: 300, retrieved: 300, distinct: 210 }, { total: 40, retrieved: 40, distinct: 40 }])).toBe(250)
  })

  it('projects each range at its own rate of distinct matches', () => {
    // 100 of 400 read at 50% distinct, and 100 of 100 read at 100%: 50 + 150 + 100.
    expect(projectDistinct([{ total: 400, retrieved: 100, distinct: 50 }, { total: 100, retrieved: 100, distinct: 100 }])).toBe(300)
  })

  it('falls back to the overall rate for a range nothing was read from', () => {
    expect(projectDistinct([{ total: 200, retrieved: 200, distinct: 100 }, { total: 100, retrieved: 0, distinct: 0 }])).toBe(150)
  })

  it('never drops below what was found or rises above the raw matches', () => {
    expect(projectDistinct([{ total: 100, retrieved: 100, distinct: 100 }])).toBe(100)
    expect(projectDistinct([{ total: 10, retrieved: 0, distinct: 0 }])).toBe(10)
    expect(projectDistinct([])).toBe(0)
  })
})

describe('SearchLedger and secondsLeft', () => {
  it('has no plan until the profile commit search reports', () => {
    const ledger = new SearchLedger()
    expect(ledger.pagesLeft()).toBeNull()
    ledger.set('copilot', 4)
    expect(ledger.pagesLeft()).toBeNull()
    ledger.set('commits', 30)
    expect(ledger.pagesLeft()).toBe(34)
    ledger.set('commits', -2)
    expect(ledger.pagesLeft()).toBe(4)
  })

  it('counts requested pages as unread, apart from the ones still to request', () => {
    const ledger = new SearchLedger()
    ledger.set('commits', 6, 2)
    ledger.set('copilot', 3, 1)
    expect(ledger.pagesLeft()).toBe(12)
    expect(ledger.unrequested()).toBe(9)
  })

  it('counts queued and planned searches at the smoothed pace, rounding up', () => {
    expect(secondsLeft({ pending: 3, cycleMs: 8100 }, 10)).toBe(106)
    expect(secondsLeft({ pending: 0, cycleMs: 4100 }, 0)).toBe(0)
  })
})

describe('hasFastEstimate', () => {
  const exact: Counted = { total: 5, ok: true, incomplete: false }
  const estimate = (by: 'fast' | 'skip'): Counted => ({ total: 5, ok: true, incomplete: true, estimate: { matches: 9, checked: 6, distinct: 4, by } })
  const data = (commits: Counted, coAuthoredCommits: Counted) => ({ counts: { commits }, copilot: { coAuthoredCommits } }) as Parameters<typeof hasFastEstimate>[0]

  it('flags Fast estimates on either count and ignores skipped or exact ones', () => {
    expect(hasFastEstimate(data(estimate('fast'), exact))).toBe(true)
    expect(hasFastEstimate(data(exact, estimate('fast')))).toBe(true)
    expect(hasFastEstimate(data(estimate('skip'), estimate('skip')))).toBe(false)
    expect(hasFastEstimate(data(exact, exact))).toBe(false)
  })
})
