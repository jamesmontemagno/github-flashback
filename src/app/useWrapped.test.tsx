// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { RunParams } from './wrappedStore.ts'
import { hasRefresh, profileRefreshKey, requestRefresh } from './refreshIntent.ts'
import { setFastPref } from './speedPref.ts'

const runs: RunParams[] = []
vi.mock('./pipeline.ts', () => ({
  runPipeline: (params: RunParams) => {
    runs.push(params)
    return new Promise(() => undefined)
  },
}))

const { useWrapped } = await import('./useWrapped.ts')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe({ username }: { username: string }) {
  useWrapped(username, 2025)
  return null
}

it('skips saved copies when the landing pop-up asked for a refresh, only for that report', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  requestRefresh(profileRefreshKey('Mona', 2025))
  act(() => root.render(<Probe username="hubot" />))
  act(() => root.render(<Probe username="mona" />))
  expect(runs.map((run) => [run.username, run.refresh === true])).toEqual([
    ['hubot', false],
    ['mona', true],
  ])
  expect(hasRefresh(profileRefreshKey('mona', 2025))).toBe(false)
  act(() => root.unmount())
})

it('reads the commit-count speed when a lookup starts, so changing it mid-lookup does not start another', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const before = runs.length
  act(() => root.render(<Probe username="nobody-here" />))
  // The not-found screen offers the same Exact or Fast choice next to the username being corrected.
  act(() => setFastPref(false))
  expect(runs.slice(before).map((run) => [run.username, run.fast === true])).toEqual([['nobody-here', true]])
  act(() => root.render(<Probe username="somebody" />))
  expect(runs.slice(before).map((run) => [run.username, run.fast === true])).toEqual([
    ['nobody-here', true],
    ['somebody', false],
  ])
  act(() => root.unmount())
  window.localStorage.clear()
})
