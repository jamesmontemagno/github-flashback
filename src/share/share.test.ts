import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicSite } from '../brand/site.ts'
import { compareDeepLink } from '../compare/url.ts'
import { repoLink } from '../repo/copy.ts'
import { demoRepoStats } from '../repo/demo.ts'
import { deepLinkFor } from './link.ts'
import { buildNetworkIntent, graphemes, measure, networkIds, normalizeInstance } from './intents.ts'
import { clear, getPrepared, setPrepared, subscribe, urlFor, videoKey } from './exportStore.ts'
import { copyImage, detectCaps, nativeShare, pickStrategy, runPrimaryShare } from './flow.ts'
import type { NavLike } from './flow.ts'

const URL_ = deepLinkFor({ username: 'octocat', year: 2026 })
const TEXT = `My #GitHubFlashback 2026: 1,234 commits, 56 PRs, and my busiest day on March 3. Get yours: ${URL_}`
const decode = (href: string, key: string) => new URL(href).searchParams.get(key)

describe('public destinations', () => {
  it('shares the selected report and year at the root, independent of the browser location', () => {
    expect(URL_).toBe('https://githubflashback.com/#/u/octocat?year=2026')
    expect(repoLink(demoRepoStats(2024))).toBe('https://githubflashback.com/#/repo/octocat/Hello-World?year=2024')
    expect(compareDeepLink('mona', 'hubot', 2025, true)).toBe('https://githubflashback.com/#/compare/mona/hubot?year=2025&demo=1')
  })

  it('normalizes deployment overrides for both links and printed addresses', () => {
    expect(publicSite(' https://EXAMPLE.org/demo/// ')).toEqual({ siteUrl: 'https://example.org/demo/', siteLabel: 'example.org/demo' })
    expect(publicSite('https://githubflashback.com').siteLabel).toBe('GitHubFlashback.com')
    expect(() => publicSite('https://example.org/?year=2024')).toThrow('VITE_SITE_URL')
    expect(() => publicSite('https://example.org/#/demo')).toThrow('VITE_SITE_URL')
  })
})

describe('buildNetworkIntent', () => {
  it('builds each network URL with encoded params', () => {
    const x = buildNetworkIntent('x', { text: TEXT, url: URL_ })
    expect(x.href?.startsWith('https://x.com/intent/post?')).toBe(true)
    expect(decode(x.href as string, 'url')).toBe(URL_)
    expect(decode(x.href as string, 'text')).toBe('My #GitHubFlashback 2026: 1,234 commits, 56 PRs, and my busiest day on March 3. Get yours:')
    expect(x.href).toContain('%23GitHubFlashback')

    const li = buildNetworkIntent('linkedin', { text: TEXT, url: URL_ })
    expect(li.href).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(URL_)}`)

    const bs = buildNetworkIntent('bluesky', { text: TEXT, url: URL_ })
    expect(bs.href?.startsWith('https://bsky.app/intent/compose?text=')).toBe(true)
    expect(decode(bs.href as string, 'text')).toBe(TEXT)

    const th = buildNetworkIntent('threads', { text: TEXT, url: URL_ })
    expect(decode(th.href as string, 'text')).toBe(TEXT)

    const ma = buildNetworkIntent('mastodon', { text: TEXT, url: URL_, instance: 'Mastodon.Social' })
    expect(ma.href?.startsWith('https://mastodon.social/share?text=')).toBe(true)
  })

  it('has no Mastodon href without a valid instance', () => {
    expect(buildNetworkIntent('mastodon', { text: TEXT, url: URL_ }).href).toBeNull()
    expect(buildNetworkIntent('mastodon', { text: TEXT, url: URL_, instance: 'https://evil.example/x' }).href).toBeNull()
  })

  it('only ever carries the given text and link', () => {
    for (const n of networkIds) {
      const intent = buildNetworkIntent(n, { text: TEXT, url: URL_, instance: 'mastodon.social' })
      const params = [...new URL(intent.href as string).searchParams.keys()]
      expect(params.every((p) => p === 'text' || p === 'url')).toBe(true)
      const decoded = decodeURIComponent((intent.href as string).split('?')[1] ?? '')
      expect(decoded).not.toContain('octocat?year=2026&')
    }
  })

  it('appends the link when the text lacks it', () => {
    const bs = buildNetworkIntent('bluesky', { text: 'Hello', url: URL_ })
    expect(decode(bs.href as string, 'text')).toBe(`Hello ${URL_}`)
  })

  it('shortens long text without cutting the link, a hashtag, or an emoji', () => {
    const long = `My #GitHubFlashback 2026 ${'🚀 shipping #everything '.repeat(30)}Get yours: ${URL_}`
    for (const n of ['x', 'bluesky', 'threads', 'mastodon'] as const) {
      const intent = buildNetworkIntent(n, { text: long, url: URL_, instance: 'mastodon.social' })
      expect(intent.truncated).toBe(true)
      expect(intent.length).toBeLessThanOrEqual(intent.limit as number)
      expect(intent.text.endsWith(URL_)).toBe(true)
      expect(intent.text).toContain('…')
      // No lone surrogates, and the cut never lands inside a word like "#everyth".
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(intent.text)).toBe(false)
      const words = intent.text.replace(URL_, '').replace('…', '').trim().split(/\s+/)
      expect(words.every((w) => ['My', '#GitHubFlashback', '2026', '🚀', 'shipping', '#everything'].includes(w))).toBe(true)
    }
  })

  it('splits only on grapheme boundaries (ZWJ emoji, flags)', () => {
    const family = '👨‍👩‍👧‍👦'
    const text = `${family.repeat(200)} ${URL_}`
    const intent = buildNetworkIntent('bluesky', { text, url: URL_ })
    expect(intent.length).toBeLessThanOrEqual(300)
    const body = intent.text.replace(URL_, '').replace('…', '').trim()
    expect(graphemes(body).every((g) => g === family)).toBe(true)
  })

  it.each(['x', 'bluesky', 'threads'] as const)('keeps the whole homepage call to action when %s shortens the highlights', (network) => {
    const url = 'https://githubflashback.com'
    const intent = buildNetworkIntent(network, { text: '1,234 commits. '.repeat(60), url, urlLead: 'Get yours at' })
    expect(intent.truncated).toBe(true)
    expect(intent.length).toBeLessThanOrEqual(intent.limit!)
    const params = new URL(intent.href!).searchParams
    const post = [params.get('text'), params.get('url')].filter(Boolean).join(' ')
    expect(post).toMatch(/^1,234 commits.*Get yours at https:\/\/githubflashback\.com$/)
  })

  it('counts links as 23 and astral characters as 2 for X', () => {
    expect(measure('x', `hi ${URL_}`)).toBe(3 + 23)
    expect(measure('x', '😀')).toBe(2)
    expect(measure('x', '日本')).toBe(4)
    expect(measure('bluesky', '😀日本')).toBe(3)
    const exactly280 = `${'a'.repeat(256)} ${URL_}`
    expect(measure('x', exactly280)).toBe(280)
    expect(buildNetworkIntent('x', { text: exactly280, url: URL_ }).truncated).toBe(false)
    expect(buildNetworkIntent('x', { text: `a${exactly280}`, url: URL_ }).truncated).toBe(true)
  })

  it('leaves default share text intact on every network', () => {
    for (const n of networkIds) expect(buildNetworkIntent(n, { text: TEXT, url: URL_, instance: 'mastodon.social' }).truncated).toBe(false)
  })
})

describe('normalizeInstance', () => {
  it('accepts bare hostnames', () => {
    expect(normalizeInstance(' Mastodon.Social ')).toBe('mastodon.social')
    expect(normalizeInstance('hachyderm.io')).toBe('hachyderm.io')
    expect(normalizeInstance('social.example-site.co.uk')).toBe('social.example-site.co.uk')
  })
  it('rejects schemes, paths, ports, users, and spaces', () => {
    for (const bad of ['', 'localhost', 'https://mastodon.social', 'mastodon.social/@me', 'mastodon.social:443', '@me@mastodon.social', 'mast odon.social', 'a..b.com', '-a.com', 'a.com-', 'exa_mple.com', 'méxico.mx', 'javascript:alert(1)', 'a.b.1']) {
      expect(normalizeInstance(bad), bad).toBeNull()
    }
  })
})

describe('exportStore', () => {
  afterEach(() => clear())
  const entry = (name: string) => ({ blob: new Blob(['x'], { type: 'video/mp4' }), fileName: name, aspect: 'vertical' as const })

  it('keys by user, year, and aspect, and notifies subscribers', () => {
    const fn = vi.fn()
    const off = subscribe(fn)
    const key = videoKey('OctoCat', 2026, 'vertical')
    expect(key).toBe('octocat:2026:vertical')
    expect(getPrepared(key)).toBeUndefined()
    setPrepared(key, entry('a.mp4'))
    expect(getPrepared(key)?.fileName).toBe('a.mp4')
    expect(fn).toHaveBeenCalledTimes(1)
    off()
    clear(key)
    expect(getPrepared(key)).toBeUndefined()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('revokes object URLs when replaced or cleared', () => {
    const create = vi.fn(() => 'blob:one')
    const revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    setPrepared('k', entry('a.mp4'))
    expect(urlFor('k')).toBe('blob:one')
    expect(urlFor('k')).toBe('blob:one')
    expect(create).toHaveBeenCalledTimes(1)
    setPrepared('k', entry('b.mp4'))
    expect(revoke).toHaveBeenCalledWith('blob:one')
    urlFor('k')
    clear()
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(urlFor('k')).toBeUndefined()
    vi.unstubAllGlobals()
  })
})

const png = () => new File([new Blob(['png'], { type: 'image/png' })], 'c.png', { type: 'image/png' })
class FakeItem {
  items: Record<string, unknown>
  constructor(items: Record<string, unknown>) {
    this.items = items
  }
}
const err = (name: string) => Object.assign(new Error(name), { name })

function makeNav(opts: { file?: boolean; share?: boolean; clipboard?: boolean; shareError?: string }) {
  const share = vi.fn(async () => {
    if (opts.shareError) throw err(opts.shareError)
  })
  const write = vi.fn(async () => undefined)
  const nav: NavLike = {
    ...(opts.share || opts.file ? { share, canShare: (d: { files?: File[] }) => Boolean(opts.file && d.files?.length) } : {}),
    ...(opts.clipboard ? { clipboard: { write } } : {}),
  }
  return { nav, share, write }
}
const Item = FakeItem as unknown as new (i: Record<string, Blob | Promise<Blob>>) => unknown

describe('capability matrix', () => {
  it('picks a strategy per capability combination', () => {
    expect(pickStrategy(detectCaps(png(), makeNav({ file: true, clipboard: true }).nav, Item))).toBe('native-files')
    expect(pickStrategy(detectCaps(png(), makeNav({ share: true }).nav, Item))).toBe('native-text')
    expect(pickStrategy(detectCaps(png(), makeNav({ share: true, clipboard: true }).nav, Item))).toBe('copy-and-compose')
    expect(pickStrategy(detectCaps(png(), makeNav({}).nav, undefined))).toBe('copy-and-compose')
  })
})

describe('nativeShare', () => {
  it('maps AbortError to cancelled and NotAllowedError to blocked', async () => {
    expect(await nativeShare({ text: 'x' }, makeNav({ share: true }).nav)).toEqual({ status: 'shared' })
    expect(await nativeShare({ text: 'x' }, makeNav({ share: true, shareError: 'AbortError' }).nav)).toEqual({ status: 'cancelled' })
    const blocked = await nativeShare({ text: 'x' }, makeNav({ share: true, shareError: 'NotAllowedError' }).nav)
    expect(blocked).toMatchObject({ status: 'failed', reason: 'blocked' })
    const other = await nativeShare({ text: 'x' }, makeNav({ share: true, shareError: 'DataError' }).nav)
    expect(other).toMatchObject({ status: 'failed', reason: 'error' })
  })
})

describe('copyImage', () => {
  it('passes the promise to ClipboardItem and reports failure', async () => {
    const { nav, write } = makeNav({ clipboard: true })
    const p = Promise.resolve(new Blob(['x']))
    expect(await copyImage(p, nav, Item)).toBe(true)
    const item = (write.mock.calls[0] as unknown as [FakeItem[]])[0][0] as FakeItem
    expect(item.items['image/png']).toBe(p)
    write.mockRejectedValueOnce(err('NotAllowedError'))
    expect(await copyImage(p, nav, Item)).toBe(false)
    expect(await copyImage(p, makeNav({}).nav, Item)).toBe(false)
  })
})

describe('runPrimaryShare', () => {
  const base = () => ({ blob: Promise.resolve(new Blob(['png'])), fileName: 'card.png', text: 'hello', url: 'https://x.test/', title: 'T', composeLabel: 'X', compose: vi.fn() })

  it('shares a PNG file when file sharing is supported', async () => {
    const { nav, share } = makeNav({ file: true, clipboard: true })
    const deps = base()
    const res = await runPrimaryShare({ ...deps, nav, clipboardItem: Item })
    expect(res.outcome).toBe('shared')
    const arg = (share.mock.calls[0] as unknown as [{ files: File[]; text: string; url: string; title: string }])[0]
    expect(arg.files[0]?.type).toBe('image/png')
    expect(arg.files[0]?.name).toBe('card.png')
    expect(arg).toMatchObject({ text: 'hello', url: 'https://x.test/', title: 'T' })
    expect(deps.compose).not.toHaveBeenCalled()
  })

  it('treats user cancel as a non-error with no fallback', async () => {
    const { nav } = makeNav({ file: true, clipboard: true, shareError: 'AbortError' })
    const deps = base()
    const res = await runPrimaryShare({ ...deps, nav, clipboardItem: Item })
    expect(res).toMatchObject({ outcome: 'cancelled', message: '' })
    expect(deps.compose).not.toHaveBeenCalled()
  })

  it('falls through to copy + composer after NotAllowedError', async () => {
    const { nav, write } = makeNav({ file: true, clipboard: true, shareError: 'NotAllowedError' })
    const deps = base()
    const res = await runPrimaryShare({ ...deps, nav, clipboardItem: Item })
    expect(res.outcome).toBe('composer')
    expect(res.imageCopied).toBe(true)
    expect(res.message).toContain('blocked')
    expect(deps.compose).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('copies the image then opens the composer without file share', async () => {
    const { nav, write } = makeNav({ share: true, clipboard: true })
    const deps = base()
    const res = await runPrimaryShare({ ...deps, nav, clipboardItem: Item })
    expect(res).toMatchObject({ outcome: 'composer', imageCopied: true })
    expect(res.message).toContain('Paste')
    expect(write).toHaveBeenCalled()
    expect(deps.compose).toHaveBeenCalled()
  })

  it('uses text share when there is no image clipboard', async () => {
    const { nav, share } = makeNav({ share: true })
    const res = await runPrimaryShare({ ...base(), nav, clipboardItem: undefined })
    expect(res.outcome).toBe('text-shared')
    expect((share.mock.calls[0] as unknown as [{ files?: File[] }])[0].files).toBeUndefined()
  })

  it('still opens the composer and says to download when nothing is supported', async () => {
    const deps = base()
    const res = await runPrimaryShare({ ...deps, nav: makeNav({}).nav, clipboardItem: undefined })
    expect(res).toMatchObject({ outcome: 'composer', imageCopied: false })
    expect(res.message).toContain('Download PNG')
    expect(deps.compose).toHaveBeenCalled()
  })
})

