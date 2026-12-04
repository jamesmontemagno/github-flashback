/**
 * Boost: exact numbers that need the visitor's own read-only token (exact contribution counts and calendar, private
 * activity, lines changed, review outcomes, Copilot usage...). Only called for authenticated runs. The token is used
 * for api.github.com requests only and is never stored, logged, or put in a warning or result.
 *
 * Everything is a handful of small GraphQL queries plus two billing REST calls. Each piece runs on its own: a failed
 * piece becomes a warning and a missing field, never a failed run (only a rejected token or a cancel propagates).
 * Anything computed from capped or partly hidden data is reported in `RawBoost.partial` so the numbers stay honest.
 *
 * Strictly public runs (`ctx.publicOnly`, the default for token runs) never ask for private contribution counts and
 * keep only items that are provably in public repositories: a node whose visibility is missing or private is dropped
 * (fail closed). The one exception is the contribution calendar, which GitHub itself builds from the visitor's own
 * "Include private contributions on my profile" setting and shows on the public profile too.
 */
import type { GraphQLIssue } from '../client.ts'
import { utcDate, type DateSpan } from '../dates.ts'
import { AbortedError, HttpError, InvalidTokenError, RateLimitError } from '../errors.ts'
import { dig, isRecord, num, str } from '../json.ts'
import type { CollectedData, RawBoost } from '../types.ts'
import { normaliseDays, type JogruberCalendar } from './calendar.ts'
import { attempt, type CollectContext } from './context.ts'

const STEP = 'boost'

/** The AI credit usage endpoint only exists in this API version. */
const CREDITS_API_VERSION = '2026-03-10'

const PR_PAGE_SIZE = 50
const PR_MAX_PAGES = 6
const LIST_PAGE_SIZE = 100
const LIST_MAX_PAGES = 3

/** A public calendar this much higher than the exact one means the token is missing part of the account. */
const MIN_CALENDAR_GAP = 5
const CALENDAR_GAP_SHARE = 0.01

type Coverage = NonNullable<RawBoost['partial']>
type Fragment = Partial<RawBoost>

interface Reactions {
  count: number
  of: number
  total: number
}

interface Piece {
  fragment: Fragment
  partial?: Coverage
  reactions?: Reactions
}

const EMPTY: Piece = { fragment: {} }

// ---------- GraphQL documents ----------

const SUMMARY_QUERY = `query($login:String!,$from:DateTime!,$to:DateTime!,$pfrom:DateTime!,$pto:DateTime!){
  viewer{ login }
  user(login:$login){
    contributionsCollection(from:$from,to:$to){
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      contributionCalendar{ weeks{ contributionDays{ date contributionCount contributionLevel } } }
    }
    previous: contributionsCollection(from:$pfrom,to:$pto){ contributionCalendar{ totalContributions } }
  }
}`

const PRIVATE_QUERY = `query($login:String!,$from:DateTime!,$to:DateTime!){
  user(login:$login){
    contributionsCollection(from:$from,to:$to){
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      commitContributionsByRepository(maxRepositories:100){ repository{ isPrivate } contributions{ totalCount } }
      issueContributionsByRepository(maxRepositories:100){ repository{ isPrivate } contributions{ totalCount } }
      pullRequestContributionsByRepository(maxRepositories:100){ repository{ isPrivate } contributions{ totalCount } }
      pullRequestReviewContributionsByRepository(maxRepositories:100){ repository{ isPrivate } contributions{ totalCount } }
    }
  }
}`

const PAGE_INFO = 'totalCount pageInfo{ hasNextPage endCursor }'

const collectionQuery = (connection: string): string => `query($login:String!,$from:DateTime!,$to:DateTime!,$after:String){
  user(login:$login){ contributionsCollection(from:$from,to:$to){ ${connection} } }
}`

const PRS_QUERY = collectionQuery(`pullRequestContributions(first:${PR_PAGE_SIZE},after:$after){
  ${PAGE_INFO}
  nodes{ pullRequest{ title url additions deletions changedFiles reactions{ totalCount } repository{ nameWithOwner isPrivate } } }
}`)

const REVIEWS_QUERY = collectionQuery(`pullRequestReviewContributions(first:${LIST_PAGE_SIZE},after:$after){
  ${PAGE_INFO}
  nodes{ pullRequestReview{ state } pullRequest{ repository{ isPrivate } } }
}`)

const ISSUES_QUERY = collectionQuery(`issueContributions(first:${LIST_PAGE_SIZE},after:$after){
  ${PAGE_INFO}
  nodes{ issue{ reactions{ totalCount } repository{ isPrivate } } }
}`)

const DISCUSSIONS_STARTED_QUERY = `query($login:String!,$after:String){
  user(login:$login){
    repositoryDiscussions(first:${LIST_PAGE_SIZE},after:$after,orderBy:{field:CREATED_AT,direction:DESC}){
      ${PAGE_INFO}
      nodes{ createdAt reactions{ totalCount } repository{ isPrivate } }
    }
  }
}`

const DISCUSSIONS_ANSWERED_QUERY = `query($login:String!,$after:String){
  user(login:$login){
    repositoryDiscussionComments(first:${LIST_PAGE_SIZE},after:$after,onlyAnswers:true){
      ${PAGE_INFO}
      nodes{ createdAt discussion{ repository{ isPrivate } } }
    }
  }
}`

// ---------- shared plumbing ----------

function windowVariables(ctx: CollectContext): Record<string, unknown> {
  return { login: ctx.login, from: `${ctx.span.from}T00:00:00Z`, to: `${ctx.span.to}T23:59:59Z` }
}

const samlBlocked = (errors: GraphQLIssue[]): boolean => errors.some((issue) => /saml/i.test(issue.message))

const SAML_WARNING =
  'Some of your organizations require SAML single sign-on for this token, so GitHub hid part of their data. Authorize the token for those organizations to include it.'

interface Connection {
  totalCount: number
  hasNext: boolean
  endCursor: string | null
  nodes: unknown[]
}

function readConnection(value: unknown): Connection {
  if (!isRecord(value) || !Array.isArray(value.nodes)) throw new TypeError('Expected a GraphQL connection')
  return {
    totalCount: num(value.totalCount),
    hasNext: dig(value, 'pageInfo', 'hasNextPage') === true,
    endCursor: str(dig(value, 'pageInfo', 'endCursor')),
    nodes: value.nodes,
  }
}

interface Paged {
  nodes: unknown[]
  /** `totalCount` as GitHub reported it on the last page read. */
  total: number
  /** False when paging stopped at the page cap or because a later page failed. */
  complete: boolean
}

/** Reads a connection page by page (bounded). Returns null when not even the first page could be read. */
async function fetchPages(
  ctx: CollectContext,
  what: string,
  query: string,
  variables: Record<string, unknown>,
  pick: (data: unknown) => unknown,
  maxPages: number,
  stopAfter?: (nodes: unknown[]) => boolean,
): Promise<Paged | null> {
  const nodes: unknown[] = []
  let total = 0
  let cursor: string | null = null
  for (let page = 0; page < maxPages; page++) {
    const result = await attempt(ctx, what, () =>
      ctx.client.graphql(query, { ...variables, after: cursor }, (data) => readConnection(pick(data)), { step: STEP }),
    )
    if (!result) return page === 0 ? null : { nodes, total, complete: false }
    if (samlBlocked(result.errors)) ctx.warn(SAML_WARNING)
    const connection = result.data
    nodes.push(...connection.nodes)
    total = connection.totalCount
    if (!connection.hasNext || connection.endCursor === null || stopAfter?.(connection.nodes)) {
      return { nodes, total, complete: true }
    }
    cursor = connection.endCursor
  }
  return { nodes, total, complete: false }
}

const collectionPick =
  (field: string) =>
  (data: unknown): unknown =>
    dig(data, 'user', 'contributionsCollection', field)

const reactionCount = (node: unknown): number => num(dig(node, 'reactions', 'totalCount'))

function coverage(readable: number, total: number, complete: boolean): { of: number; total: number } | undefined {
  if (complete && readable >= total) return undefined
  return { of: readable, total: Math.max(total, readable) }
}

interface Screened {
  nodes: unknown[]
  /** Nodes set aside because they are in private repositories; they are not "missing", just not wanted. */
  excluded: number
}

/**
 * Strictly public runs keep only nodes whose repository is provably public (`isPrivate === false`). A node whose
 * visibility is private is set aside and counted; one whose visibility is missing is dropped without being counted
 * (so coverage reports it as unread). Other runs keep everything.
 */
function screen(ctx: CollectContext, nodes: unknown[], ...repositoryPath: string[]): Screened {
  if (!ctx.publicOnly) return { nodes, excluded: 0 }
  const kept: unknown[] = []
  let excluded = 0
  for (const node of nodes) {
    const flag = dig(node, ...repositoryPath, 'isPrivate')
    if (flag === false) kept.push(node)
    else if (flag === true) excluded++
  }
  return { nodes: kept, excluded }
}

// ---------- summary: exact counts, calendar, previous year ----------

interface Summary {
  viewer: string | null
  commits: number
  issues: number
  pullRequests: number
  reviews: number
  days: Map<string, { count: number; level: number }>
  previousYearTotal: number | null
}

const LEVELS: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
}

function parseSummary(data: unknown): Summary {
  const collection = dig(data, 'user', 'contributionsCollection')
  const weeks = dig(collection, 'contributionCalendar', 'weeks')
  if (!isRecord(collection) || !Array.isArray(weeks)) throw new TypeError('Expected a contributions collection')
  const days = new Map<string, { count: number; level: number }>()
  for (const week of weeks) {
    const list = dig(week, 'contributionDays')
    if (!Array.isArray(list)) continue
    for (const day of list) {
      const date = str(dig(day, 'date'))
      if (date) days.set(date, { count: num(dig(day, 'contributionCount')), level: LEVELS[str(dig(day, 'contributionLevel')) ?? ''] ?? 0 })
    }
  }
  const previous = dig(data, 'user', 'previous', 'contributionCalendar', 'totalContributions')
  return {
    viewer: str(dig(data, 'viewer', 'login')),
    commits: num(collection.totalCommitContributions),
    issues: num(collection.totalIssueContributions),
    pullRequests: num(collection.totalPullRequestContributions),
    reviews: num(collection.totalPullRequestReviewContributions),
    days,
    previousYearTotal: typeof previous === 'number' ? previous : null,
  }
}

async function fetchSummary(ctx: CollectContext): Promise<Summary | null> {
  const variables = {
    ...windowVariables(ctx),
    pfrom: `${ctx.year - 1}-01-01T00:00:00Z`,
    pto: `${ctx.year - 1}-12-31T23:59:59Z`,
  }
  const result = await attempt(ctx, 'your exact contribution counts', () =>
    ctx.client.graphql(SUMMARY_QUERY, variables, parseSummary, { step: STEP }),
  )
  if (!result) return null
  if (samlBlocked(result.errors)) ctx.warn(SAML_WARNING)
  return result.data
}

function summaryPiece(summary: Summary, span: DateSpan, publicOnly: boolean): Piece {
  const calendarDays = normaliseDays(summary.days, span)
  const contributions = calendarDays.reduce((total, day) => total + day.count, 0)
  return {
    fragment: {
      calendarDays,
      ...(summary.previousYearTotal !== null ? { previousYearTotal: summary.previousYearTotal } : {}),
      // The per-type totals include private-repository work, so strictly public runs keep only the calendar total.
      exactCounts: publicOnly
        ? { contributions }
        : {
            contributions,
            commits: summary.commits,
            pullRequests: summary.pullRequests,
            issues: summary.issues,
            reviews: summary.reviews,
          },
    },
  }
}

// ---------- private contributions ----------

interface RepoContributions {
  readable: number
  private: number
  /** Contributions whose repository GitHub would not show (SAML-protected). */
  hidden: number
}

function sumByRepository(value: unknown): RepoContributions {
  const out: RepoContributions = { readable: 0, private: 0, hidden: 0 }
  if (!Array.isArray(value)) return out
  for (const entry of value) {
    const count = num(dig(entry, 'contributions', 'totalCount'))
    const repository = dig(entry, 'repository')
    if (!isRecord(repository)) {
      out.hidden += count
      continue
    }
    out.readable += count
    if (repository.isPrivate === true) out.private += count
  }
  return out
}

async function collectPrivate(ctx: CollectContext): Promise<Piece> {
  const result = await attempt(ctx, 'your private contribution counts', () =>
    ctx.client.graphql(PRIVATE_QUERY, windowVariables(ctx), (data) => dig(data, 'user', 'contributionsCollection'), { step: STEP }),
  )
  if (!result) return EMPTY
  const collection = result.data
  if (!isRecord(collection)) return EMPTY
  if (samlBlocked(result.errors)) ctx.warn(SAML_WARNING)

  const lists = [
    sumByRepository(collection.commitContributionsByRepository),
    sumByRepository(collection.issueContributionsByRepository),
    sumByRepository(collection.pullRequestContributionsByRepository),
    sumByRepository(collection.pullRequestReviewContributionsByRepository),
  ]
  const total =
    num(collection.totalCommitContributions) +
    num(collection.totalIssueContributions) +
    num(collection.totalPullRequestContributions) +
    num(collection.totalPullRequestReviewContributions)
  const readable = lists.reduce((sum, list) => sum + list.readable, 0)
  const privateCount = lists.reduce((sum, list) => sum + list.private, 0)
  // Contributions to private repositories the token cannot see at all are counted separately by GitHub.
  const restricted = num(collection.restrictedContributionsCount)
  const partial = coverage(readable, total, true)
  return {
    fragment: { privateContributions: privateCount + restricted },
    ...(partial ? { partial: { privateContributions: partial } } : {}),
  }
}

// ---------- pull requests: lines, biggest PR, reactions ----------

async function collectPullRequests(ctx: CollectContext): Promise<Piece> {
  const paged = await fetchPages(
    ctx,
    'your pull request details',
    PRS_QUERY,
    windowVariables(ctx),
    collectionPick('pullRequestContributions'),
    PR_MAX_PAGES,
  )
  if (!paged) return EMPTY
  const screened = screen(ctx, paged.nodes, 'pullRequest', 'repository')
  const total = Math.max(0, paged.total - screened.excluded)

  let added = 0
  let deleted = 0
  let reactions = 0
  let readable = 0
  let biggest: RawBoost['biggestPr']
  let biggestSize = 0
  for (const node of screened.nodes) {
    const pr = dig(node, 'pullRequest')
    if (!isRecord(pr)) continue
    readable++
    const additions = num(pr.additions)
    const deletions = num(pr.deletions)
    added += additions
    deleted += deletions
    reactions += reactionCount(pr)
    const title = str(pr.title)
    const url = str(pr.url)
    const repo = str(dig(pr, 'repository', 'nameWithOwner'))
    if (additions + deletions > biggestSize && title !== null && url !== null && repo !== null) {
      biggestSize = additions + deletions
      biggest = {
        title,
        repo,
        url,
        additions,
        deletions,
        changedFiles: num(pr.changedFiles),
        isPrivate: dig(pr, 'repository', 'isPrivate') === true,
      }
    }
  }

  const partial = coverage(readable, total, paged.complete)
  return {
    fragment: { linesAdded: added, linesDeleted: deleted, ...(biggest ? { biggestPr: biggest } : {}) },
    reactions: { count: reactions, of: readable, total: Math.max(total, readable) },
    ...(partial ? { partial: { pullRequests: partial } } : {}),
  }
}

// ---------- reviews ----------

async function collectReviews(ctx: CollectContext): Promise<Piece> {
  const paged = await fetchPages(
    ctx,
    'your review outcomes',
    REVIEWS_QUERY,
    windowVariables(ctx),
    collectionPick('pullRequestReviewContributions'),
    LIST_MAX_PAGES,
  )
  if (!paged) return EMPTY
  const screened = screen(ctx, paged.nodes, 'pullRequest', 'repository')

  const outcomes = { approved: 0, changesRequested: 0, commented: 0 }
  let readable = 0
  for (const node of screened.nodes) {
    const state = str(dig(node, 'pullRequestReview', 'state'))
    if (state === null) continue
    readable++
    if (state === 'APPROVED') outcomes.approved++
    else if (state === 'CHANGES_REQUESTED') outcomes.changesRequested++
    else if (state === 'COMMENTED') outcomes.commented++
  }
  const partial = coverage(readable, Math.max(0, paged.total - screened.excluded), paged.complete)
  return { fragment: { reviewOutcomes: outcomes }, ...(partial ? { partial: { reviewOutcomes: partial } } : {}) }
}

// ---------- issues (reactions only) ----------

async function collectIssues(ctx: CollectContext): Promise<Piece> {
  const paged = await fetchPages(
    ctx,
    'the reactions on your issues',
    ISSUES_QUERY,
    windowVariables(ctx),
    collectionPick('issueContributions'),
    LIST_MAX_PAGES,
  )
  if (!paged) return EMPTY
  const screened = screen(ctx, paged.nodes, 'issue', 'repository')
  let reactions = 0
  let readable = 0
  for (const node of screened.nodes) {
    const issue = dig(node, 'issue')
    if (!isRecord(issue)) continue
    readable++
    reactions += reactionCount(issue)
  }
  const total = Math.max(0, paged.total - screened.excluded)
  return { fragment: {}, reactions: { count: reactions, of: readable, total: Math.max(total, readable) } }
}

// ---------- discussions ----------

const inWindow = (createdAt: unknown, span: DateSpan): boolean => {
  const date = typeof createdAt === 'string' ? utcDate(createdAt) : null
  return date !== null && date >= span.from && date <= span.to
}

async function collectDiscussions(ctx: CollectContext): Promise<Piece> {
  const variables = { login: ctx.login }
  const userPick = (field: string) => (data: unknown) => dig(data, 'user', field)
  const startedBeforeYear = (node: unknown): boolean => {
    const created = str(dig(node, 'createdAt'))
    const date = created === null ? null : utcDate(created)
    return date !== null && date < ctx.span.from
  }
  const [started, answered] = await Promise.all([
    fetchPages(
      ctx,
      'your discussions',
      DISCUSSIONS_STARTED_QUERY,
      variables,
      userPick('repositoryDiscussions'),
      LIST_MAX_PAGES,
      // Newest first: once a page reaches back before the year, nothing older matters.
      (nodes) => nodes.some(startedBeforeYear),
    ),
    fetchPages(
      ctx,
      'your discussion answers',
      DISCUSSIONS_ANSWERED_QUERY,
      variables,
      userPick('repositoryDiscussionComments'),
      LIST_MAX_PAGES,
    ),
  ])
  if (!started || !answered) return EMPTY

  const startedScreen = screen(ctx, started.nodes, 'repository')
  const answeredScreen = screen(ctx, answered.nodes, 'discussion', 'repository')
  const startedInYear = startedScreen.nodes.filter((node) => inWindow(dig(node, 'createdAt'), ctx.span))
  const answeredInYear = answeredScreen.nodes.filter((node) => inWindow(dig(node, 'createdAt'), ctx.span))
  // Nodes GitHub would not show (SAML) or, on strictly public runs, whose visibility could not be confirmed.
  const unreadable = (list: Paged, screened: Screened): number =>
    ctx.publicOnly
      ? list.nodes.length - screened.nodes.length - screened.excluded
      : list.nodes.filter((node) => !isRecord(node)).length
  const hidden = unreadable(started, startedScreen) + unreadable(answered, answeredScreen)
  const readable = startedInYear.length + answeredInYear.length
  const complete = started.complete && answered.complete
  const partial = coverage(readable, readable + hidden, complete)
  const reactions = startedInYear.reduce<number>((sum, node) => sum + reactionCount(node), 0)
  return {
    fragment: { discussions: { started: startedInYear.length, answered: answeredInYear.length } },
    reactions: { count: reactions, of: startedInYear.length, total: startedInYear.length + hidden },
    ...(partial ? { partial: { discussions: partial } } : {}),
  }
}

// ---------- Copilot premium requests (billing REST) ----------

type Premium = NonNullable<RawBoost['copilotPremium']>

export function parsePremiumUsage(json: unknown): Premium | null {
  const items = dig(json, 'usageItems')
  if (!Array.isArray(items)) throw new TypeError('Expected premium request usage items')
  const byModel = new Map<string, number>()
  for (const item of items) {
    if (!isRecord(item)) continue
    const product = str(item.product)
    if (product !== null && !/copilot/i.test(product)) continue
    const requests = num(item.grossQuantity, num(item.netQuantity))
    if (requests <= 0) continue
    const model = str(item.model) ?? str(item.sku) ?? 'Unknown model'
    byModel.set(model, (byModel.get(model) ?? 0) + requests)
  }
  const rounded = [...byModel].map(([model, requests]) => ({ model, requests: Math.round(requests * 100) / 100 }))
  if (rounded.length === 0) return null
  rounded.sort((a, b) => b.requests - a.requests)
  return { totalRequests: Math.round(rounded.reduce((sum, entry) => sum + entry.requests, 0) * 100) / 100, byModel: rounded }
}

const BILLING_WARNINGS: Record<number, string> = {
  400: "GitHub doesn't report Copilot premium request usage for this year.",
  403: "Copilot premium request usage needs the token's Plan (read) permission, so it was left out.",
  404: "Copilot premium request usage isn't available for this account (an organization may bill your seat).",
}

async function collectPremium(ctx: CollectContext): Promise<Premium | null> {
  const premium = await attempt(ctx, 'your Copilot premium request usage', async () => {
    const path = `/users/${encodeURIComponent(ctx.login)}/settings/billing/premium_request/usage?year=${ctx.year}`
    try {
      return await ctx.client.get(path, parsePremiumUsage, { step: STEP, cache: false })
    } catch (error) {
      const warning = error instanceof HttpError ? BILLING_WARNINGS[error.status] : undefined
      if (warning === undefined) throw error
      ctx.warn(warning)
      return null
    }
  })
  return premium
}

// ---------- Copilot AI credits (billing REST, best effort) ----------

type Credits = NonNullable<RawBoost['copilotCredits']>

const roundTo = (value: number, places: number): number => {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

export function parseCreditUsage(json: unknown): Credits | null {
  const items = dig(json, 'usageItems')
  if (!Array.isArray(items)) throw new TypeError('Expected AI credit usage items')
  const byModel = new Map<string, { tokensIn: number; tokensOut: number; cost: number }>()
  for (const item of items) {
    if (!isRecord(item)) continue
    const product = str(item.product)
    if (product !== null && !/copilot/i.test(product)) continue
    const tokensIn = num(item.tokenInput)
    const tokensOut = num(item.tokenOutput)
    const cost = num(item.grossAmount, num(item.netAmount))
    if (tokensIn <= 0 && tokensOut <= 0 && cost <= 0) continue
    const model = str(item.model) ?? str(item.sku) ?? 'Unknown model'
    const entry = byModel.get(model) ?? { tokensIn: 0, tokensOut: 0, cost: 0 }
    entry.tokensIn += tokensIn
    entry.tokensOut += tokensOut
    entry.cost += cost
    byModel.set(model, entry)
  }
  const models = [...byModel].map(([model, entry]) => ({
    model,
    tokensIn: Math.round(entry.tokensIn),
    tokensOut: Math.round(entry.tokensOut),
    cost: roundTo(entry.cost, 2),
  }))
  if (models.length === 0) return null
  models.sort((a, b) => b.cost - a.cost || b.tokensIn + b.tokensOut - (a.tokensIn + a.tokensOut))
  return {
    tokensIn: models.reduce((sum, entry) => sum + entry.tokensIn, 0),
    tokensOut: models.reduce((sum, entry) => sum + entry.tokensOut, 0),
    cost: roundTo(models.reduce((sum, entry) => sum + entry.cost, 0), 2),
    byModel: models,
  }
}

/**
 * Optional extra: it only exists for personally billed Copilot plans, so an empty answer, a 400/403/404 or any other
 * hiccup is a quiet `null` (no warning, no error). Only cancellation and a rejected token still propagate.
 */
async function collectCredits(ctx: CollectContext): Promise<Credits | null> {
  const path = `/users/${encodeURIComponent(ctx.login)}/settings/billing/ai_credit/usage?year=${ctx.year}`
  try {
    return await ctx.client.get(path, parseCreditUsage, { step: STEP, cache: false, apiVersion: CREDITS_API_VERSION })
  } catch (error) {
    if (error instanceof AbortedError || error instanceof InvalidTokenError) throw error
    if (error instanceof RateLimitError) ctx.noteRateLimited()
    return null
  }
}

// ---------- assembly ----------

const sameLogin = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

export async function collectBoost(ctx: CollectContext): Promise<RawBoost> {
  const [summary, privacy, pullRequests, reviews, issues, discussions, premium, credits] = await Promise.all([
    fetchSummary(ctx),
    // Strictly public runs never ask for private contribution counts at all.
    ctx.publicOnly ? Promise.resolve(EMPTY) : collectPrivate(ctx),
    collectPullRequests(ctx),
    collectReviews(ctx),
    collectIssues(ctx),
    collectDiscussions(ctx),
    collectPremium(ctx),
    collectCredits(ctx),
  ])

  // Private activity and billing only make sense for the token's own account.
  if (summary?.viewer && !sameLogin(summary.viewer, ctx.login)) {
    ctx.warn('Boost only works for your own account, and this token belongs to a different one, so it was ignored.')
    return {}
  }

  const pieces: Piece[] = [privacy, pullRequests, reviews, issues, discussions]
  if (summary) pieces.unshift(summaryPiece(summary, ctx.span, ctx.publicOnly))

  const boost: RawBoost = Object.assign({}, ...pieces.map((piece) => piece.fragment)) as RawBoost
  const partial: Coverage = Object.assign({}, ...pieces.map((piece) => piece.partial ?? {})) as Coverage

  const sources = [pullRequests, issues, discussions]
  const reactionParts = sources.flatMap((piece) => (piece.reactions ? [piece.reactions] : []))
  if (reactionParts.length > 0) {
    boost.reactionsReceived = reactionParts.reduce((sum, part) => sum + part.count, 0)
    const of = reactionParts.reduce((sum, part) => sum + part.of, 0)
    const total = reactionParts.reduce((sum, part) => sum + part.total, 0)
    // A missing or partial source (PRs, issues, discussions) leaves the reaction total incomplete too.
    const complete = reactionParts.length === sources.length && sources.every((piece) => piece.partial === undefined)
    const shortfall = coverage(of, total, complete)
    if (shortfall) partial.reactionsReceived = shortfall
  }

  boost.copilotPremium = premium
  if (credits) boost.copilotCredits = credits
  boost.includesPrivate = !ctx.publicOnly
  if (Object.keys(partial).length > 0) boost.partial = partial
  return boost
}

// ---------- reconciling Boost with the public calendar ----------

export interface BoostMerge {
  /** Boost data to keep; null when the run produced nothing worth showing. */
  boost: RawBoost | null
  /** The exact calendar to use instead of the public one; null keeps the public calendar. */
  calendar: CollectedData['calendar'] | null
}

export function isEmptyBoost(boost: RawBoost): boolean {
  const { copilotPremium, copilotCredits, includesPrivate: _includesPrivate, ...rest } = boost
  return copilotPremium == null && copilotCredits == null && Object.values(rest).every((value) => value === undefined)
}

const sumCounts = (days: { count: number }[]): number => days.reduce((total, day) => total + day.count, 0)

/**
 * Decides how Boost's calendar and exact counts combine with the public calendar. GitHub's API leaves out
 * contributions the token cannot read (organizations behind SAML SSO), which the public graph still counts. When
 * the exact calendar comes back lower than the public one, it is not "exact": keep the public numbers and say why.
 */
export function reconcileBoost(
  boost: RawBoost | null,
  publicCalendar: JogruberCalendar | null,
  warn: (message: string) => void,
): BoostMerge {
  if (!boost || isEmptyBoost(boost)) return { boost: null, calendar: null }
  const days = boost.calendarDays
  if (!days) return { boost, calendar: null }

  if (publicCalendar) {
    const publicTotal = sumCounts(publicCalendar.days)
    const exactTotal = sumCounts(days)
    if (publicTotal - exactTotal > Math.max(MIN_CALENDAR_GAP, Math.round(publicTotal * CALENDAR_GAP_SHARE))) {
      warn(
        `GitHub's API returned ${exactTotal.toLocaleString('en-US')} contributions, fewer than the ${publicTotal.toLocaleString('en-US')} on your public graph. ` +
          'Some organizations probably require SAML single sign-on for this token, so Wrapped kept the public calendar and counts. ' +
          'Authorize the token for those organizations and run Boost again to include them.',
      )
      const rest: RawBoost = { ...boost }
      delete rest.calendarDays
      delete rest.previousYearTotal
      delete rest.exactCounts
      return { boost: isEmptyBoost(rest) ? null : rest, calendar: null }
    }
  }

  return {
    boost,
    calendar: {
      days,
      source: 'graphql',
      previousYearTotal: boost.previousYearTotal ?? publicCalendar?.previousYearTotal ?? null,
    },
  }
}
