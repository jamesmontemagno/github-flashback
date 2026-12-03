import { describe, expect, it } from 'vitest'
import { demoPair } from './demo.ts'
import { person, stat } from './testing.ts'
import type { PersonSpec } from './testing.ts'
import { compareNames, compareVerdict } from './verdict.ts'

const ahead: PersonSpec = {
  commits: stat(900),
  prsMerged: stat(90),
  issues: stat(40),
  newRepos: stat(9),
  reviews: stat(160),
  conversations: stat(240),
  stars: stat(600),
  activeDays: 250,
  streak: 30,
  busiestDay: 60,
  yoy: 0.5,
}

const NEGATIVE = /\b(lose[sr]?|lost|losing|beaten|crush\w*|destroy\w*|worst|worse|weak\w*|fail\w*|pathetic|embarrass\w*|humiliat\w*|slack\w*|lazy|laggard|behind|trail\w*)\b/i

describe('compareVerdict', () => {
  it('celebrates both people on the demo pair', () => {
    const { a, b } = demoPair('octocat', 'hubot', 2025)
    const verdict = compareVerdict(a, b)
    expect(verdict.names).toEqual({ a: 'The Octocat', b: 'Hubot' })
    expect(verdict.leader).not.toBe('tie')
    expect(verdict.headline).toMatch(/The Octocat/)
    expect(verdict.headline).toMatch(/Hubot/)
    expect(verdict.highlights.a).not.toBeNull()
    expect(verdict.highlights.b).not.toBeNull()
    expect(verdict.tally.a + verdict.tally.b + verdict.tally.tie).toBe(verdict.tally.total)
  })

  it('is deterministic', () => {
    const { a, b } = demoPair('octocat', 'hubot', 2025)
    expect(compareVerdict(a, b)).toEqual(compareVerdict(a, b))
  })

  it('names the leader first, then gives the other side their own brag', () => {
    const verdict = compareVerdict(
      person({ login: 'mona', name: 'Mona', commits: stat(900) }),
      person({ login: 'hubot', name: 'Hubot', reviews: stat(200) }),
    )
    expect(verdict.leader).toBe('tie')
    const lead = compareVerdict(
      person({ login: 'mona', name: 'Mona', commits: stat(900), prsMerged: stat(90) }),
      person({ login: 'hubot', name: 'Hubot', reviews: stat(200) }),
    )
    expect(lead.leader).toBe('a')
    expect(lead.headline).toBe('Mona pulls ahead of Hubot on commits; Hubot out-reviewed everyone')
    expect(lead.highlights).toEqual({ a: 'commits', b: 'reviews' })
  })

  it('says "edges" for a photo finish and "pulls ahead" for a clear gap', () => {
    const close = compareVerdict(
      person({ name: 'Mona', commits: stat(500), prsMerged: stat(60) }),
      person({ name: 'Hubot', commits: stat(480), reviews: stat(200) }),
    )
    expect(close.leader).toBe('a')
    expect(close.headline.startsWith('Mona edges Hubot on commits')).toBe(true)
    const clear = compareVerdict(
      person({ name: 'Mona', commits: stat(900), prsMerged: stat(60) }),
      person({ name: 'Hubot', commits: stat(480), reviews: stat(200) }),
    )
    expect(clear.headline.startsWith('Mona pulls ahead of Hubot on commits')).toBe(true)
  })

  it('calls an even split neck and neck', () => {
    const verdict = compareVerdict(
      person({ name: 'Mona', commits: stat(900) }),
      person({ name: 'Hubot', reviews: stat(200) }),
    )
    expect(verdict.leader).toBe('tie')
    expect(verdict.headline).toBe('Neck and neck: Mona and Hubot split it 1 to 1')
    expect(verdict.sub).toContain('Mona out-committed everyone')
    expect(verdict.sub).toContain('Hubot out-reviewed everyone')
    expect(verdict.sub).toMatch(/dead heats?/)
  })

  it('calls identical numbers a dead even rivalry', () => {
    const verdict = compareVerdict(person({ name: 'Mona' }), person({ login: 'hubot', name: 'Hubot' }))
    expect(verdict.leader).toBe('tie')
    expect(verdict.headline).toBe('Dead even: Mona and Hubot matched on every count')
    expect(verdict.tally.a).toBe(0)
    expect(verdict.tally.b).toBe(0)
  })

  it('handles a sweep kindly, with and without dead heats', () => {
    const clean = compareVerdict(person({ name: 'Mona', ...ahead }), person({ login: 'hubot', name: 'Hubot' }))
    expect(clean.leader).toBe('a')
    expect(clean.tally.b).toBe(0)
    expect(clean.tally.tie).toBe(0)
    expect(clean.headline).toBe('Mona takes every round against Hubot; Hubot is already training for the rematch')

    const withTies = compareVerdict(
      person({ name: 'Mona', commits: stat(900) }),
      person({ login: 'hubot', name: 'Hubot' }),
    )
    expect(withTies.leader).toBe('a')
    expect(withTies.tally.tie).toBeGreaterThan(0)
    expect(withTies.headline).toContain('wins every decided round against Hubot')
    expect(withTies.sub).toMatch(/dead heats?/)
  })

  it('gives a quiet pair a warm rematch line', () => {
    const quiet = { calendarTotal: 0, commits: stat(0) }
    const verdict = compareVerdict(person({ name: 'Mona', ...quiet }), person({ login: 'hubot', name: 'Hubot', ...quiet }))
    expect(verdict.leader).toBe('tie')
    expect(verdict.headline).toBe('A quiet year for Mona and Hubot; the rematch is wide open')
  })

  it('swaps the leader when side B is ahead', () => {
    const verdict = compareVerdict(person({ name: 'Mona' }), person({ login: 'hubot', name: 'Hubot', ...ahead }))
    expect(verdict.leader).toBe('b')
    expect(verdict.headline.startsWith('Hubot ')).toBe(true)
  })

  it('never says anything negative about either person', () => {
    const pairs = [
      compareVerdict(person({ name: 'Mona', ...ahead }), person({ login: 'hubot', name: 'Hubot' })),
      compareVerdict(person({ name: 'Mona' }), person({ login: 'hubot', name: 'Hubot', ...ahead })),
      compareVerdict(person({ name: 'Mona', commits: stat(900) }), person({ name: 'Hubot', reviews: stat(200) })),
      compareVerdict(person({ name: 'Mona' }), person({ name: 'Hubot' })),
      compareVerdict(person({ name: 'Mona', calendarTotal: 0, commits: stat(0) }), person({ name: 'Hubot', calendarTotal: 0, commits: stat(0) })),
      compareVerdict(demoPair('octocat', 'hubot', 2025).a, demoPair('octocat', 'hubot', 2025).b),
    ]
    for (const verdict of pairs) {
      expect(`${verdict.headline} ${verdict.sub}`).not.toMatch(NEGATIVE)
      expect(verdict.headline).not.toMatch(/comment/i)
    }
  })
})

describe('compareNames', () => {
  it('prefers a short display name and falls back to @login', () => {
    expect(compareNames(person({ login: 'mona', name: 'Mona' }), person({ login: 'hubot', name: null }))).toEqual({ a: 'Mona', b: '@hubot' })
    expect(compareNames(person({ login: 'mona', name: 'A very long display name indeed' }), person({ login: 'hubot', name: 'Hubot' }))).toEqual({
      a: '@mona',
      b: 'Hubot',
    })
  })

  it('uses logins when both names are the same', () => {
    expect(compareNames(person({ login: 'mona', name: 'Alex' }), person({ login: 'hubot', name: 'alex' }))).toEqual({ a: '@mona', b: '@hubot' })
  })
})
