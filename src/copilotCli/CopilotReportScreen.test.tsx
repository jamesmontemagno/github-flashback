// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildExampleExport } from './fixture.ts'
import { getCopilotCliState, loadCopilotCliText, resetCopilotCliStore } from './store.ts'
import CopilotReportScreen from './CopilotReportScreen.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  resetCopilotCliStore()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media === '(prefers-reduced-motion: reduce)',
    media,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('scrollBy', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const click = (label: string) =>
  act(() => {
    const button = [...host.querySelectorAll('button')].find((item) => item.textContent === label || item.getAttribute('aria-label') === label)
    expect(button, label).toBeTruthy()
    button!.click()
  })

const chapters = () => [...host.querySelectorAll('.wr-chapter-progress__label')].map((item) => item.textContent)

it('opens a loaded export as a chaptered report after the ready screen', () => {
  loadCopilotCliText(JSON.stringify(buildExampleExport(2025)))
  const onArrive = vi.fn()
  act(() => root.render(<CopilotReportScreen year={2025} navigate={vi.fn()} reveal onArrive={onArrive} />))
  expect(host.querySelector('h1')?.textContent).toBe('Your Flashback is ready.')

  click('Press play')
  expect(onArrive).toHaveBeenCalledOnce()
  expect(host.querySelector('h1')?.textContent).toBe('Your Copilot usage, 2025 Flashback')
  expect(chapters()).toEqual(['Overview', 'Rhythm', 'Models', 'Teamwork', 'Persona'])
  expect(host.querySelector('#section-ai-numbers [aria-label="Copilot statistics"]')).not.toBeNull()
  expect(host.querySelector('#section-ai-teamwork')?.textContent).toContain('Teamwork')
  click('Show Teamwork chapter')
  expect(document.activeElement?.id).toBe('ai-chapters-3')
  expect(host.querySelector('#section-ai-numbers')).not.toBeNull()
  expect(host.querySelector('#section-ai-teamwork')?.textContent).toContain('Teamwork')
  expect(host.querySelector('#ai-more-title')?.textContent).toBe('Flash back on more')
})

it('offers the import again when nothing is loaded in this tab', () => {
  act(() => root.render(<CopilotReportScreen year={2025} navigate={vi.fn()} />))
  expect(host.querySelector('h1')?.textContent).toBe('Add your AI usage to see this report')
  expect(host.querySelector('.wr-cli-intake')).not.toBeNull()
})

it('follows the year of the export that is loaded', () => {
  loadCopilotCliText(JSON.stringify(buildExampleExport(2025)))
  const navigate = vi.fn()
  act(() => root.render(<CopilotReportScreen year={2024} navigate={navigate} />))
  expect(navigate).toHaveBeenCalledWith({ name: 'copilotReport', year: 2025 }, { replace: true })
})

it('shows the made-up example on the demo route without importing it', () => {
  const navigate = vi.fn()
  act(() => root.render(<CopilotReportScreen year={2024} demo navigate={navigate} />))
  expect(host.querySelector('h1')?.textContent).toBe('Your Copilot usage, 2024 Flashback')
  expect(host.querySelector('.rp-facts')?.textContent).toContain('Example · made-up data')
  expect(getCopilotCliState().usage).toBeNull()
  expect(host.textContent).not.toContain('Forget my usage')
  click('Use my own file')
  expect(navigate).toHaveBeenCalledWith({ name: 'copilot', year: 2024 })
})
