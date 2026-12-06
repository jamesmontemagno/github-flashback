import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { resetActivityCountsForTests } from '../../stats/activityApi.ts'
import { SiteFooter } from './SiteChrome.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host.remove()
  setAuthConfigForTests(null)
  resetActivityCountsForTests()
  vi.unstubAllGlobals()
})

describe('SiteFooter activity badge', () => {
  it('shows the current page total in a quiet, formatted badge', async () => {
    host = document.createElement('div')
    document.body.append(host)
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ wrapped: 1204, compare: 8, repo: 2, shared: 3 }), { status: 200 })),
    )
    root = createRoot(host)
    await act(async () => {
      root!.render(<SiteFooter route={{ name: 'compare', year: 2026 }} />)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(host.querySelector('.wr-footer__count')?.textContent).toBe('8 comparisons completed')
  })

  it('does not request or show activity totals on a demo route', async () => {
    host = document.createElement('div')
    document.body.append(host)
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    root = createRoot(host)
    await act(async () => {
      root!.render(<SiteFooter route={{ name: 'compare', year: 2026, demo: true }} />)
    })

    expect(fetch).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-footer__count')).toBeNull()
  })
})
