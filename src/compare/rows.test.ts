import { describe, expect, it } from 'vitest'
import { APPROX_TIE_TOLERANCE, buildRows, decideEdge, groupOrder, rowSummary, tally } from './rows.ts'
import type { CompareRow, RowId, RowSide } from './rows.ts'
import { person, stat } from './testing.ts'

const row = (rows: CompareRow[], id: RowId): CompareRow => {
  const found = rows.find((r) => r.id === id)
  if (!found) throw new Error(`missing row ${id}`)
  return found
}

const side = (value: number | null, extra: Partial<RowSide> = {}): RowSide => ({
  display: String(value),
  value,
  approx: false,
  detected: false,
  available: value !== null,
  share: 0,
  ...extra,
})

describe('decideEdge', () => {
  it('crowns the larger value and calls equal values a tie', () => {
    expect(decideEdge(side(10), side(4))).toBe('a')
    expect(decideEdge(side(4), side(10))).toBe('b')
    expect(decideEdge(side(7), side(7))).toBe('tie')
  })

  it('gives estimates a small tolerance but never exact counts', () => {
    expect(decideEdge(side(100, { approx: true }), side(101))).toBe('tie')
    expect(decideEdge(side(100), side(101))).toBe('b')
    const gap = 100 * (1 + APPROX_TIE_TOLERANCE * 3)
    expect(decideEdge(side(100, { approx: true }), side(gap))).toBe('b')
  })

  it('awards nothing when either side is unavailable', () => {
    expect(decideEdge(side(null), side(5))).toBe('none')
    expect(decideEdge(side(5), side(null))).toBe('none')
    expect(decideEdge(side(null), side(null))).toBe('none')
  })
})

describe('buildRows', () => {
  it('is a dead heat when two people match', () => {
    const rows = buildRows(person({ login: 'a' }), person({ login: 'b' }))
    const score = tally(rows)
    expect(score.a).toBe(0)
    expect(score.b).toBe(0)
    expect(score.tie).toBeGreaterThan(5)
    expect(score.total).toBe(score.tie)
  })

  it('awards the edge and bar shares to the larger side', () => {
    const rows = buildRows(person({ commits: stat(600) }), person({ commits: stat(450) }))
    const commits = row(rows, 'commits')
    expect(commits.edge).toBe('a')
    expect(commits.a.share).toBe(1)
    expect(commits.b.share).toBeCloseTo(0.75)
    expect(commits.a.display).toBe('600')
  })

  it('shows a lower bound without scoring incomplete commits against an exact count', () => {
    const rows = buildRows(person({ commits: { ...stat(1000, 'sampled'), atLeast: true } }), person({ commits: stat(1200) }))
    const commits = row(rows, 'commits')
    expect(commits.a.display).toBe('1,000+')
    expect(commits.footnote).toContain('at least')
    expect(commits.edge).toBe('none')
  })

  it('marks sampled values with ≈ and explains it in a footnote', () => {
    const rows = buildRows(person({ stars: stat(640, 'sampled') }), person({ stars: stat(300) }))
    const stars = row(rows, 'stars-given')
    expect(stars.a.display).toBe('≈640')
    expect(stars.a.approx).toBe(true)
    expect(stars.b.display).toBe('300')
    expect(stars.footnote).toContain('≈')
  })

  it('only names a projected leader when the gap is clear, and explains the estimate', () => {
    expect(decideEdge(side(1000, { approx: true, projected: true }), side(1250))).toBe('tie')
    expect(decideEdge(side(1000, { approx: true, projected: true }), side(1500))).toBe('b')
    expect(decideEdge(side(1000, { approx: true }), side(1250))).toBe('b')
    const rows = buildRows(person({ commits: stat(3100, 'estimated') }), person({ commits: stat(3300) }))
    const commits = row(rows, 'commits')
    expect(commits.a.display).toBe('≈3,100')
    expect(commits.edge).toBe('tie')
    expect(commits.footnote).toContain('quick estimate from the first pages')
    expect(commits.footnote).not.toContain('capped sample')
  })

  it('leaves out the Copilot co-authored row when either side is a quick collection', () => {
    const full = person()
    const quick = { ...person(), quick: true as const }
    expect(buildRows(full, full).some((r) => r.id === 'copilot-coauthored')).toBe(true)
    expect(buildRows(quick, full).some((r) => r.id === 'copilot-coauthored')).toBe(false)
    expect(buildRows(full, quick).some((r) => r.id === 'copilot-coauthored')).toBe(false)
  })

  it('flags detected counts and treats a within-tolerance estimate as a tie', () => {
    const rows = buildRows(person({ stars: stat(1000, 'sampled') }), person({ stars: stat(1010) }))
    expect(row(rows, 'stars-given').edge).toBe('tie')
    const detected = buildRows(
      person({ copilot: { detected: true, coAuthoredCommits: stat(14, 'detected') } }),
      person({ copilot: { detected: true, coAuthoredCommits: stat(3, 'detected') } }),
    )
    const co = row(detected, 'copilot-coauthored')
    expect(co.a.detected).toBe(true)
    expect(co.footnote).toMatch(/pattern/i)
  })

  it('shows n/a instead of 0 when Copilot data is unavailable, and never awards an edge', () => {
    const rows = buildRows(
      person({ copilot: { detected: true, codingAgentPrs: stat(12), codingAgentPrsMerged: stat(9) } }),
      person(),
    )
    const agent = row(rows, 'copilot-agent-prs')
    expect(agent.a.display).toBe('12')
    expect(agent.a.sub).toBe('9 merged')
    expect(agent.b.display).toBe('n/a')
    expect(agent.b.value).toBeNull()
    expect(agent.edge).toBe('none')
    expect(tally(rows).total).toBe(tally(buildRows(person(), person())).total)
  })

  it('is n/a on both sides when neither person has any Copilot activity', () => {
    const agent = row(buildRows(person(), person()), 'copilot-agent-prs')
    expect([agent.a.display, agent.b.display]).toEqual(['n/a', 'n/a'])
    expect(agent.edge).toBe('none')
  })

  it('handles unavailable stats from the collector', () => {
    const rows = buildRows(person({ reviews: stat(0, 'unavailable') }), person({ reviews: stat(40) }))
    const reviews = row(rows, 'reviews')
    expect(reviews.a.display).toBe('n/a')
    expect(reviews.edge).toBe('none')
    expect(reviews.a.share).toBe(0)
  })

  it('treats a missing earlier year as n/a and a shrinking year as an empty bar', () => {
    const none = row(buildRows(person({ yoy: null }), person({ yoy: 0.25 })), 'yoy')
    expect(none.a.display).toBe('n/a')
    expect(none.edge).toBe('none')

    const growth = row(buildRows(person({ yoy: 0.4 }), person({ yoy: -0.2 })), 'yoy')
    expect(growth.edge).toBe('a')
    expect(growth.b.display).toBe('−20%')
    expect(growth.b.share).toBe(0)
    expect(growth.a.share).toBe(1)

    const bothDown = row(buildRows(person({ yoy: -0.1 }), person({ yoy: -0.3 })), 'yoy')
    expect(bothDown.edge).toBe('none')
    expect([bothDown.a.share, bothDown.b.share]).toEqual([0, 0])
  })

  it('keeps the estimate marker for opened PRs and leaves out a conflicting count marked unavailable', () => {
    const a = person()
    const b = person()
    a.totals.pullRequests = stat(60, 'sampled')
    b.totals.pullRequests = stat(0, 'unavailable')
    const merged = row(buildRows(a, b), 'prs-merged')
    expect(merged.a.sub).toBe('≈60 opened')
    expect(merged.b.sub).toBeUndefined()
  })

  it('estimates the calendar rows when the search fallback was used', () => {
    const rows = buildRows(person({ calendarSource: 'search-fallback', activeDays: 90 }), person({ activeDays: 160 }))
    const days = row(rows, 'active-days')
    expect(days.a.display).toBe('≈90')
    expect(days.edge).toBe('b')
  })

  it('shows calendar rows rebuilt from a partial read as lower bounds, and scores none of them', () => {
    const partial = person({ calendarSource: 'search-fallback', activeDays: 90, streak: 4, busiestDay: 12 })
    partial.calendar.partial = true
    const rows = buildRows(partial, person({ activeDays: 60, streak: 3, busiestDay: 9 }))
    expect(row(rows, 'active-days')).toMatchObject({ edge: 'none', a: { display: '90+', atLeast: true }, b: { display: '60' } })
    expect(row(rows, 'streak')).toMatchObject({ edge: 'none', a: { display: '4+ days' } })
    expect(row(rows, 'busiest-day')).toMatchObject({ edge: 'none', a: { display: '12+' } })
    expect(row(rows, 'active-days').footnote).toMatch(/not scored\. .*some days are missing/)
    expect(tally(rows).total).toBe(tally(buildRows(person(), person())).total - 3)
  })

  it('judges both sides on the Copilot signals a quick collection reads, whichever copy of a profile was saved', () => {
    // Co-authored commits are this person's only Copilot signal, and a quick collection never reads them.
    const full = person({ copilot: { detected: true, codingAgentPrs: stat(0), reviewedByCopilot: stat(0), coAuthoredCommits: stat(14, 'detected') } })
    const quick = { ...person({ copilot: { codingAgentPrs: stat(0), reviewedByCopilot: stat(0), coAuthoredCommits: stat(0, 'unavailable') } }), quick: true as const }
    const other = { ...person({ copilot: { detected: true, codingAgentPrs: stat(5), reviewedByCopilot: stat(2) } }), quick: true as const }
    for (const mona of [full, quick]) {
      const agent = row(buildRows(mona, other), 'copilot-agent-prs')
      expect(agent).toMatchObject({ edge: 'none', a: { display: 'n/a', sub: 'None detected' }, b: { display: '5' } })
    }
    // Two full profiles show the co-authored row, so it still counts as a signal there.
    expect(row(buildRows(full, { ...other, quick: undefined }), 'copilot-agent-prs')).toMatchObject({ edge: 'b', a: { display: '0' } })
  })

  it('compares top language as text: same language is a tie, different languages have no edge', () => {
    const same = row(buildRows(person({ topLanguage: 'Rust' }), person({ topLanguage: 'Rust' })), 'top-language')
    expect(same.kind).toBe('text')
    expect(same.edge).toBe('tie')
    const different = row(buildRows(person({ topLanguage: 'Rust' }), person({ topLanguage: 'Go' })), 'top-language')
    expect(different.edge).toBe('none')
    expect(different.b.display).toBe('Go')
    const missing = row(buildRows(person({ topLanguage: null }), person()), 'top-language')
    expect(missing.a.display).toBe('n/a')
  })

  it('formats the longest streak with a singular day and never mutates its inputs', () => {
    const a = person({ streak: 1 })
    const b = person({ streak: 9 })
    const before = JSON.stringify([a, b])
    const streak = row(buildRows(a, b), 'streak')
    expect(streak.a.display).toBe('1 day')
    expect(streak.b.display).toBe('9 days')
    expect(JSON.stringify([a, b])).toBe(before)
  })

  it('only ever calls conversations "conversations joined"', () => {
    const rows = buildRows(person(), person())
    const text = rows.map((r) => `${r.label} ${r.footnote ?? ''}`).join(' ')
    expect(row(rows, 'conversations').label).toBe('Conversations joined')
    expect(text).not.toMatch(/comment/i)
  })

  it('places every row in a known group, in order', () => {
    const rows = buildRows(person(), person())
    for (const r of rows) expect(groupOrder).toContain(r.group)
    const order = rows.map((r) => groupOrder.indexOf(r.group))
    expect(order).toEqual([...order].sort((x, y) => x - y))
  })
})

describe('tally', () => {
  it('counts only scored, comparable rows', () => {
    const rows = buildRows(
      person({ commits: stat(900), reviews: stat(10), stars: stat(0, 'unavailable') }),
      person({ commits: stat(100), reviews: stat(90) }),
    )
    const score = tally(rows)
    expect(score.a).toBeGreaterThanOrEqual(1)
    expect(score.b).toBeGreaterThanOrEqual(1)
    expect(score.a + score.b + score.tie).toBe(score.total)
    expect(row(rows, 'stars-given').edge).toBe('none')
  })
})

describe('rowSummary', () => {
  it('reads as one sentence for screen readers', () => {
    const rows = buildRows(person({ commits: stat(1010) }), person({ commits: stat(880) }))
    expect(rowSummary(row(rows, 'commits'), 'Mona', 'Hubot')).toBe('Commits: Mona 1,010, Hubot 880. Mona leads.')
    expect(rowSummary(row(rows, 'issues'), 'Mona', 'Hubot')).toContain('A dead heat.')
  })
})
