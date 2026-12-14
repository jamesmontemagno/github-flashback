/**
 * Stats engine entry point: `CollectedData` in, `WrappedStats` out. Pure and synchronous; the only clock
 * access is `opts.now` (defaults to `new Date()`), which decides `generatedAt` and `isPartialYear`.
 */
import type { CollectedData, Counted } from '../../data/types.ts'
import type { WrappedStats } from '../types.ts'
import { computeArchetype } from './archetypes.ts'
import { computeBoost, computeBoostNotes, hasBoostData } from './boost.ts'
import { computeCalendar } from './calendar.ts'
import { computeCollaborators } from './collaborators.ts'
import { computeCommitText } from './commitText.ts'
import { computeCopilot } from './copilot.ts'
import { computeLanguages } from './languages.ts'
import { computeNotes } from './notes.ts'
import { computePrs } from './prs.ts'
import { computeProfile } from './profile.ts'
import { activityByRepo } from '../../data/repoActivity.ts'
import { computeTopRepos } from './repos.ts'
import { cleanSamples } from './shared.ts'
import { computeTiming } from './timing.ts'
import { computeTotals } from './totals.ts'
import { computeYearOverYear } from './yearOverYear.ts'
import { computeYearHistory } from './yearHistory.ts'

export interface ComputeOptions {
  /** Injectable clock (tests, deterministic exports). */
  now?: Date
}

export function computeStats(raw: CollectedData, opts: ComputeOptions = {}): WrappedStats {
  const now = opts.now ?? new Date()
  // A Boost run that produced nothing (e.g. only "premium usage unavailable") is a public result.
  const boostData = hasBoostData(raw.boost) ? raw.boost : null
  const data = boostData === raw.boost ? raw : { ...raw, boost: null }
  const isPartialYear = data.year === now.getUTCFullYear()
  const samples = cleanSamples(data)

  // The search fallback only knows the days of the commits, pull requests, and issues that were read.
  const unread = (count: Counted, read: number) => !count.ok || count.incomplete || count.total > read
  const calendar = computeCalendar({
    year: data.year,
    through: data.through,
    days: data.calendar.days,
    source: data.calendar.source,
    partial:
      !data.counts.commits.ok ||
      data.counts.commits.incomplete ||
      unread(data.counts.pullRequests, samples.pullRequests.length) ||
      unread(data.counts.issuesOpened, samples.issues.length),
    isPartialYear,
  })
  const totals = computeTotals(data, calendar)
  const timing = computeTiming(samples.commits)
  const prs = computePrs(data, samples)
  const activity = activityByRepo(samples, data.repoCommitCounts)
  const topRepos = computeTopRepos(data, activity)
  const languages = computeLanguages(data, activity)
  const commitText = computeCommitText(samples.commits)
  const collaborators = computeCollaborators(data.username, samples.reviewedThreads, samples.commentedThreads)
  const copilot = computeCopilot(data, totals)
  const profile = computeProfile(data)
  const yearOverYear = computeYearOverYear(data.year, calendar.total, data.calendar.previousYearTotal)
  const archetype = computeArchetype({ profile, totals, calendar, timing, prs, topRepos, languages, collaborators })
  const notes = [
    ...computeNotes({
      data,
      isPartialYear,
      totals,
      calendar,
      copilot,
      yearOverYear,
      commitSampleSize: samples.commits.length,
    }),
    ...computeBoostNotes(boostData),
  ]

  return {
    schemaVersion: 1,
    username: data.username,
    year: data.year,
    generatedAt: now.toISOString(),
    fetchedAt: data.fetchedAt,
    isPartialYear,
    through: data.through,
    mode: boostData ? 'boost' : 'public',
    ...(data.quick ? { quick: true as const } : {}),
    profile,
    totals,
    calendar,
    yearOverYear,
    yearHistory: computeYearHistory(data.history, calendar.source === 'search-fallback' ? undefined : { year: data.year, total: calendar.total }),
    timing,
    prs,
    topRepos,
    languages,
    commitText,
    collaborators,
    copilot,
    archetype,
    boost: computeBoost(boostData),
    notes,
  }
}

export type { WrappedStats } from '../types.ts'
