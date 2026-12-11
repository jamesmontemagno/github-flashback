import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ChapterProgress, DashboardHeader } from './Header.tsx'
import { progressChapters } from './chapters.ts'
import { sampleStats } from '../../stats/sample.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('starts on the busiest reported month and lets the keyboard inspect quiet months without claiming future activity', () => {
  const stats = sampleStats('heavy', 2025)
  stats.through = '2025-03-15'
  stats.isPartialYear = true
  stats.calendar.source = 'search-fallback'
  stats.calendar.byMonth = [2, 11, 0, 25, 0, 0, 0, 0, 0, 0, 0, 0]
  act(() => root.render(<DashboardHeader stats={stats} mode="live" navigate={vi.fn()} />))
  const months = host.querySelectorAll<HTMLButtonElement>('[role="radio"]')
  expect(months).toHaveLength(3)
  expect(months[1]?.getAttribute('aria-checked')).toBe('true')
  expect(months[1]?.getAttribute('aria-label')).toBe('February: about 11 contributions')
  act(() => months[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(months[2]?.getAttribute('aria-checked')).toBe('true')
  expect(host.querySelector('figcaption')?.textContent).toContain('≈0 contributions')
  expect(document.activeElement).toBe(months[2])
  stats.totals.contributions = { provenance: 'unavailable', value: 0 }
  act(() => root.render(<DashboardHeader stats={stats} mode="live" navigate={vi.fn()} />))
  expect(host.querySelector('figure')).toBeNull()
})

it('marks the active chapter and keeps the selected segment labelled', () => {
  act(() => root.render(<ChapterProgress current={2} onChange={vi.fn()} />))
  const buttons = host.querySelectorAll('button')
  expect(buttons).toHaveLength(progressChapters.length)
  expect(buttons[2]?.getAttribute('aria-current')).toBe('step')
  expect(buttons[2]?.getAttribute('aria-label')).toBe('Show Work chapter')
  expect(buttons[2]?.getAttribute('aria-controls')).toBe('wrapped-carousel-slide')
})

it('shows a one-word text label on every chapter segment', () => {
  act(() => root.render(<ChapterProgress current={0} onChange={vi.fn()} />))
  const labels = [...host.querySelectorAll('.wr-chapter-progress__label')].map((el) => el.textContent)
  expect(labels).toEqual(['Overview', 'Activity', 'Work', 'AI', 'Persona', 'Video', 'Share'])
})

it('moves selection and focus with the chapter arrow keys', () => {
  const onChange = vi.fn()
  act(() => root.render(<ChapterProgress current={1} onChange={onChange} />))
  const buttons = host.querySelectorAll<HTMLButtonElement>('button')
  act(() => buttons[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(onChange).toHaveBeenCalledWith(2)
  expect(document.activeElement).toBe(buttons[2])

  act(() => buttons[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })))
  expect(onChange).toHaveBeenLastCalledWith(progressChapters.length - 1)
  expect(document.activeElement).toBe(buttons[progressChapters.length - 1])
})
