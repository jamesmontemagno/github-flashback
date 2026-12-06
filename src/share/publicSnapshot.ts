import type { WrappedStats } from '../stats/types.ts'

export interface PublicWrappedSnapshot {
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

const USERNAME = /^[A-Za-z0-9-]{1,39}$/
const COLOR = /^#[0-9a-f]{6}$/i
const nonNegativeInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const hasOnlyKeys = (value: object, keys: string[]) => Object.keys(value).every((key) => keys.includes(key))

export function isPublicWrappedSnapshot(value: unknown): value is PublicWrappedSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const snapshot = value as Partial<PublicWrappedSnapshot>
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

/** Builds the small public share contract; private-inclusive or locally blended results are never uploadable. */
export function publicSnapshotFor(stats: WrappedStats): PublicWrappedSnapshot {
  if (stats.boost?.includesPrivate === true || (stats.mode === 'boost' && stats.boost?.includesPrivate !== false)) {
    throw new Error('Private-inclusive Wrapped data cannot be published.')
  }
  const snapshot: PublicWrappedSnapshot = {
    schemaVersion: 1,
    username: stats.username,
    year: stats.year,
    generatedAt: stats.generatedAt,
    displayName: stats.profile.name,
    avatarUrl: stats.profile.avatarUrl,
    totals: {
      contributions: stats.totals.contributions.value,
      commits: stats.totals.commits.value,
      pullRequests: stats.totals.pullRequests.value,
      issuesOpened: stats.totals.issuesOpened.value,
      activeDays: stats.calendar.activeDays,
      longestStreakDays: stats.calendar.longestStreak.days,
    },
    languages: stats.languages.slice(0, 5).map(({ name, share, color }) => ({ name, share, color })),
    archetype: {
      title: stats.archetype.title,
      tagline: stats.archetype.tagline,
    },
  }
  if (!isPublicWrappedSnapshot(snapshot)) throw new Error('This Wrapped contains data that cannot be published.')
  return snapshot
}
