import profileCardPortrait from '../assets/featured/profile-card-portrait.webp'
import profileDailyDriverVhs from '../assets/featured/profile-daily-driver-vhs.webp'
import profileCardPolaroid from '../assets/featured/profile-card-polaroid.webp'
import repoCardSunset from '../assets/featured/repo-card-sunset.webp'
import repoCommitPulse from '../assets/featured/repo-commit-pulse.webp'
import profileContributionsLight from '../assets/featured/profile-contributions-light.webp'
import repoCardGreen from '../assets/featured/repo-card-green.webp'

export interface FeaturedWrap {
  id: string
  kind: 'profile' | 'repo'
  /** Username or owner/repo shown under the card. */
  label: string
  src: string
  width: number
  height: number
  alt: string
}

type FeaturedDesign = Omit<FeaturedWrap, 'id'>

// Octocat demo cards, rendered with `node harness/polish-assets.mjs featured`; keep replacement images ~480px tall WebP.
const PLACEHOLDERS: FeaturedDesign[] = [
  { kind: 'profile', label: '@octocat', src: profileCardPortrait, width: 384, height: 480, alt: 'Sample developer card for The Octocat: The Daily Driver, with commits, pull requests, reviews, and streak bars.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCardGreen, width: 480, height: 480, alt: 'Sample Repo Flashback for octocat/Hello-World, with yearly activity and a language breakdown.' },
  { kind: 'profile', label: '@octocat', src: profileDailyDriverVhs, width: 914, height: 480, alt: 'Landscape sample developer card for The Octocat: The Daily Driver, in the VHS tape look.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCommitPulse, width: 914, height: 480, alt: 'Sample commit pulse for octocat/Hello-World, showing weekly commits and the busiest week.' },
  { kind: 'profile', label: '@octocat', src: profileContributionsLight, width: 480, height: 480, alt: 'Sample contribution calendar for The Octocat, showing contributions and streaks throughout 2025.' },
  { kind: 'repo', label: 'octocat/Hello-World', src: repoCardSunset, width: 480, height: 480, alt: 'Sample Repo Flashback for octocat/Hello-World in the Sunset look.' },
  { kind: 'profile', label: '@octocat', src: profileCardPolaroid, width: 480, height: 480, alt: 'Square sample developer card for The Octocat in the Polaroid look, with commits, pull requests, reviews, and streak bars.' },
]

const FEATURED_COUNT = 20

/** The cards shown in the landing page's featured lane. */
export const FEATURED_WRAPS: FeaturedWrap[] = Array.from({ length: FEATURED_COUNT }, (_, i) => ({
  ...PLACEHOLDERS[i % PLACEHOLDERS.length],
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
