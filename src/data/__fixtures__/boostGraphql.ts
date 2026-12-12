/**
 * A tiny synthetic GitHub for Boost tests: answers the GraphQL documents and the premium-request billing call the
 * Boost collector makes. Every name, title and number is invented; no network is ever touched.
 */
import { eachDay } from '../dates.ts'
import { jsonResponse } from './mockGitHub.ts'

export type BoostDocument =
  | 'summary'
  | 'private'
  | 'pullRequests'
  | 'reviews'
  | 'issues'
  | 'discussionsStarted'
  | 'discussionsAnswered'
  | 'history'
  | 'calendar'
  | 'billing'
  | 'credits'

export interface BoostRequest {
  document: BoostDocument
  method: string
  url: URL
  headers: Headers
  variables: Record<string, unknown>
}

export interface FakePullRequest {
  title: string
  url: string
  additions: number
  deletions: number
  changedFiles: number
  reactions: number
  repo: string
  isPrivate: boolean
}

export interface RepoShare {
  isPrivate: boolean
  count: number
  /** A null repository is what GitHub returns for an organization the token cannot read (SAML). */
  hidden?: boolean
}

export interface BoostFakeOptions {
  viewer?: string
  year?: number
  totals?: { commits: number; issues: number; pullRequests: number; reviews: number }
  /** Contributions per day, by 0-based index of the day in the requested window. */
  dayCount?: (date: string, index: number) => number
  previousYearTotal?: number
  /** Calendar total per year for the yearly-history query; years left out answer 0. */
  yearTotals?: Record<number, number>
  restricted?: number
  repoShares?: { commits: RepoShare[]; issues: RepoShare[]; pullRequests: RepoShare[]; reviews: RepoShare[] }
  pullRequests?: (FakePullRequest | null)[]
  reviewStates?: string[]
  issueReactions?: number[]
  /** Raw nodes, newest first; use `null` for items GitHub hid. */
  discussionsStarted?: unknown[]
  discussionsAnswered?: unknown[]
  /** GraphQL `errors` that come along with the default data, e.g. a SAML enforcement message. */
  errors?: Partial<Record<BoostDocument, { type: string; message: string }[]>>
  /** The last N review / issue nodes belong to private repositories (the rest are public). */
  privateReviews?: number
  privateIssues?: number
  /** Replaces the billing response. */
  billing?: () => Response
  /** Answers the AI credit usage endpoint; without it the endpoint is a 404, like a seat an organization pays for. */
  credits?: () => Response
  /** Take over any request by returning a Response; return undefined for the default answer. */
  respond?: (request: BoostRequest) => Response | undefined
  /** Extra headers on every default GraphQL answer, e.g. rate-limit headers. */
  headers?: Record<string, string>
}

export const DEFAULT_PULL_REQUESTS: FakePullRequest[] = [
  { title: 'Add widget', url: 'https://github.com/monalisa/demo/pull/1', additions: 100, deletions: 20, changedFiles: 3, reactions: 2, repo: 'monalisa/demo', isPrivate: false },
  { title: 'Rewrite engine', url: 'https://github.com/octo-org/engine/pull/7', additions: 4000, deletions: 1500, changedFiles: 40, reactions: 5, repo: 'octo-org/engine', isPrivate: true },
  { title: 'Fix typo', url: 'https://github.com/monalisa/demo/pull/2', additions: 1, deletions: 1, changedFiles: 1, reactions: 0, repo: 'monalisa/demo', isPrivate: false },
  { title: 'Bump deps', url: 'https://github.com/monalisa/demo/pull/3', additions: 30, deletions: 30, changedFiles: 2, reactions: 1, repo: 'monalisa/demo', isPrivate: false },
]

export const DEFAULT_TOTALS = { commits: 50, issues: 6, pullRequests: 4, reviews: 5 }

export const DEFAULT_SHARES: NonNullable<BoostFakeOptions['repoShares']> = {
  commits: [{ isPrivate: false, count: 30 }, { isPrivate: true, count: 20 }],
  issues: [{ isPrivate: false, count: 5 }, { isPrivate: true, count: 1 }],
  pullRequests: [{ isPrivate: false, count: 3 }, { isPrivate: true, count: 1 }],
  reviews: [{ isPrivate: false, count: 5 }],
}

/** What the defaults add up to, so tests can assert against the same numbers the fake serves. */
export const DEFAULT_EXPECTED = {
  privateContributions: 22,
  linesAdded: 4131,
  linesDeleted: 1551,
  reactionsReceived: 19,
  reviewOutcomes: { approved: 3, changesRequested: 1, commented: 1 },
  discussions: { started: 2, answered: 1 },
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE']
const defaultDayCount = (_date: string, index: number): number => (index % 7 === 0 ? 0 : (index % 4) + 1)

const REVIEW_STATES = ['APPROVED', 'APPROVED', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED']
const ISSUE_REACTIONS = [1, 0, 3, 0, 0, 2]
const PUBLIC_REPOSITORY = { isPrivate: false }
const STARTED = [
  { createdAt: '2025-06-01T10:00:00Z', reactions: { totalCount: 4 }, repository: PUBLIC_REPOSITORY },
  { createdAt: '2025-02-03T10:00:00Z', reactions: { totalCount: 1 }, repository: PUBLIC_REPOSITORY },
  { createdAt: '2024-12-30T10:00:00Z', reactions: { totalCount: 9 }, repository: PUBLIC_REPOSITORY },
]
const ANSWERED = [
  { createdAt: '2025-05-05T10:00:00Z', discussion: { repository: PUBLIC_REPOSITORY } },
  { createdAt: '2023-01-01T10:00:00Z', discussion: { repository: PUBLIC_REPOSITORY } },
]

function documentOf(query: string): BoostDocument | null {
  if (/\by\d{4}: contributionsCollection/.test(query)) return query.includes('contributionDays') ? 'calendar' : 'history'
  if (query.includes('viewer{')) return 'summary'
  if (query.includes('restrictedContributionsCount')) return 'private'
  if (query.includes('pullRequestContributions(first')) return 'pullRequests'
  if (query.includes('pullRequestReviewContributions(first')) return 'reviews'
  if (query.includes('issueContributions(first')) return 'issues'
  if (query.includes('repositoryDiscussions(')) return 'discussionsStarted'
  if (query.includes('repositoryDiscussionComments(')) return 'discussionsAnswered'
  return null
}

function connection(items: unknown[], query: string, variables: Record<string, unknown>) {
  const first = Number(/first:(\d+)/.exec(query)?.[1] ?? 100)
  const start = typeof variables.after === 'string' ? Number(variables.after.slice(1)) : 0
  const end = Math.min(items.length, start + first)
  return {
    totalCount: items.length,
    pageInfo: { hasNextPage: end < items.length, endCursor: `c${end}` },
    nodes: items.slice(start, end),
  }
}

const dateOf = (value: unknown): string => String(value).slice(0, 10)

export function createBoostFake(options: BoostFakeOptions = {}) {
  const viewer = options.viewer ?? 'monalisa'
  const totals = options.totals ?? DEFAULT_TOTALS
  const shares = options.repoShares ?? DEFAULT_SHARES
  const pullRequests = options.pullRequests ?? DEFAULT_PULL_REQUESTS
  const reviewStates = options.reviewStates ?? REVIEW_STATES
  const issueReactions = options.issueReactions ?? ISSUE_REACTIONS
  const requests: BoostRequest[] = []

  const byRepository = (list: RepoShare[]) =>
    list.map((share) => ({
      repository: share.hidden ? null : { isPrivate: share.isPrivate },
      contributions: { totalCount: share.count },
    }))

  const calendar = (from: string, to: string) => {
    const days = eachDay({ from, to }).map((date, index) => {
      const count = (options.dayCount ?? defaultDayCount)(date, index)
      return { date, contributionCount: count, contributionLevel: LEVELS[Math.min(count, 4)] }
    })
    const weeks: unknown[] = []
    for (let i = 0; i < days.length; i += 7) weeks.push({ contributionDays: days.slice(i, i + 7) })
    return { weeks, totalContributions: days.reduce((sum, day) => sum + day.contributionCount, 0) }
  }

  const collection = (document: BoostDocument, query: string, variables: Record<string, unknown>): unknown => {
    switch (document) {
      case 'calendar':
      case 'history': {
        const user: Record<string, unknown> = {}
        for (const [, year, to, fields] of query.matchAll(/\by(\d{4}): contributionsCollection\(.*?to:"([\d-]+)T.*?contributionCalendar\{ ([^}]*)/g)) {
          const contributionCalendar = fields.includes('weeks')
            ? calendar(`${year}-01-01`, to)
            : { totalContributions: options.yearTotals?.[Number(year)] ?? 0 }
          user[`y${year}`] = { contributionCalendar }
        }
        return { user }
      }
      case 'summary': {
        return {
          viewer: { login: viewer },
          user: {
            contributionsCollection: {
              totalCommitContributions: totals.commits,
              totalIssueContributions: totals.issues,
              totalPullRequestContributions: totals.pullRequests,
              totalPullRequestReviewContributions: totals.reviews,
              contributionCalendar: calendar(dateOf(variables.from), dateOf(variables.to)),
            },
            previous: { contributionCalendar: { totalContributions: options.previousYearTotal ?? 1234 } },
          },
        }
      }
      case 'private':
        return {
          user: {
            contributionsCollection: {
              totalCommitContributions: totals.commits,
              totalIssueContributions: totals.issues,
              totalPullRequestContributions: totals.pullRequests,
              totalPullRequestReviewContributions: totals.reviews,
              restrictedContributionsCount: options.restricted ?? 0,
              commitContributionsByRepository: byRepository(shares.commits),
              issueContributionsByRepository: byRepository(shares.issues),
              pullRequestContributionsByRepository: byRepository(shares.pullRequests),
              pullRequestReviewContributionsByRepository: byRepository(shares.reviews),
            },
          },
        }
      case 'pullRequests':
        return {
          user: {
            contributionsCollection: {
              pullRequestContributions: connection(
                pullRequests.map((pr) =>
                  pr === null
                    ? { pullRequest: null }
                    : {
                        pullRequest: {
                          title: pr.title,
                          url: pr.url,
                          additions: pr.additions,
                          deletions: pr.deletions,
                          changedFiles: pr.changedFiles,
                          reactions: { totalCount: pr.reactions },
                          repository: { nameWithOwner: pr.repo, isPrivate: pr.isPrivate },
                        },
                      },
                ),
                query,
                variables,
              ),
            },
          },
        }
      case 'reviews':
        return {
          user: {
            contributionsCollection: {
              pullRequestReviewContributions: connection(
                reviewStates.map((state, index) => ({
                  pullRequestReview: { state },
                  pullRequest: { repository: { isPrivate: index >= reviewStates.length - (options.privateReviews ?? 0) } },
                })),
                query,
                variables,
              ),
            },
          },
        }
      case 'issues':
        return {
          user: {
            contributionsCollection: {
              issueContributions: connection(
                issueReactions.map((count, index) => ({
                  issue: {
                    reactions: { totalCount: count },
                    repository: { isPrivate: index >= issueReactions.length - (options.privateIssues ?? 0) },
                  },
                })),
                query,
                variables,
              ),
            },
          },
        }
      case 'discussionsStarted':
        return { user: { repositoryDiscussions: connection(options.discussionsStarted ?? STARTED, query, variables) } }
      default:
        return { user: { repositoryDiscussionComments: connection(options.discussionsAnswered ?? ANSWERED, query, variables) } }
    }
  }

  const premiumUsage = () =>
    jsonResponse({
      timePeriod: { year: options.year ?? 2025 },
      user: viewer,
      usageItems: [
        { product: 'Copilot', sku: 'Copilot Premium Request', model: 'GPT-5', unitType: 'requests', pricePerUnit: 0.04, grossQuantity: 120, grossAmount: 4.8, discountQuantity: 100, discountAmount: 4, netQuantity: 20, netAmount: 0.8 },
        { product: 'Copilot', sku: 'Copilot Premium Request', model: 'Claude Sonnet', unitType: 'requests', pricePerUnit: 0.04, grossQuantity: 30, grossAmount: 1.2, discountQuantity: 30, discountAmount: 1.2, netQuantity: 0, netAmount: 0 },
        { product: 'Actions', sku: 'Actions Linux', model: '', unitType: 'minutes', grossQuantity: 999, netQuantity: 0 },
      ],
    })

  const handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response | undefined> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    if (url.hostname !== 'api.github.com') return undefined
    if (init?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = new Headers(init?.headers)

    let request: BoostRequest
    let respond: (request: BoostRequest) => Response
    if (method === 'POST' && url.pathname === '/graphql') {
      const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> }
      const document = documentOf(body.query)
      if (document === null) return undefined
      request = { document, method, url, headers, variables: body.variables }
      respond = (r) => {
        const errors = options.errors?.[document]
        return jsonResponse({ data: collection(document, body.query, r.variables), ...(errors ? { errors } : {}) }, { headers: options.headers })
      }
    } else if (method === 'GET' && url.pathname.endsWith('/settings/billing/premium_request/usage')) {
      request = { document: 'billing', method, url, headers, variables: {} }
      respond = options.billing ?? premiumUsage
    } else if (method === 'GET' && url.pathname.endsWith('/settings/billing/ai_credit/usage') && options.credits) {
      request = { document: 'credits', method, url, headers, variables: {} }
      respond = options.credits
    } else {
      return undefined
    }
    requests.push(request)
    return options.respond?.(request) ?? respond(request)
  }

  return {
    requests,
    /** Answers Boost calls; resolves undefined for anything else so another fake can take over. */
    handle,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) =>
      (await handle(input, init)) ?? jsonResponse({ message: 'Not Found' }, { status: 404 })) as typeof fetch,
    ofDocument: (document: BoostDocument) => requests.filter((request) => request.document === document),
  }
}

export type BoostFake = ReturnType<typeof createBoostFake>
