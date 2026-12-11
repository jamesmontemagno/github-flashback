/**
 * Copilot signals. Every one of these is best-effort: a failure becomes `ok: false` (and a warning), never an error.
 *
 *  - Coding agent PRs: PRs authored by the `copilot-swe-agent` app that involve the user (assigned, mentioned, or
 *    commenting). Search cannot tell "assigned by you" from "you left a comment", so this is "involved with".
 *  - Reviewed by Copilot: the user's own PRs that Copilot's code reviewer reviewed.
 *  - Co-authored commits: a plain-text search for the `Co-authored-by: Copilot` trailer, so it is "detected",
 *    not exact.
 */
import { rangeQuery } from '../dates.ts'
import type { RawCopilot } from '../types.ts'
import { attempt, failedCount, type CollectContext } from './context.ts'
import { parsePr, searchCount, searchPage } from './search.ts'

const AGENT_SAMPLE = 100
const CODING_AGENT = 'app/copilot-swe-agent'
const CODE_REVIEWER = 'app/copilot-pull-request-reviewer'

export async function collectCopilot(ctx: CollectContext): Promise<RawCopilot> {
  const created = `created:${ctx.range}`
  const agentTerms = ['type:pr', `author:${CODING_AGENT}`, `involves:${ctx.login}`]

  const agentJob = attempt(ctx, 'your Copilot coding agent pull requests', () =>
    searchPage(
      ctx,
      { kind: 'issues', terms: [...agentTerms, created], perPage: AGENT_SAMPLE, sort: 'created', step: 'copilot' },
      parsePr,
    ),
  )
  const mergedJob = attempt(ctx, 'your merged Copilot coding agent pull requests', () =>
    searchCount(ctx, { kind: 'issues', terms: [...agentTerms, 'is:merged', created], step: 'copilot' }),
  )
  const reviewedJob = attempt(ctx, 'your pull requests reviewed by Copilot', () =>
    searchCount(ctx, {
      kind: 'issues',
      terms: ['type:pr', `author:${ctx.login}`, `reviewed-by:${CODE_REVIEWER}`, created],
      step: 'copilot',
    }),
  )
  const trailerJob = attempt(ctx, 'your Copilot co-authored commits', () =>
    searchCount(ctx, {
      kind: 'commits',
      terms: ['"Co-authored-by: Copilot"', `author:${ctx.login}`, `author-date:${rangeQuery(ctx.span)}`],
      step: 'copilot',
    }),
  )

  const [agent, merged, reviewed, trailer] = await Promise.all([agentJob, mergedJob, reviewedJob, trailerJob])
  return {
    codingAgentPrs: agent ? { total: agent.total, ok: true, incomplete: agent.incomplete } : failedCount(),
    codingAgentPrsMerged: merged ?? failedCount(),
    codingAgentSample: agent?.items ?? [],
    reviewedByCopilot: reviewed ?? failedCount(),
    coAuthoredCommits: trailer ?? failedCount(),
  }
}
