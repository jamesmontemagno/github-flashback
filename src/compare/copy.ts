/** Public data notice, share text, and alt text for comparisons. */
import type { CompareRow } from './rows.ts'
import type { Verdict } from './verdict.ts'
import { brandConfig } from '../brand/brand.config.ts'

export const comparePublicNotice = 'Both profiles use public data. Calendars can vary by viewer and include private contribution counts, not private repository details.'

/** The text always ends with the link so `buildNetworkIntent` can keep it intact when shortening for X. */
export function compareShareText(verdict: Verdict, year: number, url: string): string {
  return `Head to head, ${brandConfig.hashtag} ${year}: ${verdict.headline}. ${url}`
}

export function compareAlt(verdict: Verdict, year: number, rows: readonly CompareRow[]): string {
  const { a, b } = verdict.names
  const lines = rows.map((row) => `${row.label}: ${a} ${row.a.display}, ${b} ${row.b.display}`)
  return [`GitHub Flashback ${year} head to head: ${a} versus ${b}.`, `${verdict.headline}.`, lines.join('. ') + (lines.length ? '.' : '')]
    .filter(Boolean)
    .join(' ')
}
