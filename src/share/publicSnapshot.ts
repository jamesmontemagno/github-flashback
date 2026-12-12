import type { WrappedStats } from '../stats/types.ts'

/** First public contract: a handful of totals for a short recap. Still readable so early links keep working. */
export interface PublicWrappedSnapshotV1 {
  schemaVersion: 1
  username: string
  year: number
  generatedAt: string
  displayName: string | null
  avatarUrl: string
  totals: {
    contributions: number
    commits: number
    pullRequests: number
    issuesOpened: number
    activeDays: number
    longestStreakDays: number
  }
  languages: { name: string; share: number; color: string }[]
  archetype: { title: string; tagline: string }
}

/** Current contract: the public-only stats, so the shared page can play the full video. */
export interface PublicWrappedSnapshotV2 {
  schemaVersion: 2
  username: string
  year: number
  generatedAt: string
  stats: WrappedStats
}

export type PublicWrappedSnapshot = PublicWrappedSnapshotV1 | PublicWrappedSnapshotV2

/** Upper bound for an uploaded snapshot; the broker enforces the same limit. */
export const MAX_PUBLIC_SNAPSHOT_BYTES = 131_072

const USERNAME = /^[A-Za-z0-9-]{1,39}$/
const COLOR = /^#[0-9a-f]{6}$/i
const nonNegativeInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const hasOnlyKeys = (value: object, keys: string[]) => Object.keys(value).every((key) => keys.includes(key))

export function isPublicWrappedSnapshot(value: unknown): value is PublicWrappedSnapshot {
  return isPublicWrappedSnapshotV1(value) || isPublicWrappedSnapshotV2(value)
}

const AVATAR = /^https:\/\/(avatars\.githubusercontent\.com|github\.com)\//
const SAFE_URL = /^https:\/\/(github\.com|avatars\.githubusercontent\.com)\//
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Bounded depth and strings, finite numbers, and every `*url` field points at GitHub. */
export function isSafeStatsTree(value: unknown): boolean {
  return safeTree(value, 'stats', 0)
}

function safeTree(value: unknown, key: string, depth: number): boolean {
  if (depth > 10) return false
  if (typeof value === 'string') {
    if (value.length > 2000) return false
    return !/url$/i.test(key) || SAFE_URL.test(value)
  }
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.length <= 1000 && value.every((item) => safeTree(item, key, depth + 1))
  if (isRecord(value)) return Object.entries(value).every(([k, v]) => safeTree(v, k, depth + 1))
  return false
}

export function isPublicWrappedSnapshotV2(value: unknown): value is PublicWrappedSnapshotV2 {
  if (!isRecord(value) || !hasOnlyKeys(value, ['schemaVersion', 'username', 'year', 'generatedAt', 'stats'])) return false
  const { schemaVersion, username, year, generatedAt, stats } = value
  if (
    schemaVersion !== 2 ||
    typeof username !== 'string' ||
    !USERNAME.test(username) ||
    !Number.isInteger(year) ||
    (year as number) < 2008 ||
    (year as number) > new Date().getUTCFullYear() + 1 ||
    typeof generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(generatedAt)) ||
    !isRecord(stats)
  ) {
    return false
  }
  const profile = stats.profile
  const copilot = stats.copilot
  return (
    stats.schemaVersion === 1 &&
    typeof stats.username === 'string' &&
    stats.username.toLowerCase() === username.toLowerCase() &&
    stats.year === year &&
    stats.mode === 'public' &&
    stats.boost === null &&
    !('localCopilot' in stats) &&
    isRecord(profile) &&
    typeof profile.avatarUrl === 'string' &&
    AVATAR.test(profile.avatarUrl) &&
    isRecord(stats.totals) &&
    isRecord(stats.calendar) &&
    Array.isArray(stats.languages) &&
    isRecord(stats.archetype) &&
    isRecord(copilot) &&
    copilot.premium === null &&
    !('credits' in copilot) &&
    safeTree(stats, 'stats', 0)
  )
}

function isPublicWrappedSnapshotV1(value: unknown): value is PublicWrappedSnapshotV1 {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const snapshot = value as Partial<PublicWrappedSnapshotV1>
  if (
    !hasOnlyKeys(snapshot, [
      'schemaVersion',
      'username',
      'year',
      'generatedAt',
      'displayName',
      'avatarUrl',
      'totals',
      'languages',
      'archetype',
    ]) ||
    snapshot.schemaVersion !== 1 ||
    typeof snapshot.username !== 'string' ||
    !USERNAME.test(snapshot.username) ||
    !Number.isInteger(snapshot.year) ||
    (snapshot.year as number) < 2008 ||
    (snapshot.year as number) > new Date().getUTCFullYear() + 1 ||
    typeof snapshot.generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(snapshot.generatedAt)) ||
    (snapshot.displayName !== null && (typeof snapshot.displayName !== 'string' || snapshot.displayName.length > 100)) ||
    typeof snapshot.avatarUrl !== 'string' ||
    !/^https:\/\/(avatars\.githubusercontent\.com|github\.com)\//.test(snapshot.avatarUrl) ||
    !snapshot.totals ||
    typeof snapshot.totals !== 'object' ||
    !snapshot.languages ||
    !Array.isArray(snapshot.languages) ||
    snapshot.languages.length > 5 ||
    !snapshot.archetype ||
    typeof snapshot.archetype.title !== 'string' ||
    snapshot.archetype.title.length > 80 ||
    typeof snapshot.archetype.tagline !== 'string' ||
    snapshot.archetype.tagline.length > 180
  ) {
    return false
  }
  const totals = snapshot.totals
  if (!hasOnlyKeys(totals, ['contributions', 'commits', 'pullRequests', 'issuesOpened', 'activeDays', 'longestStreakDays'])) return false
  if (
    !nonNegativeInt(totals.contributions) ||
    !nonNegativeInt(totals.commits) ||
    !nonNegativeInt(totals.pullRequests) ||
    !nonNegativeInt(totals.issuesOpened) ||
    !nonNegativeInt(totals.activeDays) ||
    !nonNegativeInt(totals.longestStreakDays)
  ) {
    return false
  }
  return (
    snapshot.languages.every(
      (language) =>
        typeof language === 'object' &&
        language !== null &&
        hasOnlyKeys(language, ['name', 'share', 'color']) &&
        typeof language.name === 'string' &&
        language.name.length > 0 &&
        language.name.length <= 40 &&
        typeof language.share === 'number' &&
        Number.isFinite(language.share) &&
        language.share >= 0 &&
        language.share <= 1 &&
        typeof language.color === 'string' &&
        COLOR.test(language.color),
    ) && hasOnlyKeys(snapshot.archetype, ['title', 'tagline'])
  )
}

/** Signed-in calendars can reflect the viewer's access even with private repository searches disabled. */
export function isPrivateInclusive(stats: WrappedStats): boolean {
  return stats.calendar.source === 'graphql' || stats.boost?.includesPrivate === true || (stats.mode === 'boost' && stats.boost?.includesPrivate !== false)
}

/**
 * The public copy of a Flashback report: Boost-only numbers, personal Copilot billing, and the visitor's local Copilot import
 * are dropped, so what's left is what anyone could see on GitHub.
 */
export function publicStatsFor(stats: WrappedStats): WrappedStats {
  if (isPrivateInclusive(stats)) throw new Error('Private-inclusive Flashback data cannot be published.')
  const { localCopilot: _local, fetchedAt: _fetched, ...rest } = stats
  const { credits: _credits, ...copilot } = stats.copilot
  return JSON.parse(
    JSON.stringify({ ...rest, mode: 'public', boost: null, yearHistory: null, yearOverYear: null, notes: [], copilot: { ...copilot, premium: null } }),
  ) as WrappedStats
}

/** Builds the public share contract; private-inclusive results are never uploadable. */
export function publicSnapshotFor(stats: WrappedStats): PublicWrappedSnapshotV2 {
  const snapshot: PublicWrappedSnapshotV2 = {
    schemaVersion: 2,
    username: stats.username,
    year: stats.year,
    generatedAt: stats.generatedAt,
    stats: publicStatsFor(stats),
  }
  if (!isPublicWrappedSnapshotV2(snapshot)) throw new Error('This Flashback contains data that cannot be published.')
  if (new TextEncoder().encode(JSON.stringify(snapshot)).length > MAX_PUBLIC_SNAPSHOT_BYTES) {
    throw new Error('This Flashback is too large to publish.')
  }
  return snapshot
}
