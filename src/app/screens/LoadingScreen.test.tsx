import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

describe('a long exact commit count', () => {
  const counting: CommitSearchProgress = { checked: 200, totalMatches: 6604, distinct: 90, state: 'counting', estimate: 3100, pagesLeft: 30, etaSeconds: 200, skipSeconds: 120 }
  const mount = (commitSearch: CommitSearchProgress | undefined, onSkip?: () => void) => {
    const progress: CollectProgress = { step: 'commits', label: 'Counting your commits...', done: 3, total: 11, commitSearch }
    act(() => root.render(<LoadingScreen username="octocat" year={2026} progress={progress} onCancel={vi.fn()} onSkip={onSkip} />))
  }
  const prompt = () => host.querySelector('.wr-count-offer')

  it('shows the time left overall, and offers to skip with the time the exact count alone still needs', () => {
    mount(counting, vi.fn())
    expect(host.querySelector('.wr-progress__meta')?.textContent).toMatch(/about 3 minutes left$/)
    expect(prompt()?.textContent).toContain('This profile has a lot of commits')
    expect(prompt()?.textContent).toContain('About 2 minutes left to count each one exactly. Skip to see an estimate now (about 3,100 commits).')
    expect(host.querySelector('.wr-progress__commits')?.textContent).toBe('Checked 200 of 6,604 matches · 90 distinct commits found so far')
  })

  it('calls onSkip once, then waits quietly for the estimate', () => {
    const onSkip = vi.fn()
    mount(counting, onSkip)
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Skip the exact count'))
    expect(button).toBeDefined()
    const status = prompt()?.querySelector('[role="status"]')
    expect(status?.textContent).toBe('')
    button?.focus()
    act(() => button?.click())
    act(() => button?.click())
    expect(onSkip).toHaveBeenCalledOnce()
    // The confirmation lands in the live region that was already there, and the button keeps keyboard focus.
    expect(prompt()?.querySelector('[role="status"]')).toBe(status)
    expect(status?.textContent).toBe('Wrapping up with an estimate…')
    expect(button?.disabled).toBe(false)
    expect(button?.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(button)
  })

  it.each([
    ['skipping would save little, however long the other searches take', { ...counting, skipSeconds: 30 }],
    ['the paging plan is still unknown', { ...counting, etaSeconds: null, skipSeconds: undefined }],
    ['no commit pages are left to read', { ...counting, pagesLeft: 0, skipSeconds: 0 }],
  ])('does not offer to skip when %s', (_, search) => {
    mount(search, vi.fn())
    expect(prompt()).toBeNull()
  })

  it('still offers to skip after the profile count is done, while Copilot commit pages remain', () => {
    mount({ ...counting, state: 'complete', estimate: undefined, pagesLeft: 9, etaSeconds: 70, skipSeconds: 70 }, vi.fn())
    expect(prompt()?.textContent).toContain('About a minute left to count each one exactly. Skip to see an estimate now.')
  })

  it('does not offer to skip without a handler, and hides the time left when short', () => {
    mount(counting)
    expect(prompt()).toBeNull()
    mount({ ...counting, etaSeconds: 12 }, vi.fn())
    expect(host.querySelector('.wr-progress__meta')?.textContent).not.toMatch(/left/)
  })

  it('describes a skipped count as an estimate', () => {
    mount({ checked: 400, totalMatches: 6604, distinct: 190, state: 'estimated', estimate: 3100 }, vi.fn())
    expect(host.querySelector('.wr-progress__commits')?.textContent).toBe('Estimated about 3,100 commits · 400 matches checked')
  })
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
