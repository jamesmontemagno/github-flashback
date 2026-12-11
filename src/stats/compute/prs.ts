/** Pull-request highlights: fastest merge, longest-lived PR, median merge time, hottest thread, open-source reach. */
import type { CollectedData, RawPr } from '../../data/types.ts'
import type { PrHighlight, PrStats, Stat, ThreadHighlight } from '../types.ts'
import type { CleanSamples } from './shared.ts'
import { exactStat, isOwnRepo, median, sampledStat, statFromCounted, unavailableStat } from './shared.ts'

const MS_PER_HOUR = 3_600_000

function hoursBetween(startMs: number, endMs: number): number | null {
  const hours = (endMs - startMs) / MS_PER_HOUR
  return Number.isFinite(hours) && hours >= 0 ? hours : null
}

interface Timed {
  pr: RawPr
  createdMs: number
  hours: number
}

function toHighlight({ pr, hours }: Timed): PrHighlight {
  return { title: pr.title, repo: pr.repo, number: pr.number, url: pr.url, hours }
}

/** Earliest-opened first, then lowest number, so ties are deterministic. */
function byAge(a: Timed, b: Timed): number {
  return a.createdMs - b.createdMs || a.pr.number - b.pr.number
}

function selectBest(list: readonly Timed[], better: (a: Timed, b: Timed) => boolean): Timed | null {
  let best: Timed | null = null
  for (const item of [...list].sort(byAge)) if (best === null || better(item, best)) best = item
  return best
}

/** End of the stats window for PRs that are still open: end of `through`, never later than collection time. */
function windowEndMs(data: CollectedData): number {
  const endOfThrough = Date.parse(`${data.through}T23:59:59.999Z`)
  const fetched = Date.parse(data.fetchedAt)
  return Number.isFinite(fetched) ? Math.min(endOfThrough, fetched) : endOfThrough
}

function threadOf(
  item: { title: string; repo: string; number: number; url: string; comments: number },
  kind: ThreadHighlight['kind'],
): ThreadHighlight {
  return { title: item.title, repo: item.repo, number: item.number, url: item.url, kind, comments: item.comments }
}

/** Most-commented thread across everything the user authored, commented on, or reviewed (first seen wins ties). */
function hottestThread(samples: CleanSamples): ThreadHighlight | null {
  const candidates: ThreadHighlight[] = [
    ...samples.pullRequests.map((p) => threadOf(p, 'pr')),
    ...samples.issues.map((i) => threadOf(i, 'issue')),
    ...samples.commentedThreads.map((t) => threadOf(t, t.kind)),
    ...samples.reviewedThreads.map((t) => threadOf(t, t.kind)),
  ]
  let best: ThreadHighlight | null = null
  for (const c of candidates) {
    if (c.comments > 0 && (best === null || c.comments > best.comments)) best = c
  }
  return best
}

function ossStats(data: CollectedData, samples: CleanSamples): { prs: Stat<number>; repos: Stat<number> } {
  const ossSample = samples.pullRequests.filter((p) => !isOwnRepo(p.repo, data.username))
  const repoCount = new Set(ossSample.map((p) => p.repo.toLowerCase())).size
  const totalPrs = data.counts.pullRequests
  const sampleIsComplete = totalPrs.ok && !totalPrs.incomplete && samples.pullRequests.length >= totalPrs.total

  const counted = data.counts.ossPullRequests
  let prs: Stat<number>
  if (counted.ok) prs = statFromCounted(counted)
  else if (samples.pullRequests.length > 0) prs = sampledStat(ossSample.length, 'Counted from your sampled pull requests')
  else prs = unavailableStat(0)

  const repos =
    samples.pullRequests.length === 0 && !totalPrs.ok
      ? unavailableStat(0)
      : sampleIsComplete
        ? exactStat(repoCount)
        : sampledStat(repoCount, `Distinct repos across ${samples.pullRequests.length} sampled pull requests`)
  return { prs, repos }
}

export function computePrs(data: CollectedData, samples: CleanSamples): PrStats {
  const endOfWindow = windowEndMs(data)

  const merged: Timed[] = []
  const lived: Timed[] = []
  for (const pr of samples.pullRequests) {
    const createdMs = Date.parse(pr.createdAt)
    const endMs = pr.mergedAt
      ? Date.parse(pr.mergedAt)
      : pr.state === 'closed' && pr.closedAt
        ? Date.parse(pr.closedAt)
        : endOfWindow
    const livedHours = hoursBetween(createdMs, endMs)
    if (livedHours !== null) lived.push({ pr, createdMs, hours: livedHours })
    if (pr.mergedAt) {
      const mergeHours = hoursBetween(createdMs, Date.parse(pr.mergedAt))
      if (mergeHours !== null) merged.push({ pr, createdMs, hours: mergeHours })
    }
  }

  const fastest = selectBest(merged, (a, b) => a.hours < b.hours)
  const longest = selectBest(lived, (a, b) => a.hours > b.hours)
  const oss = ossStats(data, samples)

  return {
    fastestMerge: fastest ? toHighlight(fastest) : null,
    longestLived: longest ? toHighlight(longest) : null,
    medianHoursToMerge: median(merged.map((m) => m.hours)),
    hottestThread: hottestThread(samples),
    ossPullRequests: oss.prs,
    ossRepos: oss.repos,
  }
}
