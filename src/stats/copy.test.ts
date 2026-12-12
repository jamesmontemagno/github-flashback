import { describe, expect, it } from 'vitest'
import {
  SHARE_TEXT_MAX_LENGTH,
  altTextSummary,
  buildShareText,
  busiestDayLine,
  busiestMonthLine,
  chronotypeLine,
  commentedThreadsLabel,
  commitsHeadline,
  contributionsHeadline,
  copilotDetails,
  copilotLine,
  formatStatNumber,
  funFacts,
  provenanceLabel,
  streakLine,
} from './copy.ts'
import { sampleStatsWithLocalCopilot } from '../copilotCli/sample.ts'
import { FIXTURE_NOW, makeCollectedData, makeZeroActivityData } from './compute/fixtures.ts'
import { computeStats } from './compute/index.ts'
import { formatNumber } from './format.ts'
import type { Stat, WrappedStats } from './types.ts'

const stats = computeStats(makeCollectedData(), { now: FIXTURE_NOW })
const empty = computeStats(makeZeroActivityData(), { now: FIXTURE_NOW })
const URL = 'https://wrapped.example.com'
const exact = (value: number): Stat<number> => ({ value, provenance: 'exact' })

function withTotals(base: WrappedStats, totals: Partial<WrappedStats['totals']>): WrappedStats {
  return { ...base, totals: { ...base.totals, ...totals } }
}

describe('provenance helpers', () => {
  it('labels each provenance', () => {
    expect(provenanceLabel({ provenance: 'exact' })).toBe('')
    expect(provenanceLabel({ provenance: 'sampled' })).toBe('≈ estimated')
    expect(provenanceLabel({ provenance: 'estimated' })).toBe('≈ estimated')
    expect(provenanceLabel({ provenance: 'detected' })).toBe('detected')
    expect(provenanceLabel({ provenance: 'unavailable' })).toBe('n/a')
  })

  it('formats stat numbers with a hedge when they are not exact', () => {
    expect(formatStatNumber(exact(1234))).toBe('1,234')
    expect(formatStatNumber({ value: 1234, provenance: 'sampled' })).toBe('≈1,234')
    expect(formatStatNumber({ value: 0, provenance: 'unavailable' })).toBe('n/a')
  })

  it('marks lower bounds with a "+" instead of a hedge', () => {
    expect(formatStatNumber({ value: 6651, provenance: 'exact', atLeast: true })).toBe('6,651+')
    expect(formatStatNumber({ value: 904, provenance: 'sampled', atLeast: true })).toBe('904+')
    expect(formatStatNumber({ value: 0, provenance: 'unavailable', atLeast: true })).toBe('n/a')
    expect(provenanceLabel({ provenance: 'exact', atLeast: true })).toBe('at least')
  })

  it('always calls comments "conversations joined"', () => {
    expect(commentedThreadsLabel()).toBe('conversations joined')
  })
})

describe('buildShareText', () => {
  it('uses the exact share format', () => {
    const commits = stats.totals.commits.value
    const prs = stats.totals.pullRequests.value
    expect(stats.calendar.busiestDay?.date).toBe('2025-03-14')
    expect(buildShareText(stats, URL)).toBe(
      `My #GitHubFlashback 2025: ${formatNumber(commits)} commits, ${formatNumber(prs)} PRs, and my busiest day on March 14. Get yours: ${URL}`,
    )
  })

  it('preserves lower bounds and skips a misleading commit cadence', () => {
    const partial = withTotals(stats, { commits: { value: 1000, provenance: 'sampled', atLeast: true } })
    expect(buildShareText(partial, URL)).toContain('1,000+ commits')
    expect(funFacts(partial).join(' ')).not.toContain('a commit every')
  })

  it('singularises counts', () => {
    const one = withTotals(stats, { commits: exact(1), pullRequests: exact(1) })
    expect(buildShareText(one, URL)).toBe(`My #GitHubFlashback 2025: 1 commit, 1 PR, and my busiest day on March 14. Get yours: ${URL}`)
  })

  it('omits parts that are zero or unavailable', () => {
    const noPrs = withTotals(stats, { pullRequests: exact(0) })
    expect(buildShareText(noPrs, URL)).not.toMatch(/PR/)
    const unavailable = withTotals(stats, { commits: { value: 0, provenance: 'unavailable' } })
    const text = buildShareText(unavailable, URL)
    expect(text).not.toMatch(/commit/)
    expect(text).toMatch(/PRs and my busiest day on March 14\./)
    const noDay: WrappedStats = { ...stats, calendar: { ...stats.calendar, busiestDay: null } }
    expect(buildShareText(noDay, URL)).not.toMatch(/busiest day/)
  })

  it('stays kind and well-formed for a zero-activity user', () => {
    const text = buildShareText(empty, URL)
    expect(text).toBe(`My #GitHubFlashback 2025. Get yours: ${URL}`)
  })

  it('drops the link cleanly when there is no url', () => {
    const text = buildShareText(stats, '  ')
    expect(text).toMatch(/^My #GitHubFlashback 2025: .+\.$/)
    expect(text).not.toMatch(/Get yours/)
  })

  it('stays within 280 characters even with a very long url', () => {
    for (const length of [100, 200, 240]) {
      const url = `https://x.test/${'a'.repeat(length - 15)}`
      const huge = withTotals(stats, { commits: exact(123_456_789), pullRequests: exact(987_654) })
      const text = buildShareText(huge, url)
      expect(text.length).toBeLessThanOrEqual(SHARE_TEXT_MAX_LENGTH)
      expect(text.startsWith('My #GitHubFlashback 2025')).toBe(true)
      expect(text.endsWith(url)).toBe(true)
    }
  })
})

describe('headline lines', () => {
  it('describes the busiest day and month', () => {
    expect(busiestDayLine(stats)).toBe(
      `Your busiest day was March 14, with ${formatNumber(stats.calendar.busiestDay?.count ?? 0)} contributions.`,
    )
    expect(busiestMonthLine(stats)).toMatch(/^[A-Z][a-z]+ was your biggest month, with [\d,]+ contributions\.$/)
    const single: WrappedStats = {
      ...stats,
      calendar: { ...stats.calendar, busiestDay: { date: '2025-06-01', count: 1 } },
    }
    expect(busiestDayLine(single)).toBe('Your busiest day was June 1, with 1 contribution.')
  })

  it('stays upbeat with no busiest day or month', () => {
    expect(busiestDayLine(empty)).toMatch(/first contribution/)
    expect(busiestMonthLine(empty)).toMatch(/up for grabs/)
  })

  it('writes a commits headline for every provenance', () => {
    expect(commitsHeadline(stats)).toBe(`You made ${formatNumber(stats.totals.commits.value)} commits in 2025.`)
    expect(commitsHeadline(withTotals(stats, { commits: { value: 400, provenance: 'sampled' } }))).toBe('You made ≈400 commits in 2025.')
    expect(commitsHeadline(withTotals(stats, { commits: exact(1) }))).toBe('You made 1 commit in 2025.')
    expect(commitsHeadline(withTotals(stats, { commits: { value: 0, provenance: 'unavailable' } }))).toMatch(/hiding/)
    expect(commitsHeadline(empty)).toMatch(/clean slate/)
  })

  it('leads the header with contributions, falling back to commits when unknown', () => {
    expect(contributionsHeadline(withTotals(stats, { contributions: exact(1486) }))).toBe('You made 1,486 contributions in 2025.')
    expect(contributionsHeadline(withTotals(stats, { contributions: exact(1) }))).toBe('You made 1 contribution in 2025.')
    expect(contributionsHeadline(withTotals(stats, { contributions: exact(0) }))).toMatch(/no contributions/)
    expect(contributionsHeadline(withTotals(stats, { contributions: { value: 0, provenance: 'unavailable' } }))).toBe(commitsHeadline(stats))
  })

  it('describes streaks and the clock', () => {
    expect(streakLine(stats)).toMatch(/^Your longest streak was \d+ days in a row/)
    expect(streakLine(empty)).toMatch(/first streak/)
    expect(chronotypeLine({ ...stats, timing: { ...stats.timing, chronotype: 'night-owl', nightShare: 0.38 } })).toBe(
      '38% of your commits landed between 10pm and 5am.',
    )
    expect(chronotypeLine({ ...stats, timing: { ...stats.timing, chronotype: 'early-bird', morningShare: 0.3 } })).toMatch(/30% .* 5am and 9am/)
    expect(chronotypeLine({ ...stats, timing: { ...stats.timing, chronotype: 'daytime', peakHour: 14 } })).toMatch(/2pm/)
    expect(chronotypeLine({ ...stats, timing: { ...stats.timing, chronotype: 'unknown' } })).toMatch(/Not enough commits/)
  })
})

describe('funFacts', () => {
  it('is data-driven, unique, and capped', () => {
    const facts = funFacts(stats)
    expect(facts.length).toBeGreaterThanOrEqual(5)
    expect(facts.length).toBeLessThanOrEqual(12)
    expect(new Set(facts).size).toBe(facts.length)
    expect(facts.every((f) => f.trim().length > 0 && !/undefined|NaN|null/.test(f))).toBe(true)
    const activeShare = Math.round((stats.calendar.activeDays / stats.calendar.days.length) * 100)
    expect(facts).toContain(`You showed up on ${activeShare}% of days`)
    expect(facts.some((f) => /^That's a commit every /.test(f))).toBe(true)
    expect(facts.some((f) => /March 14|Pi Day|Christmas|New Year|Halloween|Valentine|Programmers|Leap/.test(f) || /contributed \d+/.test(f))).toBe(true)
  })

  it('computes the commit cadence from elapsed days', () => {
    const cadence = withTotals(stats, { commits: exact(2086) })
    expect(funFacts(cadence)).toContain("That's a commit every 4.2 hours")
  })

  it('gives zero-activity users kind, still-fun copy', () => {
    const facts = funFacts(empty)
    expect(facts.length).toBeGreaterThanOrEqual(2)
    expect(facts[0]).toMatch(/single commit/)
    expect(facts.join(' ')).not.toMatch(/lazy|slack|poor|bad|failed|nothing|NaN|undefined/i)
  })
})

describe('Copilot copy', () => {
  it('says Copilot is waiting when nothing was detected', () => {
    expect(copilotLine(empty)).toMatch(/^Copilot is waiting for you\./)
    expect(copilotDetails(empty)).toEqual([])
  })

  it('leads with the real signal when Copilot was used', () => {
    expect(stats.copilot.detected).toBe(true)
    expect(copilotLine(stats)).toBe("Copilot's coding agent worked on 2 pull requests with you, 1 merged.")
    const details = copilotDetails(stats)
    expect(details.length).toBeGreaterThanOrEqual(2)
    expect(details.join(' ')).toMatch(/co-author trailer/)
  })

  it('mentions premium usage and the favourite model', () => {
    const premium = computeStats(
      makeCollectedData({ boost: { copilotPremium: { totalRequests: 120, byModel: [{ model: 'gpt-4.1', requests: 120 }] } } }),
      { now: FIXTURE_NOW },
    )
    expect(copilotDetails(premium).join(' ')).toMatch(/120 premium requests, mostly with gpt-4\.1/)
  })

  it('leads with the visitor\'s own Copilot export when it is blended in', () => {
    const blended = sampleStatsWithLocalCopilot(2025)
    const [first, second, third] = copilotDetails(blended)
    expect(first).toMatch(/^[\d,]+ Copilot prompts across .+/)
    expect(second).toMatch(/tokens moved through your models$/)
    expect(third).toMatch(/was your most-used model$/)
    expect(copilotLine(blended)).toMatch(/^[\d,]+ Copilot prompts across .+\.$/)
    expect(copilotDetails(blended).join(' ')).not.toMatch(/NaN|undefined|null/)
  })
})

describe('altTextSummary', () => {
  it('summarises the whole flashback by default', () => {
    const alt = altTextSummary(stats)
    expect(alt).toMatch(/^GitHub Flashback 2025 for @octocat: /)
    expect(alt).toContain(formatNumber(stats.totals.commits.value))
    expect(alt).toContain(stats.archetype.title)
  })

  it('tailors the text to the card kind', () => {
    expect(altTextSummary(stats, 'languages')).toContain(stats.languages[0]?.name ?? 'unreachable')
    expect(altTextSummary(stats, 'top-repos')).toContain(stats.topRepos[0]?.fullName ?? 'unreachable')
    expect(altTextSummary(stats, 'streak')).toMatch(/longest streak/)
    expect(altTextSummary(stats, 'heatmap')).toMatch(/contribution calendar/)
    expect(altTextSummary(stats, 'busiest')).toContain('March 14')
    expect(altTextSummary(stats, 'clock')).toMatch(/commits|Not enough|sensible/)
    expect(altTextSummary(stats, 'copilot')).toContain(stats.copilot.archetype.title)
    expect(altTextSummary(stats, 'archetype')).toContain(stats.archetype.evidence[0] ?? 'unreachable')
    expect(altTextSummary(stats, 'something-new')).toBe(altTextSummary(stats))
  })

  it('stays kind for zero-activity users', () => {
    expect(altTextSummary(empty)).toMatch(/fresh canvas/)
    expect(altTextSummary(empty, 'languages')).toMatch(/not available yet/)
    expect(altTextSummary(empty, 'repos')).toMatch(/no repository activity yet/)
    expect(altTextSummary(empty, 'copilot')).toMatch(/waiting for you/i)
  })
})
