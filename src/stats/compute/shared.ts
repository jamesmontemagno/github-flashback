/** Small helpers shared by the compute modules: provenance mapping, de-duplication, repo-name utils. */
import type { CollectedData, Counted, CountEstimate, RawCommit, RawIssue, RawPr, RawThread } from '../../data/types.ts'
import { formatNumber } from '../format.ts'
import type { Provenance, Stat } from '../types.ts'

export const UNAVAILABLE_NOTE = "Couldn't be loaded (GitHub's rate limit or restricted data)"
export const INCOMPLETE_NOTE = 'GitHub search returned incomplete results, so the true total may be higher'
/** A figure a quick comparison does not collect. Unlike `UNAVAILABLE_NOTE`, nothing went wrong. */
export const SKIPPED_NOTE = 'Not collected for a quick comparison'

export const exactStat = <T>(value: T, note?: string): Stat<T> => withNote({ value, provenance: 'exact' }, note)
export const sampledStat = <T>(value: T, note?: string): Stat<T> => withNote({ value, provenance: 'sampled' }, note)
export const detectedStat = <T>(value: T, note?: string): Stat<T> => withNote({ value, provenance: 'detected' }, note)
export const estimatedStat = <T>(value: T, note?: string): Stat<T> => withNote({ value, provenance: 'estimated' }, note)
export const unavailableStat = <T>(value: T, note?: string): Stat<T> =>
  withNote({ value, provenance: 'unavailable' }, note ?? UNAVAILABLE_NOTE)

function withNote<T>(stat: Stat<T>, note: string | undefined): Stat<T> {
  return note ? { ...stat, note } : stat
}

/** How a projected commit count was reached, so the reader can judge how far to trust it. */
export function estimateNote({ matches, checked, distinct }: CountEstimate): string {
  const share = checked > 0 ? `${Math.round((distinct / checked) * 100)}% of the ${formatNumber(checked)} checked were distinct commits` : 'none were checked'
  return `Estimated from ${formatNumber(matches)} search matches: ${share}, so the real count could be higher or lower`
}

/**
 * `ok=false` -> unavailable (value 0), a projection -> estimated, `incomplete` -> sampled, otherwise exact.
 * `note` is attached to exact results; sampled/unavailable results get an explanatory note of their own.
 */
export function statFromCounted(counted: Counted, note?: string): Stat<number> {
  if (counted.skipped) return unavailableStat(0, SKIPPED_NOTE)
  if (!counted.ok) return unavailableStat(0)
  if (counted.estimate) return estimatedStat(counted.total, note ? `${note}; ${estimateNote(counted.estimate)}` : estimateNote(counted.estimate))
  if (counted.incomplete) return sampledStat(counted.total, note ? `${note}; ${INCOMPLETE_NOTE}` : INCOMPLETE_NOTE)
  return exactStat(counted.total, note)
}

const PROVENANCE_RANK: Record<Provenance, number> = {
  exact: 0,
  detected: 1,
  sampled: 2,
  estimated: 3,
  unavailable: 4,
}

/** The least trustworthy provenance of the inputs (used for values derived from several stats). */
export function worstProvenance(...values: Provenance[]): Provenance {
  let worst: Provenance = 'exact'
  for (const v of values) if (PROVENANCE_RANK[v] > PROVENANCE_RANK[worst]) worst = v
  return worst
}

export function repoOwner(fullName: string): string {
  const slash = fullName.indexOf('/')
  return slash < 0 ? fullName : fullName.slice(0, slash)
}

export function sameLogin(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

export function isOwnRepo(fullName: string, username: string): boolean {
  return sameLogin(repoOwner(fullName), username)
}

export function isBotLogin(login: string): boolean {
  const l = login.toLowerCase()
  return l.endsWith('[bot]') || l.endsWith('-bot') || KNOWN_BOTS.has(l)
}

/** GraphQL drops the `[bot]` suffix from app logins, so the common ones are listed by their bare slug. */
const KNOWN_BOTS = new Set([
  'copilot', 'copilot-swe-agent', 'copilot-pull-request-reviewer', 'github-actions', 'github-advanced-security',
  'dependabot', 'dependabot-preview', 'renovate', 'web-flow', 'ghost', 'codecov', 'netlify', 'vercel', 'sonarcloud',
  'azure-pipelines', 'mergify', 'imgbot', 'allcontributors', 'pre-commit-ci', 'coderabbitai', 'gemini-code-assist',
  'google-cla', 'microsoft-github-policy-service', 'snyk-io', 'socket-security', 'changeset-bot',
])

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    const k = key(item)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(item)
  }
  return out
}

export const uniqueCommits = (items: readonly RawCommit[]): RawCommit[] => uniqueBy(items, (c) => c.sha.toLowerCase())

export const uniquePrs = (items: readonly RawPr[]): RawPr[] => uniqueBy(items, (p) => `${p.repo.toLowerCase()}#${p.number}`)

export const uniqueIssues = (items: readonly RawIssue[]): RawIssue[] =>
  uniqueBy(items, (i) => `${i.repo.toLowerCase()}#${i.number}`)

export const uniqueThreads = (items: readonly RawThread[]): RawThread[] =>
  uniqueBy(items, (t) => `${t.repo.toLowerCase()}#${t.number}`)

/** The collector's samples with duplicates removed (overlapping search slices can return the same item twice). */
export interface CleanSamples {
  commits: RawCommit[]
  pullRequests: RawPr[]
  issues: RawIssue[]
  commentedThreads: RawThread[]
  reviewedThreads: RawThread[]
}

export function cleanSamples(data: CollectedData): CleanSamples {
  return {
    commits: uniqueCommits(data.samples.commits),
    pullRequests: uniquePrs(data.samples.pullRequests),
    issues: uniqueIssues(data.samples.issues),
    commentedThreads: uniqueThreads(data.samples.commentedThreads),
    reviewedThreads: uniqueThreads(data.samples.reviewedThreads),
  }
}

/** Subject line of a commit message. */
export function commitSubject(message: string): string {
  const nl = message.search(/\r?\n/)
  return (nl < 0 ? message : message.slice(0, nl)).trim()
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const upper = sorted[mid] as number
  return sorted.length % 2 === 1 ? upper : ((sorted[mid - 1] as number) + upper) / 2
}

export function sum(values: readonly number[]): number {
  let total = 0
  for (const v of values) total += v
  return total
}
