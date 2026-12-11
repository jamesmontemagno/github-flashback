import { describe, expect, it } from 'vitest'
import { deepLinkFor } from '../share/link.ts'
import { sampleStats } from '../stats/sample.ts'
import {
  badgeAlt,
  badgeFilename,
  markdownSnippet,
  pictureSnippet,
  PROFILE_README_DOCS_URL,
  profileRepoUrl,
  wrappedLink,
} from './snippets.ts'

const stats = sampleStats('heavy', 2025)
const link = deepLinkFor(stats)

describe('badge snippets', () => {
  it('names files by year, layout, and theme', () => {
    expect(badgeFilename(2025, 'card', 'dark')).toBe('github-flashback-2025-dark.svg')
    expect(badgeFilename(2025, 'card', 'light')).toBe('github-flashback-2025-light.svg')
    expect(badgeFilename(2025, 'wide', 'dark')).toBe('github-flashback-2025-wide-dark.svg')
    expect(badgeFilename(2025, 'pill', 'light')).toBe('github-flashback-2025-pill-light.svg')
  })

  it('writes a relative Markdown image with meaningful alt text', () => {
    const md = markdownSnippet(stats, 'dark', { layout: 'card' })
    expect(md).toMatch(/^!\[GitHub Flashback 2025 for @octocat[^\]]*\]\(\.\/github-flashback-2025-dark\.svg\)$/)
    expect(md).not.toMatch(/https?:/)
  })

  it('wraps the image in a link to the live Flashback page when asked', () => {
    const md = markdownSnippet(stats, 'light', { layout: 'wide', link: true })
    expect(md.startsWith('[![')).toBe(true)
    expect(md).toContain(`](${link})`)
    expect(wrappedLink(stats)).toBe(link)
    expect(link).toMatch(/#\/u\/octocat\?year=2025$/)
  })

  it('builds a light/dark <picture> with a light fallback image', () => {
    const html = pictureSnippet(stats, { layout: 'card' })
    expect(html).toBe(
      [
        '<picture>',
        '  <source media="(prefers-color-scheme: dark)" srcset="./github-flashback-2025-dark.svg">',
        `  <img alt="${badgeAlt(stats)}" src="./github-flashback-2025-light.svg">`,
        '</picture>',
      ].join('\n'),
    )
  })

  it('wraps the <picture> in an anchor when linked', () => {
    const html = pictureSnippet(stats, { layout: 'pill', link: true })
    expect(html.startsWith(`<a href="${link}">`)).toBe(true)
    expect(html.endsWith('</a>')).toBe(true)
    expect(html).toContain('srcset="./github-flashback-2025-pill-dark.svg"')
    expect(html).toContain('src="./github-flashback-2025-pill-light.svg"')
  })

  it('escapes hostile logins in Markdown and HTML', () => {
    const hostile = { ...stats, username: 'a]"<b>&(x)[' }
    const md = markdownSnippet(hostile, 'dark', { layout: 'card', link: true })
    expect(md).toContain('\\]')
    expect(md).toContain('\\[')
    const target = md.slice(md.lastIndexOf('](') + 2, -1)
    expect(target).not.toMatch(/[()]/)
    const html = pictureSnippet(hostile, { layout: 'card', link: true })
    expect(html).not.toContain('<b>')
    expect(html).toContain('&lt;b&gt;&amp;')
    expect(html).toContain('&quot;')
  })

  it('leaves the Copilot wording out of the alt text when the toggle is off', () => {
    const on = badgeAlt(stats, true)
    const off = badgeAlt(stats, false)
    expect(off).not.toMatch(/copilot/i)
    expect(on.length).toBeGreaterThanOrEqual(off.length)
  })

  it('points at the right profile repo and real GitHub docs', () => {
    expect(profileRepoUrl(stats)).toBe('https://github.com/octocat/octocat')
    expect(PROFILE_README_DOCS_URL).toMatch(/^https:\/\/docs\.github\.com\/en\/.*managing-your-profile-readme$/)
  })
})
