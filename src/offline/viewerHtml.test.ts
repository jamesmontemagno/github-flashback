import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { buildViewerHtml, escapeHtml, jsonForScript, type ViewerImage, type ViewerOptions } from './viewerHtml.ts'

const savedAt = new Date('2026-03-14T12:00:00Z')
const images: ViewerImage[] = [
  { path: 'images/landscape-01-summary.png', width: 1200, height: 630, sizeLabel: 'Landscape', title: 'Summary', alt: 'Summary card' },
  { path: 'images/square-01-summary.png', width: 1080, height: 1080, sizeLabel: 'Square', title: 'Summary', alt: 'Summary card' },
]
const options = (stats: WrappedStats, extra: Partial<ViewerOptions> = {}): ViewerOptions => ({
  stats,
  savedAt,
  siteUrl: 'https://example.test/wrapped/',
  trademarkNotice: 'GitHub and the Invertocat logo are trademarks of GitHub, Inc.',
  images,
  video: null,
  ...extra,
})
const build = (stats: WrappedStats, extra: Partial<ViewerOptions> = {}) => buildViewerHtml(options(stats, extra))
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe('buildViewerHtml', () => {
  it('is one self-contained page with no external resources', () => {
    const html = build(sampleStats('heavy', 2025))
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('<meta name="viewport"')
    expect(html).not.toMatch(/<script[^>]*\ssrc=/i)
    expect(html).not.toMatch(/<link\b/i)
    expect(html).not.toMatch(/@import|url\(\s*['"]?https?:/i)
    expect(html).not.toMatch(/\b(?:src|href)="https?:\/\/(?!github\.com\/|example\.test\/)/i)
    expect(html).not.toMatch(/fetch\(|XMLHttpRequest|new WebSocket|import\(/)
    expect(html.match(/<script\b/g)).toHaveLength(2)
    expect(html).toContain('<svg')
  })

  it('shows the key numbers, names and sections', () => {
    const stats = sampleStats('heavy', 2025)
    const html = build(stats)
    expect(html).toContain(`@${stats.username}`)
    expect(html).toContain(stats.archetype.title)
    expect(html).toContain(stats.archetype.tagline)
    expect(html).toContain(stats.topRepos[0]!.fullName)
    expect(html).toContain(stats.languages[0]!.name)
    expect(html).toContain(stats.totals.commits.value.toLocaleString('en-US'))
    expect(html).toContain(String(stats.year))
    for (const heading of ['Your year in squares', 'When you code', 'What you worked on', 'Your Copilot chapter', 'Your share cards']) expect(html).toContain(heading)
    expect(html).toContain('<main')
    expect(html).toContain('<footer')
    expect(html).toContain('<h1')
    expect(html).toContain('Saved copy')
  })

  it('draws the calendar as inline SVG with one cell per day', () => {
    const stats = sampleStats('heavy', 2025)
    const html = build(stats)
    const cells = html.match(/<rect class="l\d" x=[^>]*data-i=/g) ?? []
    expect(cells.length).toBe(stats.calendar.days.length)
    expect(html).toMatch(/<svg[^>]*role="img"/)
  })

  it('links every card with a relative path and a download attribute', () => {
    const html = build(sampleStats('heavy', 2025))
    for (const image of images) {
      expect(html).toContain(`src="${image.path}"`)
      expect(html).toMatch(new RegExp(`<a [^>]*href="${image.path}"[^>]*download`))
    }
    expect(html).toMatch(/<img[^>]*alt="Summary card"/)
    expect(html).not.toContain('<video')
  })

  it('links the video only when one is included', () => {
    const stats = sampleStats('heavy', 2025)
    expect(build(stats, { video: 'video.mp4' })).toContain('href="video.mp4"')
    expect(build(stats, { video: 'video.mp4' })).toContain('<video')
    expect(build(stats)).not.toContain('video.mp4')
    expect(build(stats, { video: '../evil.mp4' })).not.toContain('evil.mp4')
  })

  it('ends with the trademark notice, the saved date and a link to the live site', () => {
    const html = build(sampleStats('heavy', 2025))
    const footer = html.slice(html.indexOf('<footer'))
    expect(footer).toContain('GitHub and the Invertocat logo are trademarks of GitHub, Inc.')
    expect(footer).toContain('Saved on March 14, 2026 from GitHub Unwrapped')
    expect(footer).toContain('href="https://example.test/wrapped/"')
  })

  it('drops the live site link when the address is not http(s)', () => {
    const html = build(sampleStats('heavy', 2025), { siteUrl: 'javascript:alert(1)' })
    expect(html).not.toContain('javascript:')
  })

  it('works for every demo variant, including no Copilot and Boost', () => {
    for (const variant of ['light', 'no-copilot', 'boost'] as const) {
      const html = build(sampleStats(variant, 2025))
      expect(html).toContain('</html>')
    }
    expect(build(sampleStats('no-copilot', 2025))).not.toContain('id="copilot"')
    expect(build(sampleStats('heavy', 2025))).toContain('id="copilot"')
  })

  it('says whether private work is part of a Boost copy', () => {
    const boost = clone(sampleStats('boost', 2025))
    boost.boost = { ...(boost.boost ?? {}), includesPrivate: true, privateContributions: 12 }
    expect(build(boost)).toMatch(/private/i)
    boost.boost = { ...(boost.boost ?? {}), includesPrivate: false }
    expect(build(boost)).not.toMatch(/includes private/i)
  })
})

describe('escaping', () => {
  const hostile = '</script><img src=x onerror=alert(1)>'
  const quotes = `"><svg onload=alert(1)>'`
  const separators = 'a\u2028b\u2029c'

  const hostileStats = (): WrappedStats => {
    const stats = clone(sampleStats('heavy', 2025))
    stats.profile.name = hostile
    stats.profile.bio = quotes
    stats.profile.company = separators
    stats.profile.location = `${hostile}${quotes}`
    stats.archetype.title = hostile
    stats.archetype.tagline = quotes
    stats.archetype.evidence = [hostile, quotes, separators]
    stats.topRepos[0]!.fullName = `${hostile}/${quotes}`
    stats.topRepos[1]!.language = hostile
    stats.languages[0]!.name = hostile
    stats.commitText.topWords = [{ word: hostile, count: 3 }, { word: quotes, count: 2 }]
    stats.commitText.topWord = hostile
    stats.collaborators[0]!.login = hostile
    stats.copilot.archetype.title = hostile
    stats.copilot.archetype.tagline = quotes
    stats.copilot.topAgentRepos = [{ fullName: hostile, count: 2 }]
    stats.notes = [hostile, quotes, separators]
    return stats
  }

  it('escapes the markup helpers', () => {
    expect(escapeHtml(`<a href="x" title='y'>&`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;')
    const json = jsonForScript({ a: hostile, b: '<!--', c: separators, d: '&' })
    expect(json).not.toMatch(/[<>&\u2028\u2029]/)
    expect(JSON.parse(json)).toEqual({ a: hostile, b: '<!--', c: separators, d: '&' })
  })

  it('never lets hostile text break out of the page or the embedded JSON', () => {
    const html = build(hostileStats())
    expect(html).not.toContain(hostile)
    expect(html).not.toContain('</script><img')
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('<svg onload')
    expect(html).not.toMatch(/[\u2028\u2029]/)
    expect(html.match(/<script\b/g)).toHaveLength(2)
    expect(html.match(/<\/script>/g)).toHaveLength(2)
    expect(html.match(/<img\b/g)).toHaveLength(images.length)
    expect(html.match(/<svg\b/g)!.length).toBeGreaterThan(2)
    expect(html).not.toContain('<!--')
  })

  it('keeps the hostile text visible as plain text', () => {
    const html = build(hostileStats())
    expect(html).toContain('&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;')
  })

  it('keeps the embedded JSON parseable and lossless', () => {
    const stats = hostileStats()
    const html = build(stats)
    const match = /<script type="application\/json" id="wrapped-data">([\s\S]*?)<\/script>/.exec(html)
    expect(match).not.toBeNull()
    const parsed = JSON.parse(match![1]!) as WrappedStats
    expect(parsed).toEqual(stats)
    expect(parsed.profile.name).toBe(hostile)
  })

  it('ignores image paths and colours that could escape an attribute', () => {
    const stats = clone(sampleStats('heavy', 2025))
    stats.languages[0]!.color = '#fff;}</style><script>alert(1)</script>'
    const html = build(stats, { images: [{ ...images[0]!, path: 'x" onerror="alert(1)' }, { ...images[1]!, path: 'https://evil.example/a.png' }] })
    expect(html).not.toContain('alert(1)</script>')
    expect(html).not.toContain('onerror="alert(1)"')
    expect(html).not.toContain('evil.example')
  })
})
