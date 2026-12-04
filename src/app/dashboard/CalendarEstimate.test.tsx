import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { sampleStats } from '../../stats/sample.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { EstimateNote, isEstimatedCalendar } from './CalendarEstimate.tsx'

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
