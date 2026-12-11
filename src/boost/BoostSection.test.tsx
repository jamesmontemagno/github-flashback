import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { BoostSection } from './BoostSection.tsx'
import { clearBoostToken, setBoostToken } from './tokenStore.ts'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
const navigate = vi.fn()

const render = (stats: WrappedStats, mode: 'live' | 'demo') =>
  renderToStaticMarkup(<BoostSection stats={stats} mode={mode} navigate={navigate} />)

/** Renders on the client, so the held token's login is read (the server snapshot never has one). */
const renderLive = (stats: WrappedStats, mode: 'live' | 'demo') => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(<BoostSection stats={stats} mode={mode} navigate={navigate} />))
  const html = host.innerHTML
  act(() => root.unmount())
  return html
}

afterEach(() => {
  clearBoostToken()
  navigate.mockReset()
})

describe('BoostSection', () => {
  it('invites a live public visitor to sign in, never to paste a token', () => {
    const html = render(sampleStats('heavy'), 'live')
    expect(html).toContain('id="section-boost"')
    expect(html).toContain('Want the exact numbers?')
    expect(html).toContain('Exact calendar and yearly totals')
    expect(html).toContain('See Boost in the demo')
    expect(html).not.toContain('type="password"')
    expect(html).not.toMatch(/personal access token|\bPAT\b/)
  })

  it('shows the exact numbers for a live Boost run, with provenance and a way back to public', () => {
    const stats = sampleStats('boost')
    const html = render(stats, 'live')
    expect(html).toContain('The exact numbers')
    expect(html).toMatch(/Signed in<\/span>/)
    expect(html).toContain('Private contributions')
    expect(html).toContain('1,840')
    expect(html).toContain('412,880')
    expect(html).toContain('268,340')
    expect(html).toContain(stats.boost?.biggestPr?.repo ?? 'missing')
    expect(html).toContain(`href="${stats.boost?.biggestPr?.url}"`)
    expect(html).toContain('Review outcomes')
    expect(html).toContain('Reactions received')
    expect(html).toContain('Copilot premium requests')
    expect(html).toContain('Exact')
    expect(html).not.toContain('type="password"')
  })

  it("hides the section when the signed-in visitor is looking at someone else's Flashback", () => {
    setBoostToken(TOKEN, { login: 'hubot' })
    expect(renderLive(sampleStats('heavy'), 'live')).toBe('')
    expect(renderLive(sampleStats('boost'), 'live')).toBe('')
    expect(renderLive(sampleStats('boost'), 'demo')).toContain('Sample Boost')
  })

  it('keeps the section for the signed-in owner, whatever the login casing', () => {
    const stats = sampleStats('boost')
    setBoostToken(TOKEN, { login: stats.username.toUpperCase() })
    expect(renderLive(stats, 'live')).toContain('The exact numbers')
  })

  it('labels the demo numbers as a sample', () => {
    const html = render(sampleStats('boost'), 'demo')
    expect(html).toContain('Sample Boost')
    expect(html).not.toMatch(/Signed in<\/span>/)
  })

  it('points a demo without Boost numbers at the Boost demo instead of showing a token field', () => {
    const html = render(sampleStats('heavy'), 'demo')
    expect(html).toContain('Want the exact numbers?')
    expect(html).toContain('href="#/demo?variant=boost"')
    expect(html).not.toContain('type="password"')
  })

  it('is honest when a sign-in came back with nothing extra', () => {
    const html = render({ ...sampleStats('boost'), boost: {} }, 'live')
    expect(html).toContain('did not return any extra numbers')
    expect(html).not.toContain('Private contributions')
  })

  it('shows n/a for a missing figure instead of inventing one', () => {
    const stats = sampleStats('boost')
    const html = render({ ...stats, boost: { ...stats.boost, reactionsReceived: undefined, linesAdded: undefined } }, 'live')
    expect(html).toContain('n/a')
    expect(html).toContain('Line counts need access to your pull requests')
  })

  it('only links the biggest pull request when it points at github.com over https', () => {
    const stats = sampleStats('boost')
    const biggestPr = { ...stats.boost!.biggestPr!, url: 'javascript:alert(1)' }
    const html = render({ ...stats, boost: { ...stats.boost, biggestPr } }, 'live')
    expect(html).toContain(biggestPr.title)
    expect(html).not.toContain('javascript:')
  })

  it('shows a scrubbed private pull request as plain text without a link or repo name', () => {
    const stats = sampleStats('boost')
    const biggestPr = {
      ...stats.boost!.biggestPr!,
      title: 'A pull request in a private repository',
      repo: '',
      url: '',
      isPrivate: true,
    }
    const html = render({ ...stats, boost: { ...stats.boost, biggestPr } }, 'live')
    expect(html).toContain('A pull request in a private repository')
    expect(html).toContain('Private repository')
    expect(html).not.toMatch(/<a [^>]*class="[^"]*wr-pr__title/)
    expect(html).not.toContain('octo-org')
  })

  it('shows the private contributions card when private contributions are included', () => {
    const stats = sampleStats('boost')
    const html = render({ ...stats, boost: { ...stats.boost, includesPrivate: true } }, 'live')
    expect(html).toContain('Private contributions')
    expect(html).not.toContain('Boost only counts public activity')
  })

  it('shows no private card, figure, or note of private work for a strictly public run', () => {
    const stats = sampleStats('boost')
    const { privateContributions: _dropped, ...rest } = stats.boost!
    const html = render({ ...stats, boost: { ...rest, includesPrivate: false, biggestPr: { ...stats.boost!.biggestPr!, isPrivate: false } } }, 'live')
    expect(html).not.toContain('Private contributions')
    expect(html).not.toContain('1,840')
    expect(html).not.toContain('Private repository')
    expect(html).toContain('using public data only')
    expect(html).toContain('Boost only counts public activity right now')
    expect(html).toMatch(/type="checkbox"/)
  })

  it('never renders a held token, in any mode', () => {
    setBoostToken(TOKEN)
    const variants: [WrappedStats, 'live' | 'demo'][] = [
      [sampleStats('heavy'), 'live'],
      [sampleStats('boost'), 'live'],
      [sampleStats('boost'), 'demo'],
      [sampleStats('heavy'), 'demo'],
    ]
    for (const [stats, mode] of variants) expect(render(stats, mode)).not.toContain(TOKEN)
  })
})
