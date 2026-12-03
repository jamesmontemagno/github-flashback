import { describe, expect, it } from 'vitest'
import { parseHash } from '../app/router.ts'
import { compareDeepLink, compareHref, compareRoute, demoCompareRoute, emptyCompareRoute, sameUser } from './url.ts'

const now = new Date('2026-03-01T00:00:00Z')

describe('compare URLs', () => {
  it('builds an in-app link with the year', () => {
    expect(compareHref('mona', 'hubot', 2025)).toBe('#/compare/mona/hubot?year=2025')
    expect(compareHref('mona', 'hubot', 2025, true)).toBe('#/compare/mona/hubot?year=2025&demo=1')
  })

  it('round-trips through the router', () => {
    expect(parseHash(compareHref('mona', 'hubot', 2024), now)).toMatchObject({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
    expect(parseHash(compareHref('mona', 'hubot', 2024, true), now)).toMatchObject({ name: 'compare', demo: true })
  })

  it('builds routes for the empty form and the demo', () => {
    expect(emptyCompareRoute(2025)).toEqual({ name: 'compare', year: 2025 })
    expect(demoCompareRoute(2025)).toEqual({ name: 'compare', a: 'octocat', b: 'hubot', year: 2025, demo: true })
    expect(compareRoute('a', 'b', 2023)).not.toHaveProperty('demo')
  })

  it('makes an absolute share link that carries only the two usernames and the year', () => {
    const link = compareDeepLink('mona', 'hubot', 2025)
    expect(link).toMatch(/^https?:\/\/[^#]+\/#\/compare\/mona\/hubot\?year=2025$/)
    expect(new URL(link).hash).toBe('#/compare/mona/hubot?year=2025')
  })

  it('compares usernames case-insensitively', () => {
    expect(sameUser('Mona', ' mona ')).toBe(true)
    expect(sameUser('mona', 'hubot')).toBe(false)
  })
})
