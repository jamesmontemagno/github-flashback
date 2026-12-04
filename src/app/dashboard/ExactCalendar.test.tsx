import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sampleStats } from '../../stats/sample.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { ExactCalendarPrompt, EstimateNote, YearsInvite, canInviteYears, isEstimatedCalendar } from './ExactCalendar.tsx'
import { ExactCalendarContext } from './exactCalendarContext.ts'
import type { ExactCalendarOffer } from './exactCalendarContext.ts'

const estimated = (): WrappedStats => {
  const stats = sampleStats('heavy')
  return { ...stats, calendar: { ...stats.calendar, source: 'search-fallback' }, profile: { ...stats.profile, createdAt: '2015-03-01T00:00:00Z' } }
}
const exact = (): WrappedStats => {
  const stats = sampleStats('heavy')
  return { ...stats, calendar: { ...stats.calendar, source: 'jogruber' } }
}

const DISCLOSURE = 'This sends the username to github-contributions-api.jogruber.de, a community service that is not run by GitHub.'

describe('exact calendar opt-in', () => {
  let root: Root | null = null
  afterEach(() => {
    if (root) act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
  })

  function mount(node: React.ReactNode, offer: ExactCalendarOffer | null) {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(<ExactCalendarContext.Provider value={offer}>{node}</ExactCalendarContext.Provider>))
    return host
  }
  const button = (host: HTMLElement, label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))

  it('sends nothing until the visitor has read the disclosure and confirmed', () => {
    const request = vi.fn()
    const host = mount(<ExactCalendarPrompt stats={estimated()} />, { requested: false, request })
    expect(host.textContent).not.toContain('jogruber')

    act(() => button(host, 'Use the exact calendar')!.click())
    expect(host.textContent).toContain(DISCLOSURE)
    expect(request).not.toHaveBeenCalled()

    act(() => button(host, 'Cancel')!.click())
    expect(host.textContent).not.toContain('jogruber')
    expect(request).not.toHaveBeenCalled()

    act(() => button(host, 'Use the exact calendar')!.click())
    act(() => button(host, 'Send the username and continue')!.click())
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('shows nothing outside a live lookup, and nothing once the calendar is already exact', () => {
    expect(mount(<ExactCalendarPrompt stats={estimated()} />, null).textContent).toBe('')
    act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
    expect(mount(<ExactCalendarPrompt stats={exact()} />, { requested: false, request: vi.fn() }).textContent).toBe('')
  })

  it('says honestly when the exact calendar was asked for but did not come back', () => {
    const host = mount(<ExactCalendarPrompt stats={estimated()} />, { requested: true, request: vi.fn() })
    expect(host.textContent).toContain('stay estimated')
    expect(button(host, 'Use the exact calendar')).toBeUndefined()
  })

  it('only labels an estimated calendar as an estimate', () => {
    expect(isEstimatedCalendar(estimated())).toBe(true)
    expect(isEstimatedCalendar(exact())).toBe(false)
    expect(isEstimatedCalendar({ ...exact(), calendar: { ...exact().calendar, source: 'graphql' } })).toBe(false)
    const note = mount(<EstimateNote stats={estimated()} />, null)
    expect(note.textContent).toContain('estimated')
    act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
    expect(mount(<EstimateNote stats={exact()} />, null).textContent).toBe('')
  })

  it('offers the exact calendar instead of invented yearly totals, only for accounts older than the year', () => {
    const stats = estimated()
    expect(canInviteYears(stats)).toBe(true)
    expect(canInviteYears({ ...stats, profile: { ...stats.profile, createdAt: `${stats.year}-02-01T00:00:00Z` } })).toBe(false)

    const host = mount(<YearsInvite stats={stats} />, { requested: false, request: vi.fn() })
    expect(host.textContent).toContain('does not guess')
    expect(button(host, 'Use the exact calendar')).toBeDefined()
    expect(host.querySelector('svg[role="img"], figure')).toBeNull()
  })
})
