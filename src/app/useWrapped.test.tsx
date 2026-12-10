// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import type { RunParams } from './wrappedStore.ts'
import { hasRefresh, profileRefreshKey, requestRefresh } from './refreshIntent.ts'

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
