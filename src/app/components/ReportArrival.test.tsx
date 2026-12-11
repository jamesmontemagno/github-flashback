import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReportArrival } from './ReportArrival.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root
const onArrive = vi.fn()
const renderReport = vi.fn((video: boolean) => <h1 tabIndex={-1}>{video ? 'Video report' : 'Stats report'}</h1>)

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('scrollTo', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  onArrive.mockClear()
  renderReport.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

const render = (reveal = true, canPlayVideo = true) => act(() => root.render(
  <ReportArrival kind="profile" subject="@octocat" year={2025} reveal={reveal} canPlayVideo={canPlayVideo} onArrive={onArrive}>
    {renderReport}
  </ReportArrival>,
))
const click = (text: string) => act(() => {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent === text)
  expect(button).toBeTruthy()
  button!.click()
})

it('waits for Press play, then keeps the video choice when the launch intent is consumed', () => {
  render()
  expect(host.querySelector('h1')?.textContent).toBe('Your Flashback is ready.')
  expect(host.querySelectorAll('p')).toHaveLength(1)
  expect(host.querySelector('p')?.textContent).toBe('@octocat / 2025')
  expect(renderReport).not.toHaveBeenCalled()
  expect(onArrive).not.toHaveBeenCalled()
  click('Press play')
  expect(onArrive).toHaveBeenCalledOnce()
  expect(renderReport).toHaveBeenLastCalledWith(true)
  render(false)
  expect(host.textContent).toBe('Video report')
  expect(onArrive).toHaveBeenCalledOnce()
})

it('opens stats directly when the viewer skips the video', () => {
  render()
  click('View stats instead')
  expect(renderReport).toHaveBeenLastCalledWith(false)
  expect(onArrive).toHaveBeenCalledOnce()
})

it('develops the stats in only after an explicit lookup, never on links or when playing the video', () => {
  render()
  click('View stats instead')
  expect(host.firstElementChild?.classList.contains('fb-arrive')).toBe(true)
  act(() => root.unmount())
  root = createRoot(host)
  render(false)
  expect(host.firstElementChild?.classList.contains('fb-arrive')).toBe(false)
  act(() => root.unmount())
  root = createRoot(host)
  render()
  click('Press play')
  expect(host.firstElementChild?.classList.contains('fb-arrive')).toBe(false)
})

it('bypasses the ready screen on links, reloads, and refreshes', () => {
  render(false)
  expect(host.querySelector('[data-testid="report-ready"]')).toBeNull()
  expect(renderReport).toHaveBeenLastCalledWith(false)
  expect(onArrive).not.toHaveBeenCalled()
})

it('does not open a video for an empty repository report', () => {
  act(() => root.render(
    <ReportArrival kind="repository" subject="octocat/empty" year={2025} reveal canPlayVideo={false} onArrive={onArrive}>
      {renderReport}
    </ReportArrival>,
  ))
  expect(host.querySelector('h1')?.textContent).toBe('Your Flashback is ready.')
  expect(host.querySelector('[data-testid="report-ready"]')?.getAttribute('data-kind')).toBe('repository')
  expect(host.querySelector('.wr-ready__copy')?.textContent).toBe('Your report is ready. Open it to explore the details.')
  expect(host.querySelectorAll('button')).toHaveLength(1)
  click('Press play')
  expect(renderReport).toHaveBeenLastCalledWith(false)
  expect(onArrive).toHaveBeenCalledOnce()
})
