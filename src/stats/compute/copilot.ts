/** The Copilot chapter: signals, premium usage, and the Copilot archetype. */
import type { CollectedData } from '../../data/types.ts'
import type { CopilotArchetypeId, CopilotStats, Totals } from '../types.ts'
import { detectedStat, estimateNote, estimatedStat, SKIPPED_NOTE, statFromCounted, uniquePrs, unavailableStat } from './shared.ts'

/** Thresholds, exported so docs/tests/UI copy can quote them. */
export const COPILOT_THRESHOLDS = {
  /** Autopilot: at least this many coding-agent PRs... */
  autopilotMinPrs: 10,
  /** ...or (with at least `autopilotShareMinPrs`) agent PRs worth this share of the user's own PR count. */
  autopilotShare: 0.25,
  autopilotShareMinPrs: 3,
  /** Reviewer-in-chief: Copilot reviewed at least this many of the user's PRs AND this share of them. */
  reviewerMinPrs: 5,
  reviewerShare: 0.4,
  /** Pair programmer: this many co-authored commits... */
  pairMinCommits: 10,
  /** ...or (with at least `pairShareMinCommits`) this share of the user's commits. */
  pairShare: 0.15,
  pairShareMinCommits: 3,
} as const

export interface CopilotSignals {
  agentPrs: number
  /** The user's own PR count, or null when the agent and review shares cannot be calculated. */
  userPrs: number | null
  reviewedByCopilot: number
  coAuthoredCommits: number
  /** Null when incomplete commit coverage would inflate the co-author share. */
  totalCommits: number | null
}

export type CopilotArchetype = CopilotStats['archetype']

const ARCHETYPES: Record<CopilotArchetypeId, Omit<CopilotArchetype, 'id'>> = {
  autopilot: {
    title: 'The Autopilot',
    tagline: 'You hand Copilot the keys and it actually lands the plane.',
  },
  'reviewer-in-chief': {
    title: 'The Review Captain',
    tagline: 'Every pull request of yours gets a second pair of very fast eyes.',
  },
  'pair-programmer': {
    title: 'The Pair Programmer',
    tagline: 'Two minds, one keyboard, zero awkward silences.',
  },
  'copilot-curious': {
    title: 'Copilot-Curious',
    tagline: "You've dipped a toe in. The water's warm.",
  },
  'app-native': {
    title: 'The App Native',
    tagline: 'The Copilot app is home base, and you let the agents do the heavy lifting.',
  },
  'terminal-native': {
    title: 'The Terminal Native',
    tagline: 'Prompt, enter, ship. Your Copilot lives right next to your shell prompt.',
  },
  'editor-loyalist': {
    title: 'The Editor Loyalist',
    tagline: 'VS Code is home, and Copilot is always one chat away.',
  },
  'surface-hopper': {
    title: 'The Surface Hopper',
    tagline: 'App, terminal, or editor: you meet Copilot wherever the work happens to be.',
  },
  'agent-wrangler': {
    title: 'The Agent Wrangler',
    tagline: 'One prompt from you sets a whole crew of agents in motion.',
  },
  none: {
    title: 'Copilot is waiting for you',
    tagline: 'No Copilot activity spotted in your public work this year. Pull up a chair!',
  },
}

export function copilotArchetypeFor(id: CopilotArchetypeId): CopilotArchetype {
  return { id, ...ARCHETYPES[id] }
}

/** Priority order when several qualify: Autopilot, then Reviewer-in-Chief, then Pair Programmer. */
export function classifyCopilot(signals: CopilotSignals): CopilotArchetype {
  const t = COPILOT_THRESHOLDS
  const { agentPrs, userPrs, reviewedByCopilot, coAuthoredCommits, totalCommits } = signals
  const hasSignal = agentPrs > 0 || reviewedByCopilot > 0 || coAuthoredCommits > 0

  const meetsShare = (count: number, threshold: number) => userPrs !== null && count / Math.max(userPrs, 1) >= threshold
  if (agentPrs >= t.autopilotMinPrs || (agentPrs >= t.autopilotShareMinPrs && meetsShare(agentPrs, t.autopilotShare))) {
    return copilotArchetypeFor('autopilot')
  }
  if (reviewedByCopilot >= t.reviewerMinPrs && meetsShare(reviewedByCopilot, t.reviewerShare)) {
    return copilotArchetypeFor('reviewer-in-chief')
  }
  const coAuthorShare = totalCommits !== null && totalCommits > 0 ? coAuthoredCommits / totalCommits : 0
  if (
    coAuthoredCommits >= t.pairMinCommits ||
    (coAuthoredCommits >= t.pairShareMinCommits && coAuthorShare >= t.pairShare)
  ) {
    return copilotArchetypeFor('pair-programmer')
  }
  return copilotArchetypeFor(hasSignal ? 'copilot-curious' : 'none')
}

function premiumStats(data: CollectedData): CopilotStats['premium'] {
  const premium = data.boost?.copilotPremium
  if (!premium) return null
  const byModel = [...premium.byModel].sort((a, b) => b.requests - a.requests)
  return {
    totalRequests: premium.totalRequests,
    favoriteModel: byModel[0]?.model ?? null,
    byModel,
  }
}

function creditStats(data: CollectedData): CopilotStats['credits'] {
  const credits = data.boost?.copilotCredits
  if (!credits) return null
  return { ...credits, byModel: [...credits.byModel].sort((a, b) => b.cost - a.cost) }
}

function topAgentRepos(data: CollectedData): CopilotStats['topAgentRepos'] {
  const counts = new Map<string, { fullName: string; count: number }>()
  for (const pr of uniquePrs(data.copilot.codingAgentSample)) {
    const key = pr.repo.toLowerCase()
    const entry = counts.get(key)
    if (entry) entry.count += 1
    else counts.set(key, { fullName: pr.repo, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.fullName.localeCompare(b.fullName, 'en'))
    .slice(0, 5)
}

export function computeCopilot(data: CollectedData, totals: Totals): CopilotStats {
  const raw = data.copilot
  const codingAgentPrs = statFromCounted(raw.codingAgentPrs, 'Pull requests from the Copilot coding agent that involve you')
  const codingAgentPrsMerged = statFromCounted(raw.codingAgentPrsMerged)
  const reviewedByCopilot = statFromCounted(raw.reviewedByCopilot, 'Your pull requests that Copilot code review looked at')
  const trailerNote = 'Detected from "Co-authored-by: Copilot" commit trailers; may miss commits Search cannot see'
  const { estimate: trailerEstimate } = raw.coAuthoredCommits
  const coAuthoredCommits = raw.coAuthoredCommits.ok
    ? trailerEstimate
      ? estimatedStat(raw.coAuthoredCommits.total, `${trailerNote}; ${estimateNote(trailerEstimate)}`)
      : detectedStat(raw.coAuthoredCommits.total, trailerNote)
    : unavailableStat(0, raw.coAuthoredCommits.skipped ? SKIPPED_NOTE : undefined)
  if (raw.coAuthoredCommits.ok && raw.coAuthoredCommits.incomplete && !trailerEstimate) coAuthoredCommits.atLeast = true

  const premium = premiumStats(data)
  const credits = creditStats(data)
  const detected =
    codingAgentPrs.value > 0 ||
    codingAgentPrsMerged.value > 0 ||
    reviewedByCopilot.value > 0 ||
    coAuthoredCommits.value > 0 ||
    (premium?.totalRequests ?? 0) > 0 ||
    (credits ? credits.tokensIn + credits.tokensOut + credits.cost > 0 : false)

  const archetype = classifyCopilot({
    agentPrs: codingAgentPrs.value,
    userPrs: totals.pullRequests.provenance === 'unavailable' ? null : totals.pullRequests.value,
    reviewedByCopilot: reviewedByCopilot.value,
    coAuthoredCommits: coAuthoredCommits.value,
    totalCommits: totals.commits.atLeast || totals.commits.provenance === 'unavailable' ? null : totals.commits.value,
  })

  return {
    detected,
    codingAgentPrs,
    codingAgentPrsMerged,
    reviewedByCopilot,
    coAuthoredCommits,
    topAgentRepos: topAgentRepos(data),
    premium,
    ...(credits ? { credits } : {}),
    // A premium-only user is still "curious": signals exist even if none cleared an archetype bar.
    archetype: detected && archetype.id === 'none' ? copilotArchetypeFor('copilot-curious') : archetype,
  }
}
