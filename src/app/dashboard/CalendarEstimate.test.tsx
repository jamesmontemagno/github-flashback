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
      expect(host.querySelectorAll('.wr-summary-more__grid > div')).toHaveLength(3)
      expect(host.querySelector('.wr-highlights')).toBeNull()
      expect(host.querySelector('.wr-mini')).toBeNull()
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
