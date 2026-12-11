import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Freshness } from './Freshness.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NOW = Date.parse('2026-03-12T12:00:00Z')
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('Freshness', () => {
  it('dates the data, keeps the age current, and refreshes on request', () => {
    const onRefresh = vi.fn()
    act(() => root.render(<Freshness fetchedAt={NOW - 5 * 60_000} onRefresh={onRefresh} refreshName="Refresh these stats from GitHub" />))
    const time = host.querySelector('time')!
    expect(time.dateTime).toBe('2026-03-12T11:55:00.000Z')
    expect(time.textContent).toBe('5 minutes ago')

    act(() => vi.advanceTimersByTime(60_000))
    expect(time.textContent).toBe('6 minutes ago')

    const button = host.querySelector<HTMLButtonElement>('button[aria-label="Refresh these stats from GitHub"]')!
    expect(button.textContent).toBe('Refresh')
    act(() => button.click())
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('shows only the age without a refresh handler, and nothing for an unknown time', () => {
    act(() => root.render(<Freshness fetchedAt="2026-03-11T12:00:00Z" />))
    expect(host.textContent).toBe('Updated yesterday')
    expect(host.querySelector('button')).toBeNull()

    act(() => root.render(<Freshness fetchedAt="not a date" />))
    expect(host.innerHTML).toBe('')
  })

  it('disables the button while a refresh is running', () => {
    act(() => root.render(<Freshness fetchedAt={NOW} onRefresh={() => {}} refreshName="Refresh" busy />))
    const button = host.querySelector('button')!
    expect(button.disabled).toBe(true)
    expect(button.textContent).toBe('Refreshing…')
  })
})
