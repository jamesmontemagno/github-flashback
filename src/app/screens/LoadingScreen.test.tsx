import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoadingScreen } from './LoadingScreen.tsx'
import type { CollectProgress } from '../../data/types.ts'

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

function renderWith(message: string): string {
  const progress: CollectProgress = { step: 'commits', label: 'Counting your commits...', done: 3, total: 11, message }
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

it('keeps the step heading clean and its supporting caption directly beneath it', () => {
  const progress: CollectProgress = { step: 'issues', label: 'Sorting through your issues...', done: 5, total: 11 }
  act(() => root.render(<LoadingScreen username="octocat" year={2026} progress={progress} onCancel={vi.fn()} />))
  const heading = host.querySelector('.wr-loading__label')
  expect(heading?.tagName).toBe('H2')
  expect(heading?.textContent).toBe('Sorting through your issues')
  expect(heading?.textContent).not.toMatch(/(?:\.{3}|…)\s*$/)
  expect(heading?.nextElementSibling?.classList.contains('wr-loading__caption')).toBe(true)
  expect(host.querySelector('#loading-title')?.textContent).toBe('Unwrapping your year')
})
