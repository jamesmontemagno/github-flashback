import { describe, expect, it } from 'vitest'
import { GitHubClient, type ClientOptions } from '../client.ts'
import { AbortedError, InvalidTokenError } from '../errors.ts'
import type { DayCount } from '../../stats/types.ts'
import type { RawBoost } from '../types.ts'
import {
  createBoostFake,
  DEFAULT_EXPECTED,
  DEFAULT_PULL_REQUESTS,
  type BoostDocument,
  type BoostFakeOptions,
  type FakePullRequest,
} from '../__fixtures__/boostGraphql.ts'
import { jsonResponse } from '../__fixtures__/mockGitHub.ts'
import { collectBoost, isEmptyBoost, parseCreditUsage, parsePremiumUsage, reconcileBoost } from './boost.ts'
import { makeContext } from './context.ts'

const TOKEN = 'ghp_synthetic_token_value_123'
const SPAN = { from: '2025-01-01', to: '2025-12-31' }
const noSleep = () => Promise.resolve()

function setup(options: BoostFakeOptions = {}, client: ClientOptions = {}, login = 'monalisa', publicOnly = false) {
  const fake = createBoostFake(options)
  const warnings: string[] = []
  const rateLimited: boolean[] = []
  const ctx = makeContext(new GitHubClient({ fetch: fake.fetch, token: TOKEN, sleep: noSleep, ...client }), login, 2025, SPAN, {
    warn: (message) => {
      if (!warnings.includes(message)) warnings.push(message)
    },
    noteRateLimited: () => rateLimited.push(true),
    publicOnly,
  })
  return { fake, ctx, warnings, rateLimited }
}

/** A strictly public run: the token holder did not turn on "Include private contributions". */
const setupStrict = (options: BoostFakeOptions = {}, client: ClientOptions = {}) => setup(options, client, 'monalisa', true)

/** Fails one kind of request, answers everything else normally. */
const failing =
  (document: BoostDocument, response: () => Response): BoostFakeOptions['respond'] =>
  (request) =>
    request.document === document ? response() : undefined

const bulkPrs = (count: number): FakePullRequest[] =>
  Array.from({ length: count }, (_, i) => ({
    title: `Change ${i}`,
    url: `https://github.com/monalisa/demo/pull/${i + 1}`,
    additions: 10,
    deletions: 5,
    changedFiles: 1,
    reactions: 1,
    repo: 'monalisa/demo',
    isPrivate: false,
  }))

const sumDays = (boost: RawBoost) => (boost.calendarDays ?? []).reduce((total, day) => total + day.count, 0)

describe('collectBoost: happy path', () => {
  it('collects exact counts, the exact calendar and every Boost-only figure', async () => {
    const { ctx, fake, warnings } = setup()
    const boost = await collectBoost(ctx)

    expect(boost.exactCounts).toEqual({
      contributions: sumDays(boost),
      commits: 50,
      pullRequests: 4,
      issues: 6,
      reviews: 5,
    })
    expect(boost.calendarDays).toHaveLength(365)
    expect(boost.calendarDays?.[0]).toEqual({ date: '2025-01-01', count: 0, level: 0 })
    expect(boost.calendarDays?.[1]).toEqual({ date: '2025-01-02', count: 2, level: 2 })
    expect(boost.previousYearTotal).toBe(1234)
    expect(boost).toMatchObject({
      privateContributions: DEFAULT_EXPECTED.privateContributions,
      linesAdded: DEFAULT_EXPECTED.linesAdded,
      linesDeleted: DEFAULT_EXPECTED.linesDeleted,
      reactionsReceived: DEFAULT_EXPECTED.reactionsReceived,
      reviewOutcomes: DEFAULT_EXPECTED.reviewOutcomes,
      discussions: DEFAULT_EXPECTED.discussions,
    })
    expect(boost.biggestPr).toEqual({
      title: 'Rewrite engine',
      repo: 'octo-org/engine',
      url: 'https://github.com/octo-org/engine/pull/7',
      additions: 4000,
      deletions: 1500,
      changedFiles: 40,
      isPrivate: true,
    })
    expect(boost.copilotPremium).toEqual({
      totalRequests: 150,
      byModel: [
        { model: 'GPT-5', requests: 120 },
        { model: 'Claude Sonnet', requests: 30 },
      ],
    })
    expect(boost.partial).toBeUndefined()
    expect(warnings).toEqual([])
    expect(isEmptyBoost(boost)).toBe(false)

    // A handful of requests: summary, private, one page each, two discussion lists and billing.
    expect(fake.requests.map((request) => request.document).sort()).toEqual([
      'billing',
      'discussionsAnswered',
      'discussionsStarted',
      'issues',
      'private',
      'pullRequests',
      'reviews',
      'summary',
    ])
  })

  it('asks for the requested year only, plus the year before for the comparison', async () => {
    const { ctx, fake } = setup()
    await collectBoost(ctx)
    const [summary] = fake.ofDocument('summary')
    expect(summary.variables).toMatchObject({
      login: 'monalisa',
      from: '2025-01-01T00:00:00Z',
      to: '2025-12-31T23:59:59Z',
      pfrom: '2024-01-01T00:00:00Z',
      pto: '2024-12-31T23:59:59Z',
    })
    const [billing] = fake.ofDocument('billing')
    expect(billing.url.pathname).toBe('/users/monalisa/settings/billing/premium_request/usage')
    expect(billing.url.searchParams.get('year')).toBe('2025')
  })

  it('sends the token to api.github.com only, as POST for GraphQL and GET for billing', async () => {
    const { ctx, fake } = setup()
    await collectBoost(ctx)
    for (const request of fake.requests) {
      expect(request.url.origin).toBe('https://api.github.com')
      expect(request.headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
      expect(request.method).toBe(request.document === 'billing' ? 'GET' : 'POST')
    }
  })

  it('treats a year through today as a shorter window', async () => {
    const { ctx, fake } = setup({ dayCount: () => 1 })
    const boost = await collectBoost({ ...ctx, year: 2026, span: { from: '2026-01-01', to: '2026-03-12' } })
    expect(boost.calendarDays).toHaveLength(71)
    expect(boost.calendarDays?.at(-1)?.date).toBe('2026-03-12')
    expect(fake.ofDocument('summary')[0].variables.to).toBe('2026-03-12T23:59:59Z')
    expect(fake.ofDocument('summary')[0].variables.pfrom).toBe('2025-01-01T00:00:00Z')
  })
})

describe('collectBoost: paging and honesty about partial data', () => {
  it('pages through pull requests and finds the biggest one on a later page', async () => {
    const prs = bulkPrs(120)
    prs[110] = { ...prs[110], title: 'The big one', additions: 900, deletions: 100, changedFiles: 12 }
    const { ctx, fake } = setup({ pullRequests: prs, totals: { commits: 1, issues: 0, pullRequests: 120, reviews: 0 } })
    const boost = await collectBoost(ctx)

    expect(fake.ofDocument('pullRequests')).toHaveLength(3)
    expect(fake.ofDocument('pullRequests').map((request) => request.variables.after)).toEqual([null, 'c50', 'c100'])
    expect(boost.linesAdded).toBe(119 * 10 + 900)
    expect(boost.linesDeleted).toBe(119 * 5 + 100)
    expect(boost.biggestPr).toMatchObject({ title: 'The big one', additions: 900, deletions: 100, changedFiles: 12 })
    expect(boost.partial?.pullRequests).toBeUndefined()
  })

  it('caps pull request paging at 300 and flags the lines figures as a lower bound', async () => {
    const { ctx, fake } = setup({ pullRequests: bulkPrs(400) })
    const boost = await collectBoost(ctx)

    expect(fake.ofDocument('pullRequests')).toHaveLength(6)
    expect(boost.linesAdded).toBe(3000)
    expect(boost.partial?.pullRequests).toEqual({ of: 300, total: 400 })
    // Reactions rest on the same pull request list.
    expect(boost.partial?.reactionsReceived).toBeDefined()
  })

  it('marks reviews as partial when paging stops at the cap', async () => {
    const reviewStates = Array.from({ length: 350 }, (_, i) => (i % 2 === 0 ? 'APPROVED' : 'COMMENTED'))
    const { ctx, fake } = setup({ reviewStates })
    const boost = await collectBoost(ctx)

    expect(fake.ofDocument('reviews')).toHaveLength(3)
    expect(boost.reviewOutcomes).toEqual({ approved: 150, changesRequested: 0, commented: 150 })
    expect(boost.partial?.reviewOutcomes).toEqual({ of: 300, total: 350 })
  })

  it('stops reading discussions once a page reaches back before the year', async () => {
    const recent = Array.from({ length: 30 }, () => ({ createdAt: '2025-03-01T00:00:00Z', reactions: { totalCount: 0 } }))
    const old = Array.from({ length: 120 }, () => ({ createdAt: '2022-03-01T00:00:00Z', reactions: { totalCount: 0 } }))
    const { ctx, fake } = setup({ discussionsStarted: [...recent, ...old] })
    const boost = await collectBoost(ctx)

    expect(fake.ofDocument('discussionsStarted')).toHaveLength(1)
    expect(boost.discussions).toEqual({ started: 30, answered: 1 })
    expect(boost.partial?.discussions).toBeUndefined()
  })

  it('reports items GitHub hid behind SAML as a shortfall, with one explanatory warning', async () => {
    const hidden = { type: 'FORBIDDEN', message: 'Resource protected by organization SAML enforcement.' }
    const { ctx, warnings } = setup({
      pullRequests: [...DEFAULT_PULL_REQUESTS, null],
      repoShares: {
        commits: [{ isPrivate: false, count: 30 }, { isPrivate: true, count: 10 }, { isPrivate: false, count: 10, hidden: true }],
        issues: [{ isPrivate: false, count: 6 }],
        pullRequests: [{ isPrivate: false, count: 3 }, { isPrivate: true, count: 1 }],
        reviews: [{ isPrivate: false, count: 5 }],
      },
      errors: { private: [hidden], pullRequests: [hidden] },
    })
    const boost = await collectBoost(ctx)

    expect(boost.privateContributions).toBe(11)
    expect(boost.partial?.privateContributions).toEqual({ of: 55, total: 65 })
    expect(boost.partial?.pullRequests).toEqual({ of: 4, total: 5 })
    expect(warnings.filter((warning) => /SAML/.test(warning))).toHaveLength(1)
  })

  it('adds restricted (private, unreadable) contributions to the private total', async () => {
    const { ctx } = setup({ restricted: 40 })
    const boost = await collectBoost(ctx)
    expect(boost.privateContributions).toBe(DEFAULT_EXPECTED.privateContributions + 40)
    expect(boost.partial?.privateContributions).toBeUndefined()
  })
})

describe('collectBoost: private contributions on or off', () => {
  it('keeps every private figure when they are included', async () => {
    const { ctx, fake } = setup({ privateReviews: 2, privateIssues: 3 })
    const boost = await collectBoost(ctx)
    expect(boost.includesPrivate).toBe(true)
    expect(boost.privateContributions).toBe(DEFAULT_EXPECTED.privateContributions)
    expect(boost.linesAdded).toBe(DEFAULT_EXPECTED.linesAdded)
    expect(boost.biggestPr).toMatchObject({ title: 'Rewrite engine', isPrivate: true })
    expect(boost.reviewOutcomes).toEqual(DEFAULT_EXPECTED.reviewOutcomes)
    expect(boost.reactionsReceived).toBe(DEFAULT_EXPECTED.reactionsReceived)
    expect(boost.exactCounts).toMatchObject({ commits: 50, pullRequests: 4, issues: 6, reviews: 5 })
    expect(fake.ofDocument('private')).toHaveLength(1)
  })

  it('stays strictly public by default: no private query, no private totals, nothing from private repositories', async () => {
    const { ctx, fake, warnings } = setupStrict({ privateReviews: 2, privateIssues: 3, restricted: 40 })
    const boost = await collectBoost(ctx)

    expect(fake.ofDocument('private')).toHaveLength(0)
    expect(fake.requests.some((request) => JSON.stringify(request.variables).includes('restricted'))).toBe(false)
    expect(boost.includesPrivate).toBe(false)
    expect(boost).not.toHaveProperty('privateContributions')
    expect(boost.partial?.privateContributions).toBeUndefined()
    // Per-type totals include private work, so only the calendar sum survives.
    expect(boost.exactCounts).toEqual({ contributions: sumDays(boost) })
    expect(boost.calendarDays).toHaveLength(365)
    expect(boost.previousYearTotal).toBe(1234)
    // The only pull request left is public, so lines and the biggest PR come from public repositories alone.
    expect(boost.linesAdded).toBe(131)
    expect(boost.linesDeleted).toBe(51)
    expect(boost.biggestPr).toMatchObject({ title: 'Add widget', repo: 'monalisa/demo', isPrivate: false })
    expect(boost.reviewOutcomes).toEqual({ approved: 3, changesRequested: 0, commented: 0 })
    // 3 reactions on public pull requests, 4 on the three public issues and 5 on public discussions.
    expect(boost.reactionsReceived).toBe(3 + 4 + 5)
    expect(JSON.stringify(boost)).not.toMatch(/octo-org|engine/)
    expect(warnings).toEqual([])
  })

  it('drops a node whose visibility GitHub did not say, instead of trusting it', async () => {
    const unknown = { ...DEFAULT_PULL_REQUESTS[0], title: 'Mystery', additions: 7000, isPrivate: undefined as unknown as boolean }
    const { ctx } = setupStrict({ pullRequests: [DEFAULT_PULL_REQUESTS[0], unknown] })
    const boost = await collectBoost(ctx)
    expect(boost.biggestPr?.title).toBe('Add widget')
    expect(boost.linesAdded).toBe(100)
  })

  it('still reads everything public: calendar, premium usage and public reviews', async () => {
    const { ctx } = setupStrict()
    const boost = await collectBoost(ctx)
    expect(boost.calendarDays).toHaveLength(365)
    expect(boost.copilotPremium?.totalRequests).toBe(150)
    expect(boost.reviewOutcomes).toEqual(DEFAULT_EXPECTED.reviewOutcomes)
    expect(boost.discussions).toEqual(DEFAULT_EXPECTED.discussions)
  })
})

describe('collectBoost: partial failure', () => {
  it('keeps everything else when one piece fails, and says what is missing', async () => {
    const { ctx, warnings } = setup({ respond: failing('pullRequests', () => jsonResponse({ message: 'Bad gateway' }, { status: 502 })) })
    const boost = await collectBoost(ctx)

    expect(boost.linesAdded).toBeUndefined()
    expect(boost.linesDeleted).toBeUndefined()
    expect(boost.biggestPr).toBeUndefined()
    expect(boost.exactCounts?.commits).toBe(50)
    expect(boost.reviewOutcomes).toEqual(DEFAULT_EXPECTED.reviewOutcomes)
    expect(boost.copilotPremium?.totalRequests).toBe(150)
    // Issue and discussion reactions were read, but the pull request ones were not.
    expect(boost.reactionsReceived).toBe(11)
    expect(boost.partial?.reactionsReceived).toBeDefined()
    expect(warnings).toEqual(["Couldn't get your pull request details: GitHub answered with HTTP 502."])
  })

  it('still returns the later pages read when a page fails midway', async () => {
    const { ctx, warnings } = setup({
      pullRequests: bulkPrs(120),
      respond: (request) =>
        request.document === 'pullRequests' && request.variables.after === 'c50' ? jsonResponse({ message: 'nope' }, { status: 400 }) : undefined,
    })
    const boost = await collectBoost(ctx)
    expect(boost.linesAdded).toBe(500)
    expect(boost.partial?.pullRequests).toEqual({ of: 50, total: 120 })
    expect(warnings).toEqual(["Couldn't get your pull request details: GitHub answered with HTTP 400."])
  })

  it('leaves out the exact calendar when the summary fails but keeps the rest', async () => {
    const { ctx, warnings } = setup({
      respond: failing('summary', () => jsonResponse({ errors: [{ type: 'NOT_FOUND', message: 'Could not resolve' }] })),
    })
    const boost = await collectBoost(ctx)
    expect(boost.calendarDays).toBeUndefined()
    expect(boost.exactCounts).toBeUndefined()
    expect(boost.previousYearTotal).toBeUndefined()
    expect(boost.privateContributions).toBe(DEFAULT_EXPECTED.privateContributions)
    expect(warnings).toEqual(["Couldn't get your exact contribution counts: GitHub answered with HTTP 404."])
  })

  it('is empty (and says so) when every GraphQL piece fails and there is no premium usage', async () => {
    const { ctx, warnings } = setup({
      respond: (request) =>
        request.document === 'billing' ? jsonResponse({ usageItems: [] }) : jsonResponse({ message: 'Service unavailable' }, { status: 503 }),
    })
    const boost = await collectBoost(ctx)
    expect(isEmptyBoost(boost)).toBe(true)
    expect(boost.copilotPremium).toBeNull()
    expect(warnings.length).toBeGreaterThanOrEqual(6)
  })
})

describe('collectBoost: tokens and rate limits', () => {
  it('rejects with InvalidTokenError when GitHub answers 401', async () => {
    const { ctx } = setup({ respond: () => jsonResponse({ message: 'Bad credentials' }, { status: 401 }) })
    await expect(collectBoost(ctx)).rejects.toBeInstanceOf(InvalidTokenError)
  })

  it('rejects with InvalidTokenError when only the billing call says 401', async () => {
    const { ctx } = setup({ respond: failing('billing', () => jsonResponse({ message: 'Bad credentials' }, { status: 401 })) })
    await expect(collectBoost(ctx)).rejects.toBeInstanceOf(InvalidTokenError)
  })

  it('degrades to a warning when GraphQL reports an exhausted budget as HTTP 200', async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600
    const { ctx, warnings, rateLimited } = setup({
      respond: (request) =>
        request.document === 'billing'
          ? undefined
          : jsonResponse(
              { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded for user ID 1.' }] },
              { headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'x-ratelimit-resource': 'graphql' } },
            ),
    })
    const boost = await collectBoost(ctx)
    expect(boost.exactCounts).toBeUndefined()
    expect(boost.copilotPremium?.totalRequests).toBe(150)
    expect(rateLimited.length).toBeGreaterThan(0)
    expect(warnings).toContain("Couldn't get your exact contribution counts: GitHub's rate limit was reached.")
  })

  it('cancels with AbortedError instead of turning the cancel into a warning', async () => {
    const controller = new AbortController()
    const { ctx, warnings } = setup({}, { signal: controller.signal })
    controller.abort()
    await expect(collectBoost(ctx)).rejects.toBeInstanceOf(AbortedError)
    expect(warnings).toEqual([])
  })

  it('never lets the token reach a warning, an error message or the returned data', async () => {
    const scenarios: Partial<BoostFakeOptions>[] = [
      {},
      { respond: failing('pullRequests', () => jsonResponse({ message: `Bad gateway for ${TOKEN}` }, { status: 502 })) },
      { billing: () => jsonResponse({ message: `Forbidden for ${TOKEN}` }, { status: 403 }) },
      { respond: failing('summary', () => jsonResponse({ errors: [{ type: 'FORBIDDEN', message: `nope ${TOKEN}` }] })) },
      { viewer: 'someone-else' },
    ]
    for (const scenario of scenarios) {
      const { ctx, warnings } = setup(scenario)
      const boost = await collectBoost(ctx)
      expect(JSON.stringify({ boost, warnings })).not.toContain(TOKEN)
    }

    const failures = [
      setup({ respond: () => jsonResponse({ message: `Bad credentials ${TOKEN}` }, { status: 401 }) }),
      setup({ respond: failing('billing', () => jsonResponse({ message: 'Bad credentials' }, { status: 401 })) }),
    ]
    for (const { ctx } of failures) {
      const error = await collectBoost(ctx).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(Error)
      expect(String((error as Error).message) + JSON.stringify(error)).not.toContain(TOKEN)
    }
  })
})

describe('collectBoost: premium requests', () => {
  it.each([
    [403, /Plan \(read\) permission/],
    [404, /organization may bill your seat/],
    [400, /doesn't report Copilot premium request usage/],
  ])('degrades to null with an explanation on HTTP %i without failing the run', async (status, pattern) => {
    const { ctx, warnings } = setup({ billing: () => jsonResponse({ message: 'no' }, { status }) })
    const boost = await collectBoost(ctx)
    expect(boost.copilotPremium).toBeNull()
    expect(boost.exactCounts?.commits).toBe(50)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(pattern)
  })

  it('is null without a warning when the account has no premium usage to report', async () => {
    const { ctx, warnings } = setup({ billing: () => jsonResponse({ timePeriod: { year: 2025 }, user: 'monalisa', usageItems: [] }) })
    const boost = await collectBoost(ctx)
    expect(boost.copilotPremium).toBeNull()
    expect(warnings).toEqual([])
  })

  it('treats a server error as a generic warning', async () => {
    const { ctx, warnings } = setup({ billing: () => jsonResponse({ message: 'oops' }, { status: 500 }) })
    const boost = await collectBoost(ctx)
    expect(boost.copilotPremium).toBeNull()
    expect(warnings).toEqual(["Couldn't get your Copilot premium request usage: GitHub answered with HTTP 500."])
  })
})

describe('collectBoost: Copilot AI credits', () => {
  const creditsResponse = () =>
    jsonResponse({
      usageItems: [
        { product: 'Copilot', model: 'GPT-5', tokenInput: 1000, tokenOutput: 400, grossAmount: 2.5 },
        { product: 'Copilot', model: 'Claude Sonnet', tokenInput: 3000, tokenOutput: 100, grossAmount: 4 },
      ],
    })

  it('adds tokens and cost per model, asking with the newer API version and the token on api.github.com only', async () => {
    const { ctx, fake, warnings } = setup({ credits: creditsResponse })
    const boost = await collectBoost(ctx)
    expect(boost.copilotCredits).toEqual({
      tokensIn: 4000,
      tokensOut: 500,
      cost: 6.5,
      byModel: [
        { model: 'Claude Sonnet', tokensIn: 3000, tokensOut: 100, cost: 4 },
        { model: 'GPT-5', tokensIn: 1000, tokensOut: 400, cost: 2.5 },
      ],
    })
    const [request] = fake.ofDocument('credits')
    expect(request.url.origin).toBe('https://api.github.com')
    expect(request.url.pathname).toBe('/users/monalisa/settings/billing/ai_credit/usage')
    expect(request.headers.get('x-github-api-version')).toBe('2026-03-10')
    expect(request.headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(warnings).toEqual([])
  })

  it('is not hidden by the private contributions switch: it is account billing, not repository activity', async () => {
    const { ctx } = setupStrict({ credits: creditsResponse })
    expect((await collectBoost(ctx)).copilotCredits?.cost).toBe(6.5)
  })

  it.each([
    ['an organization or enterprise seat (404)', () => jsonResponse({ message: 'Not Found' }, { status: 404 })],
    ['a missing permission (403)', () => jsonResponse({ message: 'Resource not accessible' }, { status: 403 })],
    ['an unsupported request (400)', () => jsonResponse({ message: 'nope' }, { status: 400 })],
    ['a server error (500)', () => jsonResponse({ message: 'oops' }, { status: 500 })],
    ['an empty answer', () => jsonResponse({ usageItems: [] })],
    ['an unexpected answer', () => jsonResponse({ unexpected: true })],
  ])('stays quiet for %s: no data, no warning, the rest of the run is untouched', async (_name, credits) => {
    const { ctx, warnings } = setup({ credits })
    const boost = await collectBoost(ctx)
    expect(boost.copilotCredits).toBeUndefined()
    expect(boost.copilotPremium?.totalRequests).toBe(150)
    expect(boost.exactCounts?.commits).toBe(50)
    expect(warnings).toEqual([])
  })

  it('still lets a rejected token fail the run', async () => {
    const { ctx } = setup({ credits: () => jsonResponse({ message: 'Bad credentials' }, { status: 401 }) })
    await expect(collectBoost(ctx)).rejects.toBeInstanceOf(InvalidTokenError)
  })

  it('is not counted as Boost data on its own being empty', () => {
    expect(isEmptyBoost({ copilotPremium: null, includesPrivate: false })).toBe(true)
    expect(isEmptyBoost({ copilotCredits: { tokensIn: 1, tokensOut: 1, cost: 0.1, byModel: [] }, includesPrivate: false })).toBe(false)
  })
})

describe('collectBoost: a token for someone else', () => {
  it('ignores the token and says so', async () => {
    const { ctx, warnings } = setup({ viewer: 'Someone-Else' })
    const boost = await collectBoost(ctx)
    expect(boost).toEqual({})
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(/different one/)
  })

  it('compares logins without regard to case', async () => {
    const { ctx } = setup({ viewer: 'MonaLisa' })
    const boost = await collectBoost(ctx)
    expect(boost.exactCounts?.commits).toBe(50)
  })
})

describe('parsePremiumUsage', () => {
  it('sums Copilot premium requests per model, biggest first, ignoring other products', () => {
    const usage = parsePremiumUsage({
      usageItems: [
        { product: 'Copilot', model: 'GPT-5', grossQuantity: 10.256, netQuantity: 0 },
        { product: 'Copilot', model: 'GPT-5', grossQuantity: 5, netQuantity: 5 },
        { product: 'Copilot', model: 'Claude', grossQuantity: 40 },
        { product: 'Actions', model: 'x', grossQuantity: 1000 },
        { product: 'Copilot', model: 'Zero', grossQuantity: 0 },
      ],
    })
    expect(usage).toEqual({
      totalRequests: 55.26,
      byModel: [
        { model: 'Claude', requests: 40 },
        { model: 'GPT-5', requests: 15.26 },
      ],
    })
  })

  it('falls back to net quantity and the SKU when the model is missing', () => {
    expect(parsePremiumUsage({ usageItems: [{ sku: 'Copilot Premium Request', netQuantity: 7 }] })).toEqual({
      totalRequests: 7,
      byModel: [{ model: 'Copilot Premium Request', requests: 7 }],
    })
  })

  it('is null when nothing was used and throws on an unexpected shape', () => {
    expect(parsePremiumUsage({ usageItems: [] })).toBeNull()
    expect(() => parsePremiumUsage({ nope: true })).toThrow(TypeError)
    expect(() => parsePremiumUsage(null)).toThrow(TypeError)
  })
})

describe('parseCreditUsage', () => {
  it('sums tokens and cost per model, biggest cost first, ignoring other products', () => {
    const usage = parseCreditUsage({
      usageItems: [
        { product: 'Copilot', model: 'GPT-5', tokenInput: 100.4, tokenOutput: 50, grossAmount: 1.005, netAmount: 0 },
        { product: 'Copilot', model: 'GPT-5', tokenInput: 100, tokenOutput: 0, grossAmount: 2 },
        { product: 'Copilot', model: 'Claude', tokenInput: 10, tokenOutput: 10, grossAmount: 0.5 },
        { product: 'Actions', model: 'x', tokenInput: 99999, grossAmount: 99 },
        { product: 'Copilot', model: 'Zero' },
      ],
    })
    expect(usage).toEqual({
      tokensIn: 210,
      tokensOut: 60,
      cost: 3.51,
      byModel: [
        { model: 'GPT-5', tokensIn: 200, tokensOut: 50, cost: 3.01 },
        { model: 'Claude', tokensIn: 10, tokensOut: 10, cost: 0.5 },
      ],
    })
  })

  it('falls back to the net amount and the SKU when the gross amount or model is missing', () => {
    expect(parseCreditUsage({ usageItems: [{ sku: 'Copilot AI Credit', tokenInput: 5, netAmount: 1.25 }] })).toEqual({
      tokensIn: 5,
      tokensOut: 0,
      cost: 1.25,
      byModel: [{ model: 'Copilot AI Credit', tokensIn: 5, tokensOut: 0, cost: 1.25 }],
    })
  })

  it('is null when nothing was used and throws on an unexpected shape', () => {
    expect(parseCreditUsage({ usageItems: [] })).toBeNull()
    expect(() => parseCreditUsage({ nope: true })).toThrow(TypeError)
    expect(() => parseCreditUsage(null)).toThrow(TypeError)
  })
})

describe('reconcileBoost', () => {
  const day = (date: string, count: number): DayCount => ({ date, count, level: count > 0 ? 1 : 0 })
  const exactDays = [day('2025-01-01', 100), day('2025-01-02', 100)]
  const boost = (over: Partial<RawBoost> = {}): RawBoost => ({
    calendarDays: exactDays,
    previousYearTotal: 50,
    exactCounts: { contributions: 200, commits: 150 },
    linesAdded: 9,
    ...over,
  })
  const publicCalendar = (total: number) => ({ days: [day('2025-01-01', total)], previousYearTotal: 70 })

  it('is nothing for a missing or empty Boost run', () => {
    const warn: string[] = []
    expect(reconcileBoost(null, null, (m) => warn.push(m))).toEqual({ boost: null, calendar: null })
    expect(reconcileBoost({}, null, (m) => warn.push(m))).toEqual({ boost: null, calendar: null })
    expect(reconcileBoost({ copilotPremium: null }, null, (m) => warn.push(m))).toEqual({ boost: null, calendar: null })
    expect(warn).toEqual([])
  })

  it('keeps Boost as is when it has no calendar', () => {
    const only = { linesAdded: 3 }
    expect(reconcileBoost(only, publicCalendar(10), () => undefined)).toEqual({ boost: only, calendar: null })
  })

  it('uses the exact calendar when it matches the public one', () => {
    const warn: string[] = []
    const merged = reconcileBoost(boost(), publicCalendar(200), (m) => warn.push(m))
    expect(merged.calendar).toEqual({ days: exactDays, source: 'graphql', previousYearTotal: 50 })
    expect(merged.boost).toEqual(boost())
    expect(warn).toEqual([])
  })

  it('uses the exact calendar when it is higher (private activity the public graph hides)', () => {
    const merged = reconcileBoost(boost(), publicCalendar(120), () => undefined)
    expect(merged.calendar?.source).toBe('graphql')
  })

  it('tolerates a tiny gap', () => {
    expect(reconcileBoost(boost(), publicCalendar(204), () => undefined).calendar?.source).toBe('graphql')
    expect(reconcileBoost(boost(), publicCalendar(206), () => undefined).calendar).toBeNull()
  })

  it('falls back to the public previous-year total, then null', () => {
    expect(reconcileBoost(boost({ previousYearTotal: undefined }), publicCalendar(200), () => undefined).calendar?.previousYearTotal).toBe(70)
    expect(reconcileBoost(boost({ previousYearTotal: undefined }), null, () => undefined).calendar?.previousYearTotal).toBeNull()
  })

  it('keeps the public calendar and drops the exact counts when the token could not read everything', () => {
    const warn: string[] = []
    const merged = reconcileBoost(boost(), publicCalendar(400), (m) => warn.push(m))
    expect(merged.calendar).toBeNull()
    expect(merged.boost).toEqual({ linesAdded: 9 })
    expect(warn).toHaveLength(1)
    expect(warn[0]).toMatch(/200 contributions, fewer than the 400/)
    expect(warn[0]).toMatch(/SAML/)
  })

  it('has no Boost left when only calendar data was dropped', () => {
    const merged = reconcileBoost({ calendarDays: exactDays, exactCounts: { commits: 1 } }, publicCalendar(900), () => undefined)
    expect(merged).toEqual({ boost: null, calendar: null })
  })
})
