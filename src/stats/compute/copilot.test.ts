import { describe, expect, it } from 'vitest'
import { COPILOT_THRESHOLDS, classifyCopilot } from './copilot.ts'
import type { CopilotSignals } from './copilot.ts'
import { FIXTURE_NOW, counted, makeCollectedData, makePr, makeZeroActivityData } from './fixtures.ts'
import { computeStats } from './index.ts'

const base: CopilotSignals = { agentPrs: 0, userPrs: 40, reviewedByCopilot: 0, coAuthoredCommits: 0, totalCommits: 200 }
const id = (patch: Partial<CopilotSignals>) => classifyCopilot({ ...base, ...patch }).id

describe('classifyCopilot', () => {
  it('returns the zero-state "none" with kind copy when there is no signal', () => {
    const none = classifyCopilot(base)
    expect(none.id).toBe('none')
    expect(none.title).toMatch(/waiting for you/i)
    expect(none.tagline.length).toBeGreaterThan(10)
  })

  it('Autopilot: 10+ agent PRs, or at least 25% of your PRs (with a floor of 3)', () => {
    expect(id({ agentPrs: COPILOT_THRESHOLDS.autopilotMinPrs })).toBe('autopilot')
    expect(id({ agentPrs: 9, userPrs: 100 })).toBe('copilot-curious')
    expect(id({ agentPrs: 3, userPrs: 12 })).toBe('autopilot')
    expect(id({ agentPrs: 3, userPrs: 13 })).toBe('copilot-curious')
    expect(id({ agentPrs: 2, userPrs: 4 })).toBe('copilot-curious')
  })

  it('Reviewer-in-Chief: at least 5 reviewed PRs covering about 40% of your PRs', () => {
    expect(id({ reviewedByCopilot: 5, userPrs: 12 })).toBe('reviewer-in-chief')
    expect(id({ reviewedByCopilot: 5, userPrs: 13 })).toBe('copilot-curious')
    expect(id({ reviewedByCopilot: 4, userPrs: 4 })).toBe('copilot-curious')
  })

  it('Pair Programmer: 10+ co-authored commits, or 15% of your commits (with a floor of 3)', () => {
    expect(id({ coAuthoredCommits: 10 })).toBe('pair-programmer')
    expect(id({ coAuthoredCommits: 3, totalCommits: 20 })).toBe('pair-programmer')
    expect(id({ coAuthoredCommits: 3, totalCommits: 21 })).toBe('copilot-curious')
    expect(id({ coAuthoredCommits: 2, totalCommits: 10 })).toBe('copilot-curious')
  })

  it('prefers Autopilot, then Reviewer-in-Chief, then Pair Programmer', () => {
    expect(id({ agentPrs: 12, reviewedByCopilot: 30, coAuthoredCommits: 50 })).toBe('autopilot')
    expect(id({ reviewedByCopilot: 30, coAuthoredCommits: 50 })).toBe('reviewer-in-chief')
  })

  it('does not divide by zero with no PRs or commits', () => {
    expect(id({ userPrs: 0, totalCommits: 0, agentPrs: 1 })).toBe('copilot-curious')
  })
})

describe('computeCopilot', () => {
  const run = (overrides: Parameters<typeof makeCollectedData>[0]) =>
    computeStats(makeCollectedData(overrides), { now: FIXTURE_NOW }).copilot

  it('maps raw counts with provenance and finds the top agent repos', () => {
    const copilot = run({
      copilot: {
        codingAgentPrs: counted(12),
        codingAgentPrsMerged: counted(9),
        codingAgentSample: [
          makePr({ number: 1, repo: 'octocat/a' }),
          makePr({ number: 2, repo: 'octocat/b' }),
          makePr({ number: 3, repo: 'octocat/b' }),
        ],
        reviewedByCopilot: counted(0, { ok: false }),
        coAuthoredCommits: counted(4),
      },
    })
    expect(copilot.detected).toBe(true)
    expect(copilot.archetype.id).toBe('autopilot')
    expect(copilot.codingAgentPrs).toMatchObject({ value: 12, provenance: 'exact' })
    expect(copilot.reviewedByCopilot).toMatchObject({ value: 0, provenance: 'unavailable' })
    expect(copilot.coAuthoredCommits.provenance).toBe('detected')
    expect(copilot.topAgentRepos).toEqual([
      { fullName: 'octocat/b', count: 2 },
      { fullName: 'octocat/a', count: 1 },
    ])
  })

  it('is "detected" with the curious archetype for a light signal and zero-state otherwise', () => {
    expect(computeStats(makeCollectedData(), { now: FIXTURE_NOW }).copilot.archetype.id).toBe('copilot-curious')
    const none = computeStats(makeZeroActivityData(), { now: FIXTURE_NOW }).copilot
    expect(none.detected).toBe(false)
    expect(none.archetype.id).toBe('none')
    expect(none.premium).toBeNull()
    expect(none.topAgentRepos).toEqual([])
  })

  it('does not infer a PR share when conflicting search results hide the opened count', () => {
    const copilot = run({
      counts: { pullRequests: counted(2, { incomplete: true }), pullRequestsMerged: counted(50) },
      copilot: { codingAgentPrs: counted(3), reviewedByCopilot: counted(5) },
    })
    expect(copilot.archetype.id).toBe('copilot-curious')
  })

  it('treats premium-only usage as a Copilot signal', () => {
    const copilot = computeStats(
      makeZeroActivityData({ boost: { copilotPremium: { totalRequests: 5, byModel: [{ model: 'gpt-4.1', requests: 5 }] } } }),
      { now: FIXTURE_NOW },
    ).copilot
    expect(copilot.detected).toBe(true)
    expect(copilot.archetype.id).toBe('copilot-curious')
    expect(copilot.premium?.favoriteModel).toBe('gpt-4.1')
  })

  it('reports an unavailable trailer search as unavailable rather than zero-detected', () => {
    const copilot = run({ copilot: { coAuthoredCommits: counted(0, { ok: false }) } })
    expect(copilot.coAuthoredCommits).toMatchObject({ value: 0, provenance: 'unavailable' })
  })
})
