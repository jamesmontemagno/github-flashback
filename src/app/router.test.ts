import { describe, expect, it } from 'vitest'
import { parseHash, routeHref, routeKey } from './router.ts'
import { defaultYear, normalizeYear, yearOptions } from './years.ts'

const NOW = new Date(2026, 11, 3)

describe('parseHash', () => {
  it('routes the landing page and unknown hashes to landing', () => {
    expect(parseHash('', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/nope/what', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/u', NOW)).toEqual({ name: 'landing' })
  })

  it('round-trips a selected home-page Flashback and year, ignoring invalid values', () => {
    for (const kind of ['profile', 'compare', 'repo', 'ai'] as const) {
      const route = { name: 'landing', kind, year: 2024 } as const
      expect(parseHash(routeHref(route), NOW)).toEqual(route)
      expect(routeKey(route)).not.toBe(routeKey({ name: 'landing' }))
    }
    expect(parseHash('#/?kind=unknown&year=9999', NOW)).toEqual({ name: 'landing' })
  })

  it('parses results with an optional year', () => {
    expect(parseHash('#/u/octocat?year=2024', NOW)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2024,
    })
    expect(parseHash('#/u/octocat', NOW)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2026,
    })
    expect(parseHash('#/u/octocat?year=1999', NOW)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2026,
    })
    expect(parseHash('#/u/octocat?year=abc', NOW)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2026,
    })
  })

  it('parses public share links and round-trips them', () => {
    const route = { name: 'shared', username: 'octocat', year: 2025 } as const
    expect(parseHash('#/share/octocat?year=2025', NOW)).toEqual(route)
    expect(parseHash(routeHref(route), NOW)).toEqual(route)
    expect(routeKey({ ...route, username: 'OctoCat' })).toBe('share:octocat:2025')
    expect(parseHash('#/share/-bad?year=2025', NOW)).toEqual({
      name: 'landing',
    })
  })

  it('falls back to landing for invalid usernames', () => {
    expect(parseHash('#/u/-bad', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/u/%E0%A4%A', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/u/a/b', NOW)).toEqual({ name: 'landing' })
  })

  it('parses demo variants and about', () => {
    expect(parseHash('#/demo', NOW)).toEqual({
      name: 'demo',
      variant: 'heavy',
    })
    expect(parseHash('#/demo?variant=no-copilot', NOW)).toEqual({
      name: 'demo',
      variant: 'no-copilot',
    })
    expect(parseHash('#/demo?variant=weird', NOW)).toEqual({
      name: 'demo',
      variant: 'heavy',
    })
    expect(parseHash('#/about', NOW)).toEqual({ name: 'about' })
  })

  it('parses the boost demo variant', () => {
    expect(parseHash('#/demo?variant=boost', NOW)).toEqual({
      name: 'demo',
      variant: 'boost',
    })
  })

  it('falls back to landing for removed saved routes', () => {
    expect(parseHash('#/saved', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/saved/anything', NOW)).toEqual({ name: 'landing' })
  })

  it('parses the Copilot page with an optional year', () => {
    expect(parseHash('#/copilot', NOW)).toEqual({
      name: 'copilot',
      year: 2026,
    })
    expect(parseHash('#/copilot?year=2025', NOW)).toEqual({
      name: 'copilot',
      year: 2025,
    })
    expect(parseHash('#/copilot/extra', NOW)).toEqual({ name: 'landing' })
  })

  it('parses the AI usage report with an optional year and demo flag', () => {
    expect(parseHash('#/copilot/report', NOW)).toEqual({ name: 'copilotReport', year: 2026 })
    expect(parseHash('#/copilot/report?year=2024&demo=1', NOW)).toEqual({ name: 'copilotReport', year: 2024, demo: true })
    expect(parseHash('#/copilot/report/extra', NOW)).toEqual({ name: 'landing' })
    expect(routeKey({ name: 'copilotReport', year: 2024 })).not.toBe(routeKey({ name: 'copilotReport', year: 2024, demo: true }))
  })

  it('parses compare and repo routes, with and without names', () => {
    expect(parseHash('#/compare', NOW)).toEqual({
      name: 'compare',
      year: 2026,
    })
    expect(parseHash('#/compare/octocat/torvalds?year=2024', NOW)).toEqual({
      name: 'compare',
      a: 'octocat',
      b: 'torvalds',
      year: 2024,
    })
    expect(parseHash('#/compare/octocat/torvalds?demo=1', NOW)).toEqual({
      name: 'compare',
      a: 'octocat',
      b: 'torvalds',
      year: 2026,
      demo: true,
    })
    expect(parseHash('#/repo', NOW)).toEqual({ name: 'repo', year: 2026 })
    expect(parseHash('#/repo/github/docs?year=2023', NOW)).toEqual({
      name: 'repo',
      owner: 'github',
      repo: 'docs',
      year: 2023,
    })
    expect(parseHash('#/repo/octocat/Hello.World_1', NOW)).toMatchObject({
      owner: 'octocat',
      repo: 'Hello.World_1',
    })
  })

  it.each(['#/repo?year=2024', '#/repo/octocat/Hello-World?year=2024&demo=1'])('ignores the retired bot filter in %s', (hash) => {
    const route = parseHash(`${hash}&hideBots=1`, NOW)
    expect(route).toEqual(parseHash(hash, NOW))
    expect(routeHref(route)).toBe(hash)
  })

  it('falls back to landing for malformed compare and repo routes', () => {
    expect(parseHash('#/compare/octocat', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/compare/-bad/octocat', NOW)).toEqual({
      name: 'landing',
    })
    expect(parseHash('#/repo/octocat', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/repo/octocat/..', NOW)).toEqual({ name: 'landing' })
    expect(parseHash('#/repo/octocat/a%2Fb', NOW)).toEqual({ name: 'landing' })
  })

  it('parses about sub-sections and ignores unknown ones', () => {
    expect(parseHash('#/about/privacy', NOW)).toEqual({
      name: 'about',
      section: 'privacy',
    })
    expect(parseHash('#/about/methodology', NOW)).toEqual({
      name: 'about',
      section: 'methodology',
    })
    expect(parseHash('#/about/nope', NOW)).toEqual({ name: 'about' })
    expect(routeKey({ name: 'about', section: 'privacy' })).toBe(routeKey({ name: 'about' }))
  })
})

describe('routeHref / routeKey', () => {
  it('round-trips through parseHash', () => {
    const routes = [
      { name: 'landing' },
      { name: 'about' },
      { name: 'about', section: 'privacy' },
      { name: 'demo', variant: 'light' },
      { name: 'demo', variant: 'heavy', year: 2024 },
      { name: 'demo', variant: 'no-copilot', year: 2025 },
      { name: 'results', username: 'octocat', year: 2023 },
      { name: 'shared', username: 'octocat', year: 2025 },
      { name: 'demo', variant: 'boost' },
      { name: 'copilot', year: 2025 },
      { name: 'copilotReport', year: 2025 },
      { name: 'copilotReport', year: 2024, demo: true },
      { name: 'compare', year: 2024 },
      { name: 'compare', a: 'octocat', b: 'torvalds', year: 2025 },
      { name: 'compare', a: 'octocat', b: 'torvalds', year: 2025, demo: true },
      { name: 'repo', year: 2026 },
      { name: 'repo', owner: 'github', repo: 'docs', year: 2023, demo: true },
    ] as const
    for (const route of routes) expect(parseHash(routeHref(route), NOW)).toEqual(route)
  })

  it('keys results by lower-cased user and year', () => {
    expect(routeKey({ name: 'results', username: 'OctoCat', year: 2024 })).toBe('u:octocat:2024')
    expect(routeKey({ name: 'demo', variant: 'light' })).toBe(routeKey({ name: 'demo', variant: 'heavy' }))
  })

  it('keys compare and repo by lower-cased names, year, and demo flag', () => {
    expect(routeKey({ name: 'compare', a: 'A', b: 'B', year: 2024 })).toBe(routeKey({ name: 'compare', a: 'a', b: 'b', year: 2024 }))
    expect(routeKey({ name: 'compare', a: 'a', b: 'b', year: 2024, demo: true })).not.toBe(
      routeKey({ name: 'compare', a: 'a', b: 'b', year: 2024 }),
    )
    expect(routeKey({ name: 'repo', owner: 'GitHub', repo: 'Docs', year: 2024 })).toBe(
      routeKey({ name: 'repo', owner: 'github', repo: 'docs', year: 2024 }),
    )
  })
})

describe('years', () => {
  it('lists the last six years, newest first', () => {
    expect(yearOptions(NOW)).toEqual([2026, 2025, 2024, 2023, 2022, 2021])
  })

  it('never goes before GitHub existed', () => {
    expect(yearOptions(new Date(2010, 0, 1))).toEqual([2010, 2009, 2008])
    expect(defaultYear(new Date(2008, 0, 1))).toBe(2008)
  })

  it('defaults to the previous year in January while allowing the current year explicitly', () => {
    const now = new Date(2027, 0, 1)
    expect(defaultYear(now)).toBe(2026)
    expect(yearOptions(now)).toEqual([2027, 2026, 2025, 2024, 2023, 2022])
    expect(parseHash('#/u/octocat', now)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2026,
    })
    expect(parseHash('#/u/octocat?year=2027', now)).toEqual({
      name: 'results',
      username: 'octocat',
      year: 2027,
    })
  })

  it('normalises year input', () => {
    expect(normalizeYear('2025', NOW)).toBe(2025)
    expect(normalizeYear(2026, NOW)).toBe(2026)
    expect(normalizeYear('2027', NOW)).toBeNull()
    expect(normalizeYear('2007', NOW)).toBeNull()
    expect(normalizeYear('20x5', NOW)).toBeNull()
    expect(normalizeYear(null, NOW)).toBeNull()
    expect(normalizeYear('', NOW)).toBeNull()
  })
})
