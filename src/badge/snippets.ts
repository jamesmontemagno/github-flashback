/**
 * README snippets for the badge. The site is static, so there is no hosted image URL: users download the SVG(s),
 * commit them to their `<login>/<login>` profile repository and reference them with relative paths.
 */
import { brandConfig } from '../brand/brand.config.ts'
import { deepLinkFor } from '../share/link.ts'
import type { WrappedStats } from '../stats/types.ts'
import { collectFacts } from './summary.ts'
import type { BadgeLayout, BadgeTheme } from './svg.ts'
import { escapeMarkdownText, escapeXml } from './text.ts'

/** GitHub's own guide to the special `<login>/<login>` repository whose README shows on a profile. */
export const PROFILE_README_DOCS_URL =
  'https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme'

export interface SnippetOptions {
  layout: BadgeLayout
  /** Wrap the image in a link to the live Flashback page. */
  link?: boolean
  /** Mirrors the badge's Copilot toggle so the alt text matches the picture. */
  copilot?: boolean
}

/** `github-flashback-2025-dark.svg`; wide and pill layouts get an infix so all three can live in one repo. */
export function badgeFilename(year: number, layout: BadgeLayout, theme: BadgeTheme): string {
  const infix = layout === 'card' ? '' : `-${layout}`
  return `${brandConfig.fileSlug}-${Math.trunc(year)}${infix}-${theme}.svg`
}

export function badgeAlt(stats: WrappedStats, copilot = true): string {
  return collectFacts(stats, copilot).alt
}

/** Where a visitor lands from the badge. Parentheses are encoded so the URL cannot end a Markdown link early. */
export function wrappedLink(stats: WrappedStats): string {
  const { login, year } = collectFacts(stats, false)
  return deepLinkFor({ username: login, year }).replace(/\(/g, '%28').replace(/\)/g, '%29')
}

export function profileRepoUrl(stats: WrappedStats): string {
  const { login } = collectFacts(stats, false)
  const name = encodeURIComponent(login)
  return `https://github.com/${name}/${name}`
}

function relative(year: number, layout: BadgeLayout, theme: BadgeTheme): string {
  return `./${badgeFilename(year, layout, theme)}`
}

/** `![alt](./github-flashback-2025-dark.svg)`, optionally wrapped in a link. */
export function markdownSnippet(stats: WrappedStats, theme: BadgeTheme, options: SnippetOptions): string {
  const facts = collectFacts(stats, options.copilot !== false)
  const image = `![${escapeMarkdownText(facts.alt)}](${relative(facts.year, options.layout, theme)})`
  return options.link ? `[${image}](${wrappedLink(stats)})` : image
}

/** Light/dark pair: GitHub swaps the `<source>` in when the reader's theme is dark. */
export function pictureSnippet(stats: WrappedStats, options: SnippetOptions): string {
  const facts = collectFacts(stats, options.copilot !== false)
  const picture = [
    '<picture>',
    `  <source media="(prefers-color-scheme: dark)" srcset="${relative(facts.year, options.layout, 'dark')}">`,
    `  <img alt="${escapeXml(facts.alt)}" src="${relative(facts.year, options.layout, 'light')}">`,
    '</picture>',
  ]
  if (!options.link) return picture.join('\n')
  return [`<a href="${escapeXml(wrappedLink(stats))}">`, ...picture.map((line) => `  ${line}`), '</a>'].join('\n')
}
