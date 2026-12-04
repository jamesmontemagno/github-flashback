import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { BoostSection } from './BoostSection.tsx'
import { TokenPanel } from './TokenPanel.tsx'
import { clearBoostToken, getBoostToken, getIncludePrivate, markBoostUnlock, peekBoostUnlock, setBoostToken, takeBoostUnlock } from './tokenStore.ts'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
const navigate = vi.fn()

const render = (stats: WrappedStats, mode: 'live' | 'demo') =>
  renderToStaticMarkup(<BoostSection stats={stats} mode={mode} navigate={navigate} />)

afterEach(() => {
  clearBoostToken()
  takeBoostUnlock()
  navigate.mockReset()
})

describe('BoostSection', () => {
  it('invites a live public visitor to add a token, with the entry form right there', () => {
    const html = render(sampleStats('heavy'), 'live')
    expect(html).toContain('id="section-boost"')
    expect(html).toContain('Want the exact numbers?')
    expect(html).toContain('Add a personal access token (PAT) to unlock more stats.')
    expect(html).toContain('Exact calendar and yearly totals')
    expect(html).toContain('type="password"')
    expect(html).toMatch(/autocomplete="off"/i)
    expect(html).not.toContain('Forget token &amp; switch back')
  })

  it('shows the exact numbers for a live Boost run, with provenance and a way back to public', () => {
    const stats = sampleStats('boost')
    const html = render(stats, 'live')
    expect(html).toContain('The exact numbers.')
    expect(html).toMatch(/Boost on<\/span>/)
    expect(html).toContain('Forget token &amp; switch back to public')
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

  it('labels the demo numbers as a sample and offers to try with a real token', () => {
    const html = render(sampleStats('boost'), 'demo')
    expect(html).toContain('Sample Boost')
    expect(html).toContain('Try it with my token')
    expect(html).not.toContain('Forget token')
    expect(html).not.toMatch(/Boost on<\/span>/)
  })

  it('points a demo without Boost numbers at the Boost demo instead of showing a token field', () => {
    const html = render(sampleStats('heavy'), 'demo')
    expect(html).toContain('Want the exact numbers?')
    expect(html).toContain('href="#/demo?variant=boost"')
    expect(html).not.toContain('type="password"')
  })

  it('is honest when a token came back with nothing extra', () => {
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

  it('shows no private card, figure or note of private work for a strictly public run', () => {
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

describe('TokenPanel', () => {
  let root: Root | null = null
  afterEach(() => {
    if (root) act(() => root!.unmount())
    root = null
    document.body.innerHTML = ''
  })

  function mount(onSaved?: () => void) {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(<TokenPanel {...(onSaved ? { onSaved } : {})} />))
    return host
  }

  const type = (input: HTMLInputElement, text: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const submit = (host: HTMLElement) =>
    act(() => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

  it('hands a valid token to the memory-only store, then clears the field and never echoes it', () => {
    const onSaved = vi.fn()
    const host = mount(onSaved)
    const input = host.querySelector<HTMLInputElement>('input')!
    expect(input.type).toBe('password')
    type(input, TOKEN)
    submit(host)
    expect(getBoostToken()).toBe(TOKEN)
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(input.value).toBe('')
    expect(host.innerHTML).not.toContain(TOKEN)
    expect(host.textContent).toContain('A token is active in this tab.')
  })

  it('explains the extra stats and the permission tradeoff before adding a PAT', () => {
    const host = mount()
    expect(host.textContent).toContain('personal access token (PAT)')
    expect(host.textContent).toContain('exact contribution calendar')
    expect(host.textContent).toContain('eligible Copilot usage')
    expect(host.textContent).toContain('Private contributions stay off unless you opt in below.')
    expect(host.textContent).toContain('classic repo scope can grant write access')
    expect(host.textContent).toContain('Create a PAT: permissions and setup links')
  })

  it('rejects something that is not token-shaped without storing it or repeating it back', () => {
    const host = mount()
    const input = host.querySelector<HTMLInputElement>('input')!
    const junk = 'my password is hunter2 hunter2'
    type(input, junk)
    submit(host)
    expect(getBoostToken()).toBeNull()
    expect(host.textContent).toContain('does not look like a GitHub token')
    expect(host.textContent).not.toContain('hunter2')
  })

  it('forgets the token on request', () => {
    setBoostToken(TOKEN)
    const host = mount()
    const forget = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Forget token')!
    act(() => forget.click())
    expect(getBoostToken()).toBeNull()
    expect(host.textContent).not.toContain('A token is active')
  })

  it('toggles visibility without changing the value', () => {
    const host = mount()
    const input = host.querySelector<HTMLInputElement>('input')!
    type(input, TOKEN)
    const eye = host.querySelector<HTMLButtonElement>('.wr-token__eye')!
    act(() => eye.click())
    expect(input.type).toBe('text')
    expect(eye.getAttribute('aria-pressed')).toBe('true')
    act(() => eye.click())
    expect(input.type).toBe('password')
    expect(input.value).toBe(TOKEN)
  })

  describe('include private contributions', () => {
    const toggle = (host: HTMLElement) => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!

    it('is off by default, explains itself honestly, and saving without touching it stays public', () => {
      const host = mount()
      expect(toggle(host).checked).toBe(false)
      expect(host.textContent).toContain('Include private contributions')
      expect(host.textContent).toContain('Off (default)')
      expect(host.textContent).toContain('Include private contributions on my profile')
      expect(host.textContent).toContain('which GitHub applies to your public profile too')
      type(host.querySelector<HTMLInputElement>('input')!, TOKEN)
      submit(host)
      expect(getBoostToken()).toBe(TOKEN)
      expect(getIncludePrivate()).toBe(false)
    })

    it('carries a choice made before saving into the token session, never into storage', () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const host = mount()
      act(() => toggle(host).click())
      expect(toggle(host).checked).toBe(true)
      type(host.querySelector<HTMLInputElement>('input')!, TOKEN)
      submit(host)
      expect(getIncludePrivate()).toBe(true)
      expect(setItem).not.toHaveBeenCalled()
      setItem.mockRestore()
    })

    it('can be flipped while a token is held, and goes back to off with the token', () => {
      setBoostToken(TOKEN)
      const host = mount()
      act(() => toggle(host).click())
      expect(getIncludePrivate()).toBe(true)
      act(() => toggle(host).click())
      expect(getIncludePrivate()).toBe(false)
      act(() => toggle(host).click())
      const forget = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Forget token')!
      act(() => forget.click())
      expect(getIncludePrivate()).toBe(false)
      expect(toggle(host).checked).toBe(false)
    })

    it('never suggests the Copilot Requests permission', () => {
      const host = mount()
      expect(host.textContent).not.toMatch(/Copilot Requests/i)
      expect(host.innerHTML).not.toMatch(/Copilot Requests/i)
    })
  })
})

describe('unlock hand-off', () => {
  it('survives a render and is only consumed when taken', () => {
    markBoostUnlock()
    render(sampleStats('boost'), 'live')
    expect(peekBoostUnlock()).toBe(true)
  })
})
