import { describe, expect, it } from 'vitest'
import { computeBoost, computeBoostNotes, hasBoostData } from './boost.ts'

describe('hasBoostData', () => {
  it('is false for no run, an empty run, and a lone "premium unavailable"', () => {
    expect(hasBoostData(null)).toBe(false)
    expect(hasBoostData(undefined)).toBe(false)
    expect(hasBoostData({})).toBe(false)
    expect(hasBoostData({ copilotPremium: null })).toBe(false)
    expect(hasBoostData({ calendarDays: [] })).toBe(false)
    expect(hasBoostData({ exactCounts: {} })).toBe(false)
    expect(hasBoostData({ privateContributions: Number.NaN })).toBe(false)
  })

  it('is true as soon as any Boost figure is present, including a real zero', () => {
    expect(hasBoostData({ privateContributions: 0 })).toBe(true)
    expect(hasBoostData({ linesAdded: 10 })).toBe(true)
    expect(hasBoostData({ reviewOutcomes: { approved: 0, changesRequested: 0, commented: 0 } })).toBe(true)
    expect(hasBoostData({ copilotPremium: { totalRequests: 1, byModel: [{ model: 'm', requests: 1 }] } })).toBe(true)
    expect(hasBoostData({ exactCounts: { commits: 0 } })).toBe(true)
    expect(hasBoostData({ calendarDays: [{ date: '2025-01-01', count: 0, level: 0 }] })).toBe(true)
  })
})

describe('computeBoost', () => {
  it('is null without data and copies only the fields that exist', () => {
    expect(computeBoost(null)).toBeNull()
    expect(computeBoost({ copilotPremium: null })).toBeNull()
    expect(computeBoost({ exactCounts: { commits: 5 } })).toEqual({})
    expect(computeBoost({ privateContributions: 0, linesAdded: 3, reactionsReceived: 2 })).toEqual({
      privateContributions: 0,
      linesAdded: 3,
      reactionsReceived: 2,
    })
  })

  it('returns copies, not references into the raw data', () => {
    const raw = {
      reviewOutcomes: { approved: 1, changesRequested: 2, commented: 3 },
      discussions: { started: 4, answered: 5 },
      biggestPr: { title: 'T', repo: 'a/b', url: 'https://example.test', additions: 1, deletions: 2, changedFiles: 3 },
    }
    const out = computeBoost(raw)
    expect(out).toEqual(raw)
    expect(out?.reviewOutcomes).not.toBe(raw.reviewOutcomes)
    expect(out?.biggestPr).not.toBe(raw.biggestPr)
  })

  it('scrubs the title, repo, and link of a biggest PR in a private repository', () => {
    const out = computeBoost({
      biggestPr: { title: 'Secret roadmap', repo: 'acme/secret', url: 'https://github.com/acme/secret/pull/1', additions: 10, deletions: 2, changedFiles: 3, isPrivate: true },
    })
    expect(out?.biggestPr).toEqual({ title: 'A pull request in a private repository', repo: '', url: '', additions: 10, deletions: 2, changedFiles: 3, isPrivate: true })
    expect(JSON.stringify(out)).not.toMatch(/Secret|acme/)
  })

  const mixed = {
    privateContributions: 22,
    restrictedContributions: 15,
    linesAdded: 100,
    biggestPr: { title: 'Secret roadmap', repo: 'acme/secret', url: 'https://github.com/acme/secret/pull/1', additions: 10, deletions: 2, changedFiles: 3, isPrivate: true },
  }

  it('keeps the private figures when private contributions are on', () => {
    const out = computeBoost({ ...mixed, includesPrivate: true })
    expect(out?.privateContributions).toBe(22)
    expect(out?.restrictedContributions).toBe(15)
    expect(out?.biggestPr?.isPrivate).toBe(true)
    expect(out?.includesPrivate).toBe(true)
  })

  it('drops the private figures and any private biggest PR when private contributions are off', () => {
    const out = computeBoost({ ...mixed, includesPrivate: false })
    expect(out).not.toHaveProperty('privateContributions')
    expect(out).not.toHaveProperty('restrictedContributions')
    expect(out).not.toHaveProperty('biggestPr')
    expect(out?.linesAdded).toBe(100)
    expect(out?.includesPrivate).toBe(false)
    expect(JSON.stringify(out)).not.toMatch(/Secret|acme/)
  })
})

describe('computeBoostNotes', () => {
  it('has nothing to say without data or coverage gaps', () => {
    expect(computeBoostNotes(null)).toEqual([])
    expect(computeBoostNotes({ linesAdded: 1 })).toEqual([])
    expect(computeBoostNotes({ partial: { pullRequests: { of: 1, total: 2 } } })).toEqual([])
  })

  it('states a known shortfall as lower bounds, with thousands separators', () => {
    expect(computeBoostNotes({ linesAdded: 1, partial: { pullRequests: { of: 300, total: 1480 } } })).toEqual([
      'Boost read 300 of 1,480 pull requests (so lines changed and the biggest PR), so those figures are lower bounds.',
    ])
  })

  it('states an unknown extent as possibly incomplete and keeps a stable order', () => {
    const notes = computeBoostNotes({
      reactionsReceived: 3,
      partial: { reactionsReceived: { of: 9, total: 9 }, privateContributions: { of: 5, total: 8 } },
    })
    expect(notes).toEqual([
      'Boost read 5 of 8 private contributions, so those figures are lower bounds.',
      "Boost's reactions received may be incomplete: GitHub capped or hid some of them, so those figures are lower bounds.",
    ])
  })
})
