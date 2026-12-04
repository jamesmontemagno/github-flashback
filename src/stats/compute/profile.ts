/** Profile info plus account age and anniversary, all measured in UTC calendar dates. */
import type { CollectedData } from '../../data/types.ts'
import type { IsoDate, ProfileInfo } from '../types.ts'
import { isLeapYear, isoFromParts, parseIsoDate } from './dates.ts'

/** Whole years between the account creation date and `through`. */
export function accountAgeYears(createdAt: string, through: IsoDate): number {
  const created = parseIsoDate(createdAt)
  const end = parseIsoDate(through)
  if (!created || !end) return 0
  const beforeAnniversary = end.month < created.month || (end.month === created.month && end.day < created.day)
  return Math.max(0, end.year - created.year - (beforeAnniversary ? 1 : 0))
}

/** The account's anniversary inside `year` (null for the signup year or when it is still in the future). */
export function accountAnniversary(createdAt: string, year: number, through: IsoDate): ProfileInfo['anniversary'] {
  const created = parseIsoDate(createdAt)
  if (!created || year <= created.year) return null
  // Feb 29 signups celebrate on Feb 28 in non-leap years.
  const day = created.month === 2 && created.day === 29 && !isLeapYear(year) ? 28 : created.day
  const date = isoFromParts(year, created.month, day)
  return date <= through ? { date, years: year - created.year } : null
}

export function computeProfile(data: CollectedData): ProfileInfo {
  const p = data.profile
  return {
    login: p.login,
    id: p.id,
    name: p.name,
    avatarUrl: p.avatarUrl,
    htmlUrl: p.htmlUrl,
    bio: p.bio,
    company: p.company,
    location: p.location,
    createdAt: p.createdAt,
    followers: p.followers,
    following: p.following,
    publicRepos: p.publicRepos,
    publicGists: p.publicGists,
    accountAgeYears: accountAgeYears(p.createdAt, data.through),
    anniversary: accountAnniversary(p.createdAt, data.year, data.through),
    orgs: data.orgs.map((o) => ({ login: o.login, avatarUrl: o.avatarUrl })),
  }
}
