/**
 * Raw GitHub data -> `RepoStats`. Pure and deterministic: no network, no clock, no randomness.
 *
 * Provenance rules:
 * - `exact`     a count GitHub gave us, or a sum of daily numbers.
 * - `sampled`   derived from a capped list (100 contributors, 100 merged PRs, an incomplete search).
 * - `estimated` a pattern we had to infer (GitHub only keeps weekly numbers for past years, the punch card is all-time).
 * - `unavailable` GitHub could not give it to us; the UI shows "n/a".
 */
import { addDays, eachDay, utcDate, yearStart } from '../data/dates.ts'
import type { IsoDate } from '../stats/types.ts'
import { pickPersonality } from './personality.ts'
import { atLeast, estimated, exact, median, sampled, unavailable } from './stat.ts'
import type {
  BusiestDay,
  Contributor,
  LanguageSlice,
  RawContributorSample,
  RawCount,
  RawTimedItem,
  ReleaseEntry,
  RepoActivity,
  RepoCopilot,
  RepoPeople,
  RepoRaw,
  RepoSpeed,
  RepoStat,
  RepoStats,
  RepoTotals,
  WeekBucket,
} from './types.ts'
import { CO_AUTHOR_SCAN_VERSION, REPO_SCHEMA_VERSION } from './types.ts'
import { isoOfSeconds, sundayOf, weekdayOfIso, yearWeekStarts } from './weeks.ts'

/** GitHub lists at most this many contributors in `stats/contributors`. */
export const CONTRIBUTOR_STATS_CAP = 100
const MAX_LANGUAGE_SLICES = 7
const HOUR_MS = 3_600_000

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)
const zeros = (n: number): number[] => Array.from({ length: n }, () => 0)

function countStat(count: RawCount | null, what: string): RepoStat<number> {
  if (!count) return unavailable(0)
  if (count.incomplete) return atLeast(count.total, `GitHub says its search for ${what} was incomplete, so the true total may be higher`)
  return exact(count.total)
}

const hoursBetween = (item: RawTimedItem): number | null => {
  const hours = (Date.parse(item.closedAt) - Date.parse(item.createdAt)) / HOUR_MS
  return Number.isFinite(hours) && hours >= 0 ? hours : null
}

function speedStat(
  sample: RawTimedItem[] | null,
  total: RawCount | null,
  what: string,
): { median: RepoStat<number | null>; withinDay: RepoStat<number | null> } {
  if (!sample) return { median: unavailable(null), withinDay: unavailable(null) }
  const hours = sample.map(hoursBetween).filter((h): h is number => h !== null)
  if (hours.length === 0) return { median: exact(null, `No ${what} to measure`), withinDay: exact(null, `No ${what} to measure`) }
  const complete = !!total && !total.incomplete && total.total <= sample.length
  const note = complete ? undefined : `Based on a sample of ${hours.length.toLocaleString('en-US')}${total ? ` of ${total.total.toLocaleString('en-US')}` : ''} ${what}`
  const within = hours.filter((h) => h <= 24).length / hours.length
  const make = <T>(value: T): RepoStat<T> => (complete ? exact(value) : sampled(value, note))
  return { median: make(median(hours)), withinDay: make(within) }
}

interface Daily {
  /** Commits per day inside `[start, through]`. */
  days: Map<IsoDate, number>
  /** Commits inside the requested dates, grouped into Sunday-start weeks. */
  weeks: Map<IsoDate, number>
}

/** Daily numbers, only when `stats/commit_activity` covers every week from Jan 1 to `through`. */
export function dailyFromCommitActivity(raw: RepoRaw): Daily | null {
  if (!raw.commitActivity) return null
  const byWeek = new Map(raw.commitActivity.map((w) => [isoOfSeconds(w.week), w]))
  const start = yearStart(raw.year)
  const days = new Map<IsoDate, number>()
  const weeks = new Map<IsoDate, number>()
  for (let cursor = sundayOf(start); cursor <= raw.through; cursor = addDays(cursor, 7)) {
    const week = byWeek.get(cursor)
    if (!week || week.days.length !== 7) return null
    let inRange = 0
    week.days.forEach((commits, i) => {
      const date = addDays(cursor, i)
      if (date >= start && date <= raw.through) {
        days.set(date, commits)
        inRange += commits
      }
    })
    weeks.set(cursor, inRange)
  }
  return { days, weeks }
}

interface Person {
  login: string
  avatarUrl: string | null
  isBot: boolean
  yearCommits: number
  firstWeek: IsoDate | null
}

function peopleFromStats(raw: RepoRaw, weekSet: Set<IsoDate>): Person[] | null {
  if (!raw.contributorStats) return null
  return raw.contributorStats.map((c) => {
    let yearCommits = 0
    let firstWeek: IsoDate | null = null
    for (const week of c.weeks) {
      if (week.c <= 0) continue
      const iso = isoOfSeconds(week.w)
      if (firstWeek === null || iso < firstWeek) firstWeek = iso
      if (weekSet.has(iso)) yearCommits += week.c
    }
    return { login: c.login, avatarUrl: c.avatarUrl, isBot: c.isBot, yearCommits, firstWeek }
  })
}

const profileUrl = (login: string): string => `https://github.com/${login}`

/** GitHub Copilot's accounts: `Copilot` (co-authored and coding agent commits) and `copilot-swe-agent[bot]`. */
export const isCopilotLogin = (login: string): boolean => /^copilot(?:-swe-agent)?(?:\[bot\])?$/i.test(login)

export const COPILOT_NAME = 'GitHub Copilot'
const COPILOT_URL = 'https://github.com/features/copilot'
const COPILOT_COMMITS_NOTE =
  "Copilot commits come from GitHub's commit search: commits by the Copilot coding agent plus commits with a 'Co-authored-by: Copilot' trailer. Search includes merge commits, and a commit with both counts twice"

function computeCopilot(raw: RepoRaw): RepoCopilot {
  const source = raw.copilot ?? null
  const agentCommits = countStat(source?.agentCommits ?? null, 'commits by the Copilot coding agent')
  const coAuthoredCommits = countStat(source?.coAuthoredCommits ?? null, 'commits co-authored with Copilot')
  const parts = [agentCommits, coAuthoredCommits]
  const known = parts.filter((part) => part.provenance !== 'unavailable')
  const total = sum(known.map((part) => part.value))
  const commits: RepoStat<number> =
    known.length === 0
      ? unavailable(0)
      : known.length < parts.length || known.some((part) => part.atLeast)
        ? atLeast(total, COPILOT_COMMITS_NOTE)
        : agentCommits.value > 0 && coAuthoredCommits.value > 0
          ? estimated(total, COPILOT_COMMITS_NOTE)
          : exact(total)

  const prs = source?.agentPullRequests ?? null
  const agentPullRequestsMerged: RepoStat<number> = !prs
    ? unavailable(0)
    : !prs.incomplete && prs.total <= prs.read
      ? exact(prs.merged)
      : atLeast(prs.merged, `Merged pull requests counted among the first ${prs.read.toLocaleString('en-US')} of ${prs.total.toLocaleString('en-US')} by the Copilot coding agent`)
  return {
    commits,
    agentCommits,
    coAuthoredCommits,
    agentPullRequests: countStat(prs, 'pull requests by the Copilot coding agent'),
    agentPullRequestsMerged,
    reviewedPullRequests: countStat(source?.reviewedPullRequests ?? null, 'pull requests reviewed by Copilot'),
  }
}

/**
 * Copilot's wall entry, from its commit search and any Copilot accounts GitHub listed; null when it didn't help.
 * `firstTime` is set when nothing from Copilot turned up in this repository before the year.
 */
function copilotContributor(copilot: RepoCopilot, listedCommits: number, firstTime: boolean): Contributor | null {
  const searched = copilot.commits.provenance === 'unavailable' ? 0 : copilot.commits.value
  const commits = Math.max(searched, listedCommits)
  if (commits <= 0) return null
  return { login: 'Copilot', avatarUrl: null, url: COPILOT_URL, commits, firstTime, kind: 'copilot' }
}

export const byContributorCommits = (a: Contributor, b: Contributor): number => b.commits - a.commits || a.login.localeCompare(b.login)

/** The wall in commit order, with Copilot's entry when it helped. */
const withCopilot = (wall: Contributor[], copilot: Contributor | null): Contributor[] =>
  (copilot ? [...wall, copilot] : [...wall]).sort(byContributorCommits)

/** Whether there is any GitHub Copilot activity worth a section. */
export function hasCopilot(stats: Pick<RepoStats, 'copilot'>): boolean {
  const c = stats.copilot
  return [c.commits, c.agentPullRequests, c.reviewedPullRequests].some((stat) => stat.provenance !== 'unavailable' && stat.value > 0)
}

function maxBy<T>(items: T[], value: (item: T) => number): T | null {
  let best: T | null = null
  let bestValue = 0
  for (const item of items) {
    const v = value(item)
    if (v > bestValue) {
      best = item
      bestValue = v
    }
  }
  return best
}

function longestRun(flags: boolean[]): number {
  let best = 0
  let run = 0
  for (const flag of flags) {
    run = flag ? run + 1 : 0
    if (run > best) best = run
  }
  return best
}

const WEEKLY_NOTE = 'GitHub keeps weekly numbers for past years, so days are grouped into weeks'
const BOUNDARY_NOTE = 'Contributor history uses Sunday-start weeks assigned by their Wednesday; dates at the report boundaries are approximate'

function contributorScanNote(sample: RawContributorSample, year: number, commits: RepoStat<number>): string {
  if (!sample.complete && !sample.commits) return 'GitHub could not check the dated commit history for co-authors'
  const coverage = sample.coAuthors === 'included' ? 'The scan includes authors and co-authors linked to GitHub profiles'
    : sample.coAuthors === 'partial' ? 'Some co-authors could not be linked to GitHub profiles or retrieved'
    : 'The scan only sees primary authors linked to GitHub profiles and may miss co-authors'
  return [
    `Checked ${sample.commits.toLocaleString('en-US')} dated default-branch commit${sample.commits === 1 ? '' : 's'} from ${year}, including merges`,
    coverage,
    sample.unidentified > 0 && 'Some commits had no linked primary author',
    !sample.complete ? 'Some commits were not scanned'
      : commits.provenance === 'exact' && sample.commits !== commits.value && 'The dated history differs from the reported commit total',
  ].filter(Boolean).join('. ')
}

export function computeRepoStats(raw: RepoRaw): RepoStats {
  const { year, through } = raw
  const start = yearStart(year)
  const end = `${year}-12-31`
  const created = utcDate(raw.repo.createdAt) ?? start
  const weekStarts = yearWeekStarts(year, through)
  const weekSet = new Set(weekStarts)

  const daily = dailyFromCommitActivity(raw)
  const people = peopleFromStats(raw, weekSet)
  const truncatedPeople = raw.contributorStatsCapped ?? ((raw.contributorStats?.length ?? 0) >= CONTRIBUTOR_STATS_CAP)
  const boundaryActivity = raw.contributorStats?.some((c) => c.weeks.some((w) => {
    const first = isoOfSeconds(w.w)
    const last = addDays(first, 6)
    return w.c > 0 && first <= through && last >= start && (first < start || last > through)
  })) ?? false

  // Weekly buckets: exact from daily data, otherwise summed from per-contributor weeks.
  let weekly: RepoStat<WeekBucket[]>
  if (daily) {
    weekly = exact([...daily.weeks].map(([start, commits]) => ({ start, commits })))
  } else if (raw.contributorStats) {
    const totals = new Map<IsoDate, number>()
    for (const c of raw.contributorStats) {
      for (const w of c.weeks) {
        const iso = isoOfSeconds(w.w)
        if (weekSet.has(iso)) totals.set(iso, (totals.get(iso) ?? 0) + w.c)
      }
    }
    const buckets = weekStarts.map((s) => ({ start: s, commits: totals.get(s) ?? 0 }))
    weekly = truncatedPeople
      ? sampled(buckets, `Weekly commits from the ${CONTRIBUTOR_STATS_CAP} largest contributors; GitHub doesn't list more`)
      : exact(buckets)
  } else {
    weekly = unavailable([])
  }
  const buckets = weekly.value

  // Commits.
  let commits: RepoStat<number>
  if (daily) commits = exact(sum([...daily.days.values()]))
  else if (raw.commits) {
    const count = countStat(raw.commits, 'commits')
    commits = { ...count, note: [count.note, 'Commit search includes merge commits; GitHub repository statistics exclude them'].filter(Boolean).join('. ') }
  }
  else if (weekly.provenance !== 'unavailable') {
    const total = sum(buckets.map((b) => b.commits))
    commits = boundaryActivity ? estimated(total, BOUNDARY_NOTE)
      : weekly.provenance === 'exact' ? exact(total) : sampled(total, weekly.note)
  }
  else commits = unavailable(0)

  // Releases.
  const inYear = (raw.releases ?? [])
    .map((r) => ({ release: r, date: utcDate(r.publishedAt) }))
    .filter((r): r is { release: typeof r.release; date: IsoDate } => !!r.date && r.date >= start && r.date <= through)
    .sort((a, b) => a.date.localeCompare(b.date) || a.release.tag.localeCompare(b.release.tag))
  const releaseEntries: ReleaseEntry[] = inYear.map(({ release, date }) => ({
    tag: release.tag,
    name: release.name || release.tag,
    date,
    prerelease: release.prerelease,
    url: release.url,
  }))
  let releases: RepoStat<ReleaseEntry[]>
  let releaseCount: RepoStat<number>
  if (!raw.releases) {
    releases = unavailable([])
    releaseCount = unavailable(0)
  } else if (raw.releasesTruncated) {
    const note = 'This repository has too many releases to reach this year, so the list may be incomplete'
    releases = releaseEntries.length === 0 ? unavailable([], note) : atLeast(releaseEntries, note)
    releaseCount = releaseEntries.length === 0 ? unavailable(0, note) : atLeast(releaseEntries.length, note)
  } else {
    releases = exact(releaseEntries)
    releaseCount = exact(releaseEntries.length)
  }

  // People. GitHub Copilot gets a single combined entry; other bots are counted but left off the wall.
  // In a repository created this year everyone is new, so nobody is flagged as a newcomer.
  const copilot = computeCopilot(raw)
  const freshRepo = created >= start && created <= end
  const active = people?.filter((p) => p.yearCommits > 0) ?? []
  const humans = active.filter((p) => !p.isBot && !isCopilotLogin(p.login))
  const sample = raw.contributorSample
  const checkedCoAuthors = sample?.complete && sample.coAuthors === 'included'
  const datedPeople = sample?.contributors ?? []
  const datedHumans: Contributor[] = datedPeople
    .filter((c) => !c.isBot && !isCopilotLogin(c.login))
    .map((c) => ({ login: c.login, avatarUrl: c.avatarUrl, url: profileUrl(c.login), commits: c.contributions, firstTime: false }))
  const datedCopilot = sum(datedPeople.filter((c) => isCopilotLogin(c.login)).map((c) => c.contributions))
  const bots = new Set([...active, ...datedPeople].filter((p) => p.isBot && !isCopilotLogin(p.login)).map((p) => p.login.toLowerCase()))

  const sampleNote = sample ? contributorScanNote(sample, year, commits) : ''
  // The fallback commit total sums these same weekly rows, so it cannot verify their coverage.
  const annualCount = daily || raw.commits?.incomplete === false ? commits.value : null
  const unverifiedWeeks = !sample && !truncatedPeople && !boundaryActivity
    && sum(active.map((p) => p.yearCommits)) !== annualCount
  const historyNote = [
    boundaryActivity && BOUNDARY_NOTE,
    truncatedPeople && `GitHub's weekly statistics cover at most ${CONTRIBUTOR_STATS_CAP} contributors across the repository's history`,
    unverifiedWeeks && 'Weekly contributor counts exclude merges. We could not confirm that they cover every commit',
  ].filter(Boolean).join('. ')
  const peopleNote = [historyNote, sampleNote].filter(Boolean).join('. ')
  const asCount = (n: number, note: string, lowerBound: boolean): RepoStat<number> => boundaryActivity
    ? estimated(n, note) : lowerBound ? atLeast(n, note) : exact(n)

  // Copilot is new here when the search found nothing from it before the year, and no listed Copilot account is older.
  const prior = raw.copilot?.priorCommits
  const copilotFirstTime =
    !freshRepo &&
    !!prior && !prior.incomplete && prior.total === 0 &&
    !active.some((p) => isCopilotLogin(p.login) && p.firstWeek !== null && !weekSet.has(p.firstWeek))

  const toContributor = (p: Person): Contributor => ({
    login: p.login,
    avatarUrl: p.avatarUrl,
    url: profileUrl(p.login),
    commits: p.yearCommits,
    firstTime: !freshRepo && p.firstWeek !== null && weekSet.has(p.firstWeek),
  })

  let peopleSection: RepoPeople
  let contributors: RepoStat<number>
  let newContributors: RepoStat<number>
  if (people) {
    const listedCopilot = sum(active.filter((p) => isCopilotLogin(p.login)).map((p) => p.yearCommits))
    const copilotEntry = copilotContributor(copilot, Math.max(listedCopilot, datedCopilot), copilotFirstTime)
    const roster = new Map(datedHumans.map((p) => [p.login.toLowerCase(), p]))
    const verified = checkedCoAuthors && !sample.unidentified
      && sample.commits === annualCount
      && humans.every((p) => (roster.get(p.login.toLowerCase())?.commits ?? 0) >= p.yearCommits)
    const qualified = truncatedPeople || unverifiedWeeks || (!!sample && !verified)
    for (const p of humans) {
      const key = p.login.toLowerCase()
      const dated = roster.get(key)
      // Weekly stats and dated credits overlap. Never add them together.
      roster.set(key, { ...toContributor(p), avatarUrl: p.avatarUrl ?? dated?.avatarUrl ?? null, commits: Math.max(p.yearCommits, dated?.commits ?? 0) })
    }
    const wall = withCopilot([...roster.values()], copilotEntry)
    peopleSection = {
      contributors: qualified ? sampled(wall, peopleNote) : boundaryActivity ? estimated(wall, peopleNote) : exact(wall, peopleNote),
      scope: 'year',
      bots: bots.size,
      truncated: sample ? !sample.complete : truncatedPeople,
    }
    contributors = qualified && !wall.length ? unavailable(0, peopleNote) : asCount(wall.length, peopleNote, qualified)
    const newcomers = wall.filter((p) => p.firstTime).length
    const missingHistory = qualified || roster.size > humans.length
    const newcomerNote = [historyNote, missingHistory && 'Only contributors with known history can be confirmed as first-timers'].filter(Boolean).join('. ')
    newContributors = freshRepo ? unavailable(0)
      : missingHistory && newcomers === 0 ? unavailable(0, newcomerNote) : asCount(newcomers, newcomerNote, missingHistory)
  } else if (sample) {
    const copilotEntry = copilotContributor(copilot, datedCopilot, copilotFirstTime)
    const wall = withCopilot(datedHumans, copilotEntry)
    const empty = sample.complete && !commits.value && sample.commits === 0 && sample.coAuthors !== 'partial' && wall.length === 0
    peopleSection = {
      contributors: empty ? exact([], sampleNote) : sampled(wall, sampleNote),
      scope: 'year',
      bots: bots.size,
      truncated: !sample.complete,
    }
    contributors = wall.length > 0 ? atLeast(wall.length, sampleNote) : empty ? exact(0, sampleNote) : unavailable(0, sampleNote)
    newContributors = unavailable(0, 'First-time contributors need the full contribution history, not just this year')
  } else {
    peopleSection = { contributors: unavailable([]), scope: 'year', bots: 0, truncated: false }
    contributors = unavailable(0)
    newContributors = unavailable(0)
  }
  if (checkedCoAuthors) peopleSection.coAuthorScanVersion = CO_AUTHOR_SCAN_VERSION

  // Stars and forks.
  const stars = raw.stars
  const starsGained: RepoStat<number> = !stars
    ? unavailable(0, "n/a: GitHub's star history was not available for this repository")
    : exact(stars.gained)
  const forks = raw.forksGained
  const forksGained: RepoStat<number> = !forks
    ? unavailable(0, 'n/a: GitHub only lists forks newest first, so this year is out of quick reach')
    : forks.atLeast
      ? atLeast(forks.gained, 'Counts forks that still exist, newest first; there are more than this')
      : exact(forks.gained, 'Counts forks that still exist')

  const totals: RepoTotals = {
    commits,
    pullRequestsOpened: countStat(raw.prsOpened, 'pull requests'),
    pullRequestsMerged: countStat(raw.prsMerged, 'merged pull requests'),
    pullRequestsClosedUnmerged: countStat(raw.prsClosedUnmerged, 'closed pull requests'),
    issuesOpened: countStat(raw.issuesOpened, 'issues'),
    issuesClosed: countStat(raw.issuesClosed, 'closed issues'),
    releases: releaseCount,
    contributors,
    newContributors,
    starsGained,
    forksGained,
  }

  const activity = computeActivity(raw, daily, weekly, commits.provenance !== 'unavailable' && commits.value === 0)

  const merge = speedStat(raw.mergedSample, raw.prsMerged, 'merged pull requests')
  const close = speedStat(raw.closedIssueSample, raw.issuesClosed, 'closed issues')
  const speed: RepoSpeed = {
    medianMergeHours: merge.median,
    mergedWithinDay: merge.withinDay,
    medianIssueCloseHours: close.median,
    medianFirstResponseHours: unavailable(null, "n/a: it needs every issue's timeline, which would use up the request budget"),
  }

  // Languages.
  let languages: RepoStat<LanguageSlice[]>
  if (!raw.languages) languages = unavailable([])
  else {
    const entries = Object.entries(raw.languages)
      .filter(([, bytes]) => bytes > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const total = sum(entries.map(([, bytes]) => bytes))
    const slices: LanguageSlice[] = entries.slice(0, MAX_LANGUAGE_SLICES).map(([name, bytes]) => ({ name, bytes, share: bytes / total }))
    const rest = entries.slice(MAX_LANGUAGE_SLICES)
    if (rest.length > 0) {
      const bytes = sum(rest.map(([, b]) => b))
      slices.push({ name: 'Other', bytes, share: bytes / total })
    }
    languages = exact(slices)
  }

  return finishReport({
    schemaVersion: REPO_SCHEMA_VERSION,
    repo: {
      ...raw.repo,
      fullName: `${raw.repo.owner}/${raw.repo.name}`,
      url: `https://github.com/${raw.repo.owner}/${raw.repo.name}`,
    },
    year,
    through,
    isPartialYear: through < end,
    notYetCreated: created > end,
    totals,
    activity,
    starHistory: raw.starHistory ?? { year: raw.stars?.series ?? null, lifetime: null },
    people: peopleSection,
    copilot,
    speed,
    languages,
    releases,
    warnings: [...raw.warnings],
    budget: raw.budget,
    generatedAt: raw.collectedAt,
    demo: raw.demo ?? false,
  })
}

function finishReport(facts: Omit<RepoStats, 'personality' | 'notes'>): RepoStats {
  const { activity, people, repo, speed, totals, year } = facts
  const { commits, contributors, newContributors, starsGained } = totals
  const hours = activity.hours.value
  const hourTotal = hours ? sum(hours) : 0
  const night = hours && hourTotal > 0 ? sum([22, 23, 0, 1, 2, 3, 4].map((h) => hours[h] ?? 0)) / hourTotal : null
  // Archetypes describe the people ("from just 2 people"), so Copilot's wall entry isn't counted as one here.
  const copilotCounted = people.contributors.value.some((c) => c.kind === 'copilot') ? 1 : 0
  const personality = pickPersonality({
    year,
    commits: commits.provenance === 'unavailable' ? null : commits.value,
    pullRequestsMerged: totals.pullRequestsMerged.provenance === 'unavailable' ? null : totals.pullRequestsMerged.value,
    medianMergeHours: speed.medianMergeHours.value,
    issuesOpened: totals.issuesOpened.provenance === 'unavailable' ? null : totals.issuesOpened.value,
    issuesClosed: totals.issuesClosed.provenance === 'unavailable' ? null : totals.issuesClosed.value,
    releases: totals.releases.value,
    contributors: contributors.provenance === 'unavailable' ? null : Math.max(0, contributors.value - copilotCounted),
    newContributors: newContributors.provenance === 'unavailable' ? null : newContributors.value,
    activeWeeks: activity.activeWeeks.provenance === 'unavailable' ? null : activity.activeWeeks.value,
    nightShare: night,
    starsGained: starsGained.provenance === 'unavailable' ? null : starsGained.value,
    stars: repo.stars,
    createdYear: Number((utcDate(repo.createdAt) ?? yearStart(year)).slice(0, 4)),
    archived: repo.archived,
  })
  return { ...facts, personality, notes: collectNotes(facts) }
}

function computeActivity(raw: RepoRaw, daily: Daily | null, weekly: RepoStat<WeekBucket[]>, quietYear: boolean): RepoActivity {
  const start = yearStart(raw.year)
  const buckets = weekly.value
  const weeklyOk = weekly.provenance !== 'unavailable'

  // Months and weekdays: exact when we have days, otherwise inferred.
  let months: RepoStat<number[]>
  let weekdays: RepoStat<number[] | null>
  let busiestDay: RepoStat<BusiestDay | null>
  let streak: RepoStat<{ unit: 'day' | 'week'; length: number } | null>
  if (daily) {
    const m = zeros(12)
    const wd = zeros(7)
    for (const [date, commits] of daily.days) {
      m[Number(date.slice(5, 7)) - 1]! += commits
      wd[weekdayOfIso(date)]! += commits
    }
    months = exact(m)
    weekdays = exact(wd)
    const top = maxBy([...daily.days.entries()].sort((a, b) => a[0].localeCompare(b[0])), ([, commits]) => commits)
    busiestDay = exact(top ? { date: top[0], commits: top[1] } : null)
    const run = longestRun(eachDay({ from: start, to: raw.through }).map((d) => (daily.days.get(d) ?? 0) > 0))
    streak = exact(run > 0 ? { unit: 'day' as const, length: run } : null)
  } else {
    if (weeklyOk) {
      const m = zeros(12)
      for (const b of buckets) m[Number(addDays(b.start, 3).slice(5, 7)) - 1]! += b.commits
      months = weekly.provenance === 'exact' ? estimated(m, WEEKLY_NOTE) : estimated(m, `${WEEKLY_NOTE}; from the largest contributors only`)
      const run = longestRun(buckets.map((b) => b.commits > 0))
      streak = { ...weekly, value: run > 0 ? { unit: 'week' as const, length: run } : null }
    } else {
      months = unavailable(zeros(12))
      streak = unavailable(null)
    }
    busiestDay = unavailable(null, 'n/a: GitHub only keeps day-by-day numbers for the most recent year')
    // The punch card is all-time, so a year without commits has no favourite day or hour to show.
    const card = quietYear ? null : raw.punchCard
    if (card && card.length > 0) {
      const wd = zeros(7)
      for (const [day, , commits] of card) if (day >= 0 && day <= 6) wd[day]! += commits
      weekdays = estimated(wd, "Based on the repository's long-term weekly rhythm, not just this year")
    } else weekdays = unavailable(null)
  }

  const hoursCard = quietYear ? null : raw.punchCard
  let hours: RepoStat<number[] | null>
  if (hoursCard && hoursCard.length > 0) {
    const h = zeros(24)
    for (const [, hour, commits] of hoursCard) if (hour >= 0 && hour <= 23) h[hour]! += commits
    hours = sum(h) > 0 ? estimated(h, "Based on the repository's long-term daily rhythm in each committer's local time, not just this year") : unavailable(null)
  } else hours = unavailable(null)

  const busiestWeek: RepoStat<WeekBucket | null> = weeklyOk ? { ...weekly, value: maxBy(buckets, (b) => b.commits) } : unavailable(null)
  const busiestMonth: RepoStat<{ month: number; commits: number } | null> =
    months.provenance === 'unavailable'
      ? unavailable(null)
      : (() => {
          const top = maxBy(months.value.map((commits, month) => ({ month, commits })), (m) => m.commits)
          return { ...months, value: top }
        })()
  const wdTotal = weekdays.value ? sum(weekdays.value) : 0
  const busiestWeekday: RepoStat<{ weekday: number; commits: number; share: number } | null> =
    weekdays.value && wdTotal > 0
      ? (() => {
          const top = maxBy(weekdays.value.map((commits, weekday) => ({ weekday, commits })), (d) => d.commits)!
          return { ...weekdays, value: { ...top, share: top.commits / wdTotal } }
        })()
      : unavailable(null)
  const busiestHour: RepoStat<{ hour: number; commits: number } | null> =
    hours.value && sum(hours.value) > 0
      ? (() => {
          const top = maxBy(hours.value.map((commits, hour) => ({ hour, commits })), (h) => h.commits)!
          return { ...hours, value: top }
        })()
      : unavailable(null)

  const activeWeeks: RepoStat<number> = weeklyOk ? { ...weekly, value: buckets.filter((b) => b.commits > 0).length } : unavailable(0)
  return { weekly, busiestDay, busiestWeek, busiestMonth, busiestWeekday, busiestHour, months, weekdays, hours, activeWeeks, streak }
}

/** Unique footnotes for every number that is not an exact count. */
function collectNotes(stats: Pick<RepoStats, 'totals' | 'activity' | 'people' | 'copilot' | 'speed'>): string[] {
  const candidates: RepoStat<unknown>[] = [
    stats.totals.commits,
    stats.totals.pullRequestsOpened,
    stats.totals.pullRequestsMerged,
    stats.totals.issuesOpened,
    stats.totals.issuesClosed,
    stats.totals.releases,
    stats.totals.contributors,
    stats.totals.newContributors,
    stats.totals.starsGained,
    stats.totals.forksGained,
    stats.activity.weekly,
    stats.activity.busiestDay,
    stats.activity.months,
    stats.activity.weekdays,
    stats.activity.hours,
    stats.people.contributors,
    ...(hasCopilot(stats)
      ? [stats.copilot.commits, stats.copilot.agentPullRequests, stats.copilot.agentPullRequestsMerged, stats.copilot.reviewedPullRequests]
      : []),
    stats.speed.medianMergeHours,
    stats.speed.medianIssueCloseHours,
    stats.speed.medianFirstResponseHours,
  ]
  const notes: string[] = []
  for (const stat of candidates) {
    if (stat.note && !notes.includes(stat.note)) notes.push(stat.note)
  }
  return notes
}
