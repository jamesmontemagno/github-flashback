import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { sampleStats } from '../../stats/sample.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { EstimateNote } from './CalendarEstimate.tsx'
import { isEstimatedCalendar } from './calendarSource.ts'
import { Summary } from './Summary.tsx'

const withSource = (source: WrappedStats['calendar']['source']): WrappedStats => {
  const stats = sampleStats('heavy')
  return { ...stats, calendar: { ...stats.calendar, source } }
}

describe('calendar estimate', () => {
  let root: Root | null = null
  afterEach(() => {
    if (root) act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
  })

  describe('summary content', () => {
    it('keeps the overview focused and shows the secondary numbers without a disclosure', () => {
      const stats = sampleStats('heavy', 2025)
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)
      expect(host.querySelectorAll('.wr-tiles--summary .wr-tile')).toHaveLength(4)
      expect(host.querySelector('details, summary')).toBeNull()
      expect(host.querySelectorAll('.wr-summary-more__grid > div')).toHaveLength(4)
      expect(host.querySelector('.wr-highlights')).toBeNull()
      expect(host.querySelector('.wr-mini')).toBeNull()
    })

    it('separates owned stars from the all-time total and identifies forks and collaborations', () => {
      const stats = sampleStats('heavy', 2026)
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)
      const owned = host.querySelector('.wr-tiles--summary .wr-tile:last-child')
      const combined = host.querySelector('.wr-summary-more__grid > div:last-child')
      expect(owned?.querySelector('.wr-tile__label')?.textContent).toBe('Stars on own repos')
      expect(owned?.querySelector('.wr-tile__value')?.textContent).toBe('18,260')
      expect(owned?.querySelector('.wr-tile__sub')?.textContent).toContain('Gave ≈420 in 2026')
      expect(combined?.querySelector('.wr-count')?.textContent).toBe('30,900')
      expect(combined?.querySelector('.wr-summary-more__detail')?.textContent).toContain('12,490 on collaborations')
      expect(combined?.querySelector('.wr-summary-more__detail')?.textContent).toContain('150 on own forks')

      delete stats.totals.starsAcrossRepos
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)
      expect(host.textContent).not.toContain('on collaborations')
      expect(host.textContent).toContain('18,260')
    })

    it('keeps unavailable values distinct from estimated counts', () => {
      const stats = sampleStats('heavy', 2025)
      stats.totals.commits = { value: 0, provenance: 'unavailable' }
      stats.totals.reviews = { value: 1234, provenance: 'sampled' }
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)

      const tiles = host.querySelectorAll('.wr-tiles--summary .wr-tile')
      expect(tiles[1]?.querySelector('.wr-tile__value')?.textContent).toBe('n/a')
      expect(host.querySelector('.wr-summary-more__grid > div:nth-child(2) dd')?.firstChild?.textContent).toBe('≈1,234')
    })

    it('keeps estimates visible in the PR breakdown and omits a conflicting merged count', () => {
      const stats = sampleStats('heavy', 2025)
      const host = document.createElement('div')
      stats.totals.pullRequestsMerged = { value: 24, provenance: 'sampled' }
      stats.totals.mergeRate = { value: 0.8, provenance: 'sampled' }
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)
      expect(host.querySelectorAll('.wr-tile__sub')[2].textContent).toBe('≈24 merged · ≈80% merge rate')

      stats.totals.pullRequestsMerged = { value: 0, provenance: 'unavailable' }
      stats.totals.mergeRate = { value: null, provenance: 'unavailable' }
      host.innerHTML = renderToStaticMarkup(<Summary stats={stats} />)
      expect(host.querySelectorAll('.wr-tile__sub')[2].textContent?.trim()).toBe('')
    })

    it('says how many private contributions the per-type counts leave out', () => {
      const stats = sampleStats('heavy', 2025)
      const render = (s: WrappedStats) => {
        const host = document.createElement('div')
        host.innerHTML = renderToStaticMarkup(<Summary stats={s} />)
        return host.querySelector('.wr-summary__hidden')?.textContent ?? null
      }
      expect(render(stats)).toBeNull()
      expect(render({ ...stats, boost: { includesPrivate: false } })).toBeNull()
      expect(render({ ...stats, boost: { includesPrivate: true, restrictedContributions: 0 } })).toMatch(/organization policies.*GitHub Enterprise/i)
      expect(render({ ...stats, boost: { includesPrivate: true, restrictedContributions: 8312 }, calendar: { ...stats.calendar, source: 'graphql' } })).toBe(
        'Commits, pull requests, issues, and reviews leave out 8,312 private contributions in repositories Flashback can’t access. They still count toward Contributions.',
      )
      expect(render({ ...stats, boost: { restrictedContributions: 1 }, calendar: { ...stats.calendar, source: 'search-fallback' } })).toBe(
        'Commits, pull requests, issues, and reviews leave out 1 private contribution in a repository Flashback can’t access.',
      )
    })
  })

  function mount(node: React.ReactNode) {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(node))
    return host
  }

  it('only labels the search-built calendar as an estimate', () => {
    expect(isEstimatedCalendar(withSource('search-fallback'))).toBe(true)
    expect(isEstimatedCalendar(withSource('graphql'))).toBe(false)
    expect(mount(<EstimateNote stats={withSource('search-fallback')} />).textContent).toContain('estimated')
    act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
    expect(mount(<EstimateNote stats={withSource('graphql')} />).textContent).toBe('')
  })
})
