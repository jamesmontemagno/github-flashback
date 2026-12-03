/// <reference types="node" />
/**
 * Live smoke test against the real GitHub API. Skipped unless `LIVE_GH` holds a token:
 *   $env:LIVE_GH = (gh auth token); npx vitest run src/data -t live
 */
import { describe, expect, it } from 'vitest'
import { collectAll } from './collect.ts'
import type { CollectProgress, Counted } from './types.ts'

const LIVE_TIMEOUT_MS = 240_000

const show = (counted: Counted) => `${counted.total}${counted.ok ? '' : ' (unavailable)'}${counted.incomplete ? ' (incomplete)' : ''}`

describe.skipIf(!process.env.LIVE_GH)('live GitHub', () => {
  it(
    'collects jamesmontemagno for 2025 (live)',
    async () => {
      const started = Date.now()
      const messages = new Set<string>()
      const timeline: string[] = []
      let lastDone = -1
      const onProgress = (progress: CollectProgress) => {
        if (progress.message) messages.add(progress.message.replace(/\d+s$/, 'Ns'))
        if (progress.done !== lastDone) {
          lastDone = progress.done
          timeline.push(`${progress.done}/${progress.total}@${Math.round((Date.now() - started) / 1000)}s`)
        }
      }
      const data = await collectAll(
        { username: 'jamesmontemagno', year: 2025, token: process.env.LIVE_GH, onProgress },
        { cache: null },
      )

      const { counts, copilot, calendar, samples } = data
      process.stdout.write(
        [
          `live collect: ${Math.round((Date.now() - started) / 1000)}s, ${data.rateLimit.requestsMade} GitHub requests`,
          `calendar: ${calendar.source}, ${calendar.days.length} days, previous year ${calendar.previousYearTotal}, year total ${calendar.days.reduce((sum, day) => sum + day.count, 0)}`,
          `commits ${show(counts.commits)} | PRs ${show(counts.pullRequests)} (merged ${show(counts.pullRequestsMerged)}) | issues ${show(counts.issuesOpened)} (closed ${show(counts.issuesClosed)})`,
          `reviews ${show(counts.reviews)} | commented ${show(counts.commentedThreads)} | OSS PRs ${show(counts.ossPullRequests)} | new repos ${show(counts.newRepos)} | stars given ${data.starsGiven.total}`,
          `copilot: agent PRs ${show(copilot.codingAgentPrs)} (merged ${show(copilot.codingAgentPrsMerged)}), reviewed ${show(copilot.reviewedByCopilot)}, trailer ${show(copilot.coAuthoredCommits)}`,
          `samples: ${samples.commits.length} commits, ${samples.pullRequests.length} PRs, ${samples.issues.length} issues, ${samples.commentedThreads.length} commented, ${samples.reviewedThreads.length} reviewed, ${copilot.codingAgentSample.length} agent PRs`,
          `sample commit date: ${samples.commits[0]?.authoredAt}`,
          `rate limit: core ${data.rateLimit.remaining}/${data.rateLimit.limit}, search ${data.rateLimit.search?.remaining}/${data.rateLimit.search?.limit}`,
          `waits: ${[...messages].join(' | ') || 'none'}`,
          `timeline: ${timeline.join(' ')}`,
          `warnings: ${data.warnings.length === 0 ? 'none' : data.warnings.join(' | ')}`,
        ].join('\n') + '\n',
      )

      expect(data.username.toLowerCase()).toBe('jamesmontemagno')
      expect(data.through).toBe('2025-12-31')
      expect(calendar.days).toHaveLength(365)
      expect(counts.commits.ok).toBe(true)
      expect(counts.commits.total).toBeGreaterThan(0)
      expect(samples.commits.length).toBeGreaterThan(0)
      expect(samples.commits[0]?.authoredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?[+-]\d{2}:\d{2}$/)
    },
    LIVE_TIMEOUT_MS,
  )
})
