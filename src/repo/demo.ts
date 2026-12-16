/**
 * Bundled sample report for `#/repo/octocat/Hello-World?demo=1`. Zero network: every number is generated from a
 * seeded PRNG, so the same year always produces the same report. The numbers are invented, which the UI says out loud.
 */
import { addDays, eachDay, yearStart } from '../data/dates.ts'
import type { IsoDate } from '../stats/types.ts'
import { computeRepoStats } from './compute.ts'
import { starSeries } from './stars.ts'
import type { RawCommitWeek, RawContributorStats, RawRelease, RawTimedItem, RepoRaw, RepoStats } from './types.ts'
import { isoOfSeconds, sundayOf, weekdayOfIso, yearOfIso } from './weeks.ts'

export const DEMO_OWNER = 'octocat'
export const DEMO_REPO = 'Hello-World'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PALETTE = ['#1f883d', '#0969da', '#8250df', '#bf3989', '#bc4c00', '#9a6700', '#1a7f37', '#6639ba']

/** A tiny self-contained avatar, so the demo never touches the network. */
function avatar(label: string, seed: number): string {
  const color = PALETTE[seed % PALETTE.length]!
  const letter = (label.replace(/[^a-z0-9]/gi, '')[0] ?? '?').toUpperCase()
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="${color}"/><text x="60" y="60" dy=".35em" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="64" font-weight="700" fill="#fff">${letter}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

interface DemoPerson {
  login: string
  bot?: boolean
  weight: number
  /** Week index (0 = first week of the year) of their first commit; negative = long-time contributor. */
  joined: number
}

const PEOPLE: DemoPerson[] = [
  { login: 'octocat', weight: 30, joined: -80 },
  { login: 'monalisa', weight: 18, joined: -60 },
  { login: 'hubot', weight: 9, joined: -30 },
  { login: 'defunkt', weight: 8, joined: -50 },
  { login: 'mojombo', weight: 7, joined: -20 },
  { login: 'pjhyett', weight: 6, joined: -12 },
  { login: 'wycats', weight: 5, joined: -9 },
  { login: 'ezmobius', weight: 4, joined: -5 },
  { login: 'ivey', weight: 4, joined: 0 },
  { login: 'evanphx', weight: 3.5, joined: 3 },
  { login: 'vanpelt', weight: 3, joined: 6 },
  { login: 'wayneeseguin', weight: 3, joined: -40 },
  { login: 'brynary', weight: 2.5, joined: 11 },
  { login: 'kevinclark', weight: 2.2, joined: 14 },
  { login: 'technoweenie', weight: 2, joined: -25 },
  { login: 'macournoyer', weight: 2, joined: 19 },
  { login: 'takeo', weight: 1.6, joined: 23 },
  { login: 'caged', weight: 1.4, joined: -7 },
  { login: 'topfunky', weight: 1.2, joined: 28 },
  { login: 'anotherjesse', weight: 1.2, joined: 31 },
  { login: 'roland', weight: 1, joined: 35 },
  { login: 'lazyatom', weight: 1, joined: -3 },
  { login: 'imbriaco', weight: 0.8, joined: 40 },
  { login: 'dustin', weight: 0.8, joined: 44 },
  { login: 'nex3', weight: 0.6, joined: 47 },
  { login: 'github-actions[bot]', bot: true, weight: 5, joined: -70 },
]

export function demoRepoRaw(year: number, now: Date = new Date()): RepoRaw {
  const rand = mulberry32(year * 7919 + 13)
  const start = yearStart(year)
  const currentYear = now.getUTCFullYear()
  const through: IsoDate = year === currentYear ? now.toISOString().slice(0, 10) : `${year}-12-31`
  const firstSunday = sundayOf(start)

  // Daily commits: busy weekdays, quiet weekends, a spring push, and an end-of-year crunch.
  const days = new Map<IsoDate, number>()
  for (const date of eachDay({ from: firstSunday, to: addDays(through, 6) })) {
    const inYear = date >= start && date <= through
    if (!inYear) {
      days.set(date, 0)
      continue
    }
    const weekday = weekdayOfIso(date)
    const month = Number(date.slice(5, 7))
    const base = weekday === 0 || weekday === 6 ? 0.9 : weekday === 3 ? 4.6 : 3.6
    const season = month === 4 || month === 5 ? 1.5 : month === 8 ? 0.55 : month === 12 ? 1.25 : 1
    const spike = date.slice(5) === '05-14' ? 5 : 1
    const quiet = rand() < 0.12 || (date >= `${year}-08-10` && date <= `${year}-08-23`) ? 0 : 1
    days.set(date, Math.round(base * season * spike * quiet * (0.4 + rand() * 1.2)))
  }

  const weeks: RawCommitWeek[] = []
  for (let cursor = firstSunday; cursor <= through; cursor = addDays(cursor, 7)) {
    const perDay = Array.from({ length: 7 }, (_, i) => days.get(addDays(cursor, i)) ?? 0)
    weeks.push({ week: Date.parse(`${cursor}T00:00:00Z`) / 1000, total: perDay.reduce((a, b) => a + b, 0), days: perDay })
  }

  // Spread each week's commits over the people who were around.
  const firstYearWeek = weeks.findIndex((w) => yearOfIso(addDays(isoOfSeconds(w.week), 3)) === year)
  const perPerson = new Map<string, Map<number, number>>(PEOPLE.map((p) => [p.login, new Map()]))
  weeks.forEach((week, index) => {
    const slot = index - firstYearWeek
    const active = PEOPLE.filter((p) => p.joined <= slot)
    const total = active.reduce((sum, p) => sum + p.weight, 0)
    for (let n = 0; n < week.total; n++) {
      let pick = rand() * total
      const chosen = active.find((p) => (pick -= p.weight) <= 0) ?? active[0]!
      const bucket = perPerson.get(chosen.login)!
      bucket.set(week.week, (bucket.get(week.week) ?? 0) + 1)
    }
  })
  // Long-time contributors also have history before this year; newcomers do not.
  const contributorStats: RawContributorStats[] = PEOPLE.map((p, i) => {
    const own = perPerson.get(p.login)!
    const history = p.joined < 0 ? [{ w: Date.parse(`${addDays(firstSunday, -7 * (1 + (i % 9)))}T00:00:00Z`) / 1000, c: 2 + (i % 5) }] : []
    const thisYear = [...own.entries()].sort((a, b) => a[0] - b[0]).map(([w, c]) => ({ w, c }))
    return {
      login: p.login,
      avatarUrl: avatar(p.login, i),
      isBot: p.bot === true,
      weeks: [...history, ...thisYear],
    }
  }).filter((p) => p.weeks.length > 0)

  const punchCard: [number, number, number][] = []
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const work = hour >= 9 && hour <= 18 ? 1 : hour >= 19 && hour <= 23 ? 0.35 : 0.12
      const dayWeight = day === 0 || day === 6 ? 0.3 : 1
      const bump = hour === 14 || hour === 15 ? 1.5 : 1
      punchCard.push([day, hour, Math.round(work * dayWeight * bump * (20 + rand() * 25))])
    }
  }

  const hoursSample = (count: number, medianHours: number, spread: number): RawTimedItem[] =>
    Array.from({ length: count }, (_, i) => {
      const created = Date.parse(`${start}T09:00:00Z`) + Math.floor(rand() * 330 * 86_400_000)
      const hours = Math.max(0.2, medianHours * Math.exp((rand() + rand() + rand() - 1.5) * spread))
      return { createdAt: new Date(created + i).toISOString(), closedAt: new Date(created + hours * 3_600_000).toISOString() }
    })

  const releaseDates = ['01-22', '02-27', '03-19', '04-30', '05-16', '06-24', '08-06', '09-17', '10-22', '11-12', '12-03'].filter(
    (md) => `${year}-${md}` <= through,
  )
  const releases: RawRelease[] = releaseDates
    .map((md, i): RawRelease => {
      const tag = `v2.${i}.0${i === 4 ? '-rc.1' : ''}`
      return { tag, name: i === 0 ? 'Hello, again' : tag, publishedAt: `${year}-${md}T15:00:00Z`, prerelease: i === 4, url: `https://github.com/${DEMO_OWNER}/${DEMO_REPO}/releases/tag/${tag}` }
    })
    .reverse()

  const createdAt = '2011-01-26T19:01:12Z'
  const createdDay = createdAt.slice(0, 10)
  const lastDayMs = Date.parse(through)
  const monthlyStars = new Map<string, number>()
  for (let y = 2011; y <= year; y++) {
    for (let month = 1; month <= 12; month++) {
      const key = `${y}-${String(month).padStart(2, '0')}`
      if (`${key}-${y === 2011 && month === 1 ? '26' : '10'}` <= through) {
        monthlyStars.set(key, 2 * (y - 2010) + (month * 17 + y) % 22)
      }
    }
  }
  const yearStars = through < createdDay ? null : starSeries(Date.parse(start < createdDay ? createdDay : start), lastDayMs, monthlyStars)
  const lifetimeStars = through < createdDay ? null : starSeries(Date.parse(createdDay), lastDayMs, monthlyStars)

  return {
    repo: {
      owner: DEMO_OWNER,
      name: DEMO_REPO,
      description: 'My first repository on GitHub!',
      avatarUrl: avatar(DEMO_OWNER, 0),
      stars: lifetimeStars?.points.at(-1)?.total ?? 0,
      forks: 1_307,
      language: 'TypeScript',
      license: 'MIT',
      createdAt,
      archived: false,
      isFork: false,
      isEmpty: false,
    },
    year,
    through,
    collectedAt: `${through}T12:00:00.000Z`,
    commits: { total: [...days.values()].reduce((a, b) => a + b, 0), incomplete: false },
    prsOpened: { total: 261, incomplete: false },
    prsMerged: { total: 214, incomplete: false },
    prsClosedUnmerged: { total: 31, incomplete: false },
    issuesOpened: { total: 188, incomplete: false },
    issuesClosed: { total: 167, incomplete: false },
    mergedSample: hoursSample(100, 9, 2.2),
    closedIssueSample: hoursSample(100, 52, 2.4),
    commitActivity: weeks,
    contributorStats,
    contributorSample: null,
    punchCard,
    languages: { TypeScript: 612_400, JavaScript: 181_900, CSS: 88_300, HTML: 71_600, Shell: 29_100 },
    releases,
    releasesTruncated: false,
    stars: { gained: yearStars?.points.at(-1)?.total ?? 0, pages: 0 },
    starHistory: { year: yearStars, lifetime: lifetimeStars },
    forksGained: { gained: 97, atLeast: false },
    copilot: {
      agentCommits: { total: 140, incomplete: false },
      coAuthoredCommits: { total: 380, incomplete: false },
      agentPullRequests: { total: 52, incomplete: false, merged: 44, read: 52 },
      reviewedPullRequests: { total: 160, incomplete: false },
      priorCommits: { total: 0, incomplete: false },
    },
    warnings: [],
    budget: { requests: 0, rateLimitedUntil: null, authenticated: false },
    demo: true,
  }
}

export function demoRepoStats(year: number, now: Date = new Date()): RepoStats {
  return computeRepoStats(demoRepoRaw(year, now))
}
