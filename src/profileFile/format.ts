/**
 * Flashback data files: a developer profile's computed stats saved as JSON, so the report can be opened again later
 * without asking GitHub. The visitor's own AI usage import is never included. A file is only trusted after
 * `parseProfileFile` checks its envelope and the parts of the stats the report reads, and every link points at GitHub.
 */
import { brandConfig } from '../brand/brand.config.ts'
import { isValidUsername } from '../app/username.ts'
import { isSafeStatsTree } from '../share/publicSnapshot.ts'
import type { WrappedStats } from '../stats/types.ts'

export const PROFILE_FILE_FORMAT = 'github-flashback.profile/1'
/** A real file is a few hundred KB; this leaves room for long bios and many repositories. */
export const MAX_PROFILE_FILE_BYTES = 5 * 1024 * 1024

export interface ProfileFile {
  format: typeof PROFILE_FILE_FORMAT
  /** ISO timestamp of the download. */
  savedAt: string
  stats: WrappedStats
}

export function profileFileFor(stats: WrappedStats, savedAt: Date = new Date()): ProfileFile {
  const { localCopilot: _local, ...rest } = stats
  return { format: PROFILE_FILE_FORMAT, savedAt: savedAt.toISOString(), stats: rest }
}

export function profileFileName(stats: WrappedStats): string {
  return `${brandConfig.fileSlug}-${stats.year}-${stats.username}-data.json`
}

export class ProfileFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProfileFileError'
  }
}

const NOT_A_FLASHBACK = 'That is not a GitHub Flashback data file. Pick the .json you downloaded from a profile report.'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const numbers = (value: unknown, length: number) =>
  Array.isArray(value) && value.length === length && value.every((item) => typeof item === 'number' && Number.isFinite(item))

/** The fields every chapter, card, and video scene reads directly. */
function hasReportShape(stats: Record<string, unknown>): boolean {
  const { profile, totals, calendar, timing, prs, commitText, copilot, archetype, boost } = stats
  return (
    stats.schemaVersion === 1 &&
    typeof stats.username === 'string' &&
    isValidUsername(stats.username) &&
    Number.isInteger(stats.year) &&
    (stats.year as number) >= 2008 &&
    (stats.year as number) <= 2100 &&
    typeof stats.generatedAt === 'string' &&
    typeof stats.isPartialYear === 'boolean' &&
    typeof stats.through === 'string' &&
    ISO_DATE.test(stats.through) &&
    (stats.mode === 'public' || stats.mode === 'boost') &&
    isRecord(profile) &&
    typeof profile.login === 'string' &&
    typeof profile.avatarUrl === 'string' &&
    Array.isArray(profile.orgs) &&
    isRecord(totals) &&
    isRecord(totals.contributions) &&
    isRecord(calendar) &&
    Array.isArray(calendar.days) &&
    numbers(calendar.byMonth, 12) &&
    numbers(calendar.byWeekday, 7) &&
    isRecord(timing) &&
    numbers(timing.hourly, 24) &&
    isRecord(prs) &&
    Array.isArray(stats.topRepos) &&
    Array.isArray(stats.languages) &&
    isRecord(commitText) &&
    Array.isArray(stats.collaborators) &&
    isRecord(copilot) &&
    isRecord(copilot.archetype) &&
    isRecord(archetype) &&
    Array.isArray(archetype.evidence) &&
    (boost === null || isRecord(boost)) &&
    Array.isArray(stats.notes)
  )
}

/** Validates the text of a Flashback data file. Throws `ProfileFileError` with a message ready for the UI. */
export function parseProfileFile(text: string): ProfileFile {
  if (text.length > MAX_PROFILE_FILE_BYTES) throw new ProfileFileError('That file is too big to be a GitHub Flashback data file.')
  let value: unknown
  try {
    value = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    throw new ProfileFileError(NOT_A_FLASHBACK)
  }
  if (!isRecord(value) || typeof value.format !== 'string' || !value.format.startsWith('github-flashback.profile/')) {
    throw new ProfileFileError(NOT_A_FLASHBACK)
  }
  if (value.format !== PROFILE_FILE_FORMAT) {
    throw new ProfileFileError('This file was saved by a newer version of GitHub Flashback. Open it on the latest version of the site.')
  }
  const { savedAt, stats } = value
  if (typeof savedAt !== 'string' || !Number.isFinite(Date.parse(savedAt)) || !isRecord(stats) || 'localCopilot' in stats) {
    throw new ProfileFileError(NOT_A_FLASHBACK)
  }
  if (!hasReportShape(stats) || !isSafeStatsTree(stats)) throw new ProfileFileError(NOT_A_FLASHBACK)
  return { format: PROFILE_FILE_FORMAT, savedAt: new Date(savedAt).toISOString(), stats: stats as unknown as WrappedStats }
}
