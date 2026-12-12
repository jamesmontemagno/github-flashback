import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoadingScreen } from './LoadingScreen.tsx'
import type { CollectProgress, CommitSearchProgress } from '../../data/types.ts'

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

function renderWith(message: string, commitSearch?: CommitSearchProgress): string {
  const progress: CollectProgress = { step: 'commits', label: 'Counting your commits...', done: 3, total: 11, message, commitSearch }
  act(() => root.render(<LoadingScreen username="octocat" year={2026} progress={progress} onCancel={vi.fn()} />))
  return host.querySelector('.wr-wait strong')?.textContent ?? ''
}

it('stays quiet for routine short search pacing', () => {
  expect(renderWith('Pacing GitHub requests... 2s')).toBe('')
})

it('explains long pacing pauses', () => {
  expect(renderWith('Pacing GitHub requests... 25s')).toBe('Taking it slow to stay within GitHub’s limits')
})

it('always shows real rate limits', () => {
  expect(renderWith('GitHub asked us to slow down... 3s')).toBe('GitHub asked us to slow down')
})

it('updates commit counts alongside a wait without moving the report-wide progress bar', () => {
  const search = { checked: 100, totalMatches: null, distinct: 98, state: 'counting' } as const
  renderWith('', search)
  const line = host.querySelector('.wr-progress__commits')
  const bar = host.querySelector('[role="progressbar"]')
  const percent = bar?.getAttribute('aria-valuenow')
  expect(line?.textContent).toBe('Checked 100 matches · 98 distinct commits found so far')
  expect(renderWith('GitHub asked us to slow down... 3s', { ...search, checked: 300, totalMatches: 904, distinct: 261 }))
    .toBe('GitHub asked us to slow down')
  expect(line?.textContent).toBe('Checked 300 of 904 matches · 261 distinct commits found so far')
  expect(bar?.getAttribute('aria-valuenow')).toBe(percent)
  renderWith('', { ...search, distinct: 261, state: 'partial' })
  expect(line?.textContent).toBe('Commit search incomplete · at least 261 distinct commits found')
  renderWith('', { checked: 0, distinct: 0, totalMatches: null, state: 'unavailable' })
  expect(line?.textContent).toBe('Commit count unavailable')
})

it('keeps the step heading clean and its supporting caption directly beneath it', () => {
  const progress: CollectProgress = { step: 'issues', label: 'Sorting through your issues...', done: 5, total: 11 }
  act(() => root.render(<LoadingScreen username="octocat" year={2026} progress={progress} onCancel={vi.fn()} />))
  const heading = host.querySelector('.wr-loading__label')
  expect(heading?.tagName).toBe('H2')
  expect(heading?.textContent).toBe('Sorting through your issues')
  expect(heading?.textContent).not.toMatch(/(?:\.{3}|…)\s*$/)
  expect(heading?.nextElementSibling?.classList.contains('wr-loading__caption')).toBe(true)
  expect(host.querySelector('#loading-title')?.textContent).toBe('Rewinding your year')
})
