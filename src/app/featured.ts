import profileCardPortrait from '../assets/featured/profile-card-portrait.webp'
import profileDailyDriverVhs from '../assets/featured/profile-daily-driver-vhs.webp'
import profileCardPolaroid from '../assets/featured/profile-card-polaroid.webp'
import repoCardSunset from '../assets/featured/repo-card-sunset.webp'
import repoCommitPulse from '../assets/featured/repo-commit-pulse.webp'
import profileContributionsLight from '../assets/featured/profile-contributions-light.webp'
import repoCardGreen from '../assets/featured/repo-card-green.webp'
import jamesVsBurke from '../assets/featured/james-vs-burke.webp'
import tinyClips from '../assets/featured/tiny-clips-vhs.webp'
import jamesCopilot from '../assets/featured/james-copilot.webp'
import jamesStreak from '../assets/featured/james-streak.webp'
import jamesSummary from '../assets/featured/james-summary-vhs.webp'
import rajbosCard from '../assets/featured/rajbos-card.webp'
import rajbosSummary from '../assets/featured/rajbos-summary.webp'
import devexMetrics from '../assets/featured/devex-metrics.webp'
import aiEngineeringFluency from '../assets/featured/ai-engineering-fluency.webp'
import mauiCrew from '../assets/featured/maui-crew.webp'
import mauiStack from '../assets/featured/maui-stack.webp'
import awesomeCopilot from '../assets/featured/awesome-copilot.webp'
import awesomeCopilotCrew from '../assets/featured/awesome-copilot-crew.webp'
import type { ReportKind } from './reportKinds.ts'

export interface FeaturedWrap {
  id: string
  kind: ReportKind
  /** Username or owner/repo shown under the card. */
  label: string
  src: string
  width: number
  height: number
  alt: string
}

type FeaturedDesign = Omit<FeaturedWrap, 'id'>

// Submitted cards use `node harness/optimize-featured.mjs`; Octocat samples use `node harness/polish-assets.mjs featured`.
// Keep both at 480px tall, with a mix of subjects, formats, and themes.
const DESIGNS: FeaturedDesign[] = [
  { kind: 'profile', label: '@jamesmontemagno', src: jamesSummary, width: 384, height: 480, alt: 'James Montemagno\'s 2026 Flashback through December 11: 9,062 contributions, in the VHS tape look.' },
  { kind: 'repo', label: 'jamesmontemagno/tiny-clips', src: tinyClips, width: 480, height: 480, alt: 'Tiny Clips\' 2026 Repo Flashback through December 11: 1,886 commits, 495 merged PRs, and 89 releases, in the VHS tape look.' },
  { kind: 'profile', label: '@rajbos', src: rajbosCard, width: 914, height: 480, alt: 'Rob Bos\' 2026 developer card: The Open Source Explorer, with 6,524+ commits, 3,174 pull requests, 457 reviews, and a 78-day streak.' },
  { kind: 'repo', label: 'dotnet/maui', src: mauiCrew, width: 480, height: 480, alt: '.NET MAUI\'s 2026 crew through December 14: approximately 108 contributors and 39 first-time contributors, with a partial contributor portrait grid.' },
  { kind: 'compare', label: '@jamesmontemagno vs @burkeholland', src: jamesVsBurke, width: 480, height: 480, alt: 'James Montemagno and Burke Holland\'s 2026 head-to-head Flashback through December 11, with six rounds won to three.' },
  { kind: 'repo', label: 'devex-metrics/devex-metrics', src: devexMetrics, width: 480, height: 480, alt: 'DevEx Metrics\' 2026 Repo Flashback through December 12: 555 commits, 410 merged PRs, and five contributors, in the dark green look.' },
  { kind: 'ai', label: '@jamesmontemagno', src: jamesCopilot, width: 384, height: 480, alt: 'James Montemagno\'s 2026 AI usage through December 11: The App Native, with 8,713 prompts, 18 billion tokens, and 483 coding agent PRs.' },
  { kind: 'repo', label: 'rajbos/ai-engineering-fluency', src: aiEngineeringFluency, width: 914, height: 480, alt: 'AI Engineering Fluency\'s 2026 Repo Flashback through December 12: The Fast Shipper, with 3,380 commits, 2,329 merged PRs, and 117 releases.' },
  { kind: 'profile', label: '@jamesmontemagno', src: jamesStreak, width: 914, height: 480, alt: 'James Montemagno\'s 153-day contribution streak from July 12 through December 11, 2026, in the Sunset look.' },
  { kind: 'repo', label: 'dotnet/maui', src: mauiStack, width: 480, height: 480, alt: '.NET MAUI\'s repository language mix: 97% C#, 1.5% PowerShell, and 0.5% Shell, in the light look.' },
  { kind: 'profile', label: '@rajbos', src: rajbosSummary, width: 914, height: 480, alt: 'Rob Bos\' 2026 Flashback through December 12: 11,789 contributions, with 6,524+ commits, 3,174 pull requests, and 457 reviews, in the Polaroid look.' },
  { kind: 'repo', label: 'github/awesome-copilot', src: awesomeCopilot, width: 480, height: 480, alt: 'Awesome Copilot\'s 2026 Repo Flashback through December 14: The Welcoming Garden, with 2,504 commits and approximately 92 contributors, in the high-contrast look.' },
  { kind: 'repo', label: 'github/awesome-copilot', src: awesomeCopilotCrew, width: 914, height: 480, alt: 'Awesome Copilot\'s 2026 crew through December 14: approximately 92 contributors and 64 first-time contributors, in the high-contrast look.' },
  { kind: 'profile', label: '@octocat', src: profileCardPortrait, width: 384, height: 480, alt: 'Sample developer card for The Octocat: The Daily Driver, with commits, pull requests, reviews, and streak bars.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCardGreen, width: 480, height: 480, alt: 'Sample Repo Flashback for octocat/Hello-World, with yearly activity and a language breakdown.' },
  { kind: 'profile', label: '@octocat', src: profileDailyDriverVhs, width: 914, height: 480, alt: 'Landscape sample developer card for The Octocat: The Daily Driver, in the VHS tape look.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCommitPulse, width: 914, height: 480, alt: 'Sample commit pulse for octocat/Hello-World, showing weekly commits and the busiest week.' },
  { kind: 'profile', label: '@octocat', src: profileContributionsLight, width: 480, height: 480, alt: 'Sample contribution calendar for The Octocat, showing contributions and streaks throughout 2025.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCardSunset, width: 480, height: 480, alt: 'Sample Repo Flashback for octocat/Hello-World in the Sunset look.' },
  { kind: 'profile', label: '@octocat', src: profileCardPolaroid, width: 480, height: 480, alt: 'Square sample developer card for The Octocat in the Polaroid look, with commits, pull requests, reviews, and streak bars.' },
]

/** The cards shown in the landing page's featured lane. */
export const FEATURED_WRAPS: FeaturedWrap[] = DESIGNS.map((design, i) => ({
  ...design,
  id: `featured-${i + 1}`,
}))

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Orders a looping row so the same image isn't shown twice in a row, including where the loop wraps around. */
function spreadRow(row: FeaturedWrap[]): FeaturedWrap[] {
  const pool = [...row]
  const out: FeaturedWrap[] = []
  const left = (src: string) => pool.filter((item) => item.src === src).length
  while (pool.length) {
    // Place the most repeated image first so its copies can't bunch up at the end.
    const prev = out[out.length - 1]?.src
    let best = -1
    pool.forEach((item, i) => {
      if (item.src !== prev && (best < 0 || left(item.src) > left(pool[best].src))) best = i
    })
    out.push(...pool.splice(Math.max(best, 0), 1))
  }
  const n = out.length
  if (n > 3 && out[n - 1].src === out[0].src) {
    const fits = (i: number, item: FeaturedWrap) => out[(i - 1 + n) % n].src !== item.src && out[(i + 1) % n].src !== item.src
    for (let k = 1; k < n - 2; k++) {
      if (fits(k, out[n - 1]) && fits(n - 1, out[k])) {
        ;[out[k], out[n - 1]] = [out[n - 1], out[k]]
        break
      }
    }
  }
  return out
}

/** Shuffles the featured stories into `rows` looping rows. */
export function arrangeFeatured(items: readonly FeaturedWrap[], rows: number, random: () => number = Math.random): FeaturedWrap[][] {
  const shuffled = shuffle(items, random)
  const out: FeaturedWrap[][] = Array.from({ length: rows }, () => [])
  shuffled.forEach((item, i) => out[i % rows].push(item))
  return out.map(spreadRow)
}
