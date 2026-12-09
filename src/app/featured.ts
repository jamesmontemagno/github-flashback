import profileCardPortrait from '../assets/featured/profile-card-portrait.webp'
import profileDailyDriverWide from '../assets/featured/profile-daily-driver-wide.webp'
import profileCardSquare from '../assets/featured/profile-card-square.webp'
import repoCardPurple from '../assets/featured/repo-card-purple.webp'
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

// Placeholder cards. Swap these (and the files in src/assets/featured) for real featured wraps; keep images ~480px tall WebP.
const PLACEHOLDERS: FeaturedDesign[] = [
  { kind: 'profile', label: '@jamesmontemagno', src: profileCardPortrait, width: 384, height: 480, alt: 'Developer card for James Montemagno: The Daily Driver, legendary class, since 2012.' },
  { kind: 'repo', label: 'github/awesome-copilot', src: repoCardGreen, width: 480, height: 480, alt: 'Repo Wrapped card for github/awesome-copilot: 2,393 commits, 1,468 pull requests merged, The Welcoming Garden.' },
  { kind: 'profile', label: '@jamesmontemagno', src: profileDailyDriverWide, width: 914, height: 480, alt: 'The Daily Driver developer card: 5,202 commits, 1,545 pull requests, 155 reviews, 151-day longest streak.' },
  { kind: 'repo', label: 'github/awesome-copilot', src: repoCommitPulse, width: 914, height: 480, alt: 'Commit pulse for github/awesome-copilot: 166 commits in the busiest week.' },
  { kind: 'profile', label: '@jamesmontemagno', src: profileContributionsLight, width: 480, height: 480, alt: 'Contribution calendar card: 9,230 contributions, 330 active days, 151-day best streak.' },
  { kind: 'repo', label: 'github/awesome-copilot', src: repoCardPurple, width: 480, height: 480, alt: 'Repo Wrapped card for github/awesome-copilot in purple: 2,393 commits in 2026.' },
  { kind: 'profile', label: '@jamesmontemagno', src: profileCardSquare, width: 480, height: 480, alt: 'Square developer card for James Montemagno with commits, pull requests, reviews and streak bars.' },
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

/** Shuffles the featured wraps into `rows` looping rows. */
export function arrangeFeatured(items: readonly FeaturedWrap[], rows: number, random: () => number = Math.random): FeaturedWrap[][] {
  const shuffled = shuffle(items, random)
  const out: FeaturedWrap[][] = Array.from({ length: rows }, () => [])
  shuffled.forEach((item, i) => out[i % rows].push(item))
  return out.map(spreadRow)
}
