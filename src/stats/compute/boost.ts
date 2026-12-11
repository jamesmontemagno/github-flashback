/** Maps the collector's optional Boost data into the public `BoostStats` shape (only fields that are actually present). */
import type { RawBoost, RawBoostCoverageKey } from '../../data/types.ts'
import type { BoostStats } from '../types.ts'

const isCount = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

const PRIVATE_PR_TITLE = 'A pull request in a private repository'

/** True when a Boost run really produced data; `{}` and a lone "premium usage unavailable" do not count. */
export function hasBoostData(raw: RawBoost | null | undefined): raw is RawBoost {
  if (!raw) return false
  return (
    isCount(raw.privateContributions) ||
    isCount(raw.linesAdded) ||
    isCount(raw.linesDeleted) ||
    raw.biggestPr !== undefined ||
    raw.reviewOutcomes !== undefined ||
    raw.discussions !== undefined ||
    isCount(raw.reactionsReceived) ||
    (raw.copilotPremium !== undefined && raw.copilotPremium !== null) ||
    (raw.copilotCredits !== undefined && raw.copilotCredits !== null) ||
    (raw.exactCounts !== undefined && Object.values(raw.exactCounts).some(isCount)) ||
    (raw.calendarDays !== undefined && raw.calendarDays.length > 0)
  )
}

export function computeBoost(raw: RawBoost | null): BoostStats | null {
  if (!hasBoostData(raw)) return null
  // Strict public runs never collect private figures; dropping them here as well keeps that true for any stored or
  // hand-built raw data, so nothing private can reach a card, the video, or share text.
  const strict = raw.includesPrivate === false
  const out: BoostStats = {}
  if (raw.includesPrivate !== undefined) out.includesPrivate = raw.includesPrivate
  if (!strict && isCount(raw.privateContributions)) out.privateContributions = raw.privateContributions
  if (!strict && isCount(raw.restrictedContributions)) out.restrictedContributions = raw.restrictedContributions
  if (isCount(raw.linesAdded)) out.linesAdded = raw.linesAdded
  if (isCount(raw.linesDeleted)) out.linesDeleted = raw.linesDeleted
  if (raw.biggestPr && !(strict && raw.biggestPr.isPrivate === true)) {
    const { isPrivate, ...pr } = raw.biggestPr
    // Private repo names and PR titles must never reach a shareable surface (cards, video, screenshots).
    out.biggestPr = isPrivate === true ? { ...pr, title: PRIVATE_PR_TITLE, repo: '', url: '', isPrivate: true } : pr
  }
  if (raw.reviewOutcomes) out.reviewOutcomes = { ...raw.reviewOutcomes }
  if (raw.discussions) out.discussions = { ...raw.discussions }
  if (isCount(raw.reactionsReceived)) out.reactionsReceived = raw.reactionsReceived
  return Object.keys(out).length > 0 ? out : {}
}

const COVERAGE_SUBJECTS: Record<RawBoostCoverageKey, string> = {
  privateContributions: 'private contributions',
  pullRequests: 'pull requests (so lines changed and the biggest PR)',
  reviewOutcomes: 'reviews (so the approved / changes requested / commented split)',
  discussions: 'discussions',
  reactionsReceived: 'reactions received',
}

const COVERAGE_ORDER: RawBoostCoverageKey[] = ['privateContributions', 'pullRequests', 'reviewOutcomes', 'discussions', 'reactionsReceived']

/** One plain-language caveat per Boost figure that rests on capped or partly hidden data. */
export function computeBoostNotes(raw: RawBoost | null | undefined): string[] {
  if (!hasBoostData(raw) || !raw.partial) return []
  const strict = raw.includesPrivate === false
  const notes: string[] = []
  for (const key of COVERAGE_ORDER) {
    if (strict && key === 'privateContributions') continue
    const part = raw.partial[key]
    if (!part) continue
    const subject = COVERAGE_SUBJECTS[key]
    notes.push(
      part.total > part.of
        ? `Boost read ${part.of.toLocaleString('en-US')} of ${part.total.toLocaleString('en-US')} ${subject}, so those figures are lower bounds.`
        : `Boost's ${subject} may be incomplete: GitHub capped or hid some of them, so those figures are lower bounds.`,
    )
  }
  return notes
}
