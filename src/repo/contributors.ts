import { attempt, type CollectContext } from '../data/collectors/context.ts'
import { addDays, splitSpan, type DateSpan } from '../data/dates.ts'
import { HttpError, NetworkError } from '../data/errors.ts'
import { dig, expectArray, str } from '../data/json.ts'
import { isCopilotLogin } from './compute.ts'
import type { RawContributorSample, RawListedContributor, RawRepo } from './types.ts'

const PAGE_SIZE = 100
const STANDARD_PAGES = 5
const EXTENDED_PAGES = 20

type Profile = Omit<RawListedContributor, 'contributions'>

interface DatedCommit {
  sha: string
  date: string
  author: Profile | null
  coAuthors?: Profile[]
}

interface HistoryWindow extends DateSpan {
  page: number
  after: string | null
}

interface AuthorPage {
  entries: DatedCommit[]
  more: boolean
  cursor: string | null
  coAuthors?: RawContributorSample['coAuthors']
}

// Commit.authors includes the primary author first. Request linked accounts only, never trailer names or emails.
const HISTORY_QUERY = `query ContributorHistory($owner:String!, $repo:String!, $since:GitTimestamp!, $until:GitTimestamp!, $after:String) {
  repository(owner:$owner, name:$repo) {
    visibility
    defaultBranchRef { target { ... on Commit {
      history(since:$since, until:$until, first:${PAGE_SIZE}, after:$after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          oid committedDate
          authors(first:100) { pageInfo { hasNextPage } nodes { user { login avatarUrl } } }
        }
      }
    } } }
  }
}`

function profile(account: unknown): Profile | null {
  const login = str(dig(account, 'login'))
  return login ? {
    login,
    avatarUrl: str(dig(account, 'avatarUrl')) ?? str(dig(account, 'avatar_url')),
    isBot: dig(account, 'type') === 'Bot' || login.endsWith('[bot]'),
  } : null
}

function datedCommit(sha: unknown, date: unknown, author: Profile | null): DatedCommit {
  if (typeof sha !== 'string' || !sha || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
    throw new TypeError('Commit is missing its identity or date')
  }
  return { sha, date, author }
}

function parseCommitAuthors(json: unknown): DatedCommit[] {
  return expectArray(json, 'dated commits').map((entry) =>
    datedCommit(dig(entry, 'sha'), dig(entry, 'commit', 'committer', 'date'), profile(dig(entry, 'author'))))
}

function parseHistory(data: unknown): AuthorPage {
  if (dig(data, 'repository', 'visibility') !== 'PUBLIC') throw new TypeError('Public repository history unavailable')
  const history = dig(data, 'repository', 'defaultBranchRef', 'target', 'history')
  const more = dig(history, 'pageInfo', 'hasNextPage')
  const cursor = str(dig(history, 'pageInfo', 'endCursor'))
  if (typeof more !== 'boolean' || (more && !cursor)) throw new TypeError('Missing commit history pagination')
  let partial = false
  const entries = expectArray(dig(history, 'nodes'), 'commit history').map((node) => {
    const [author, ...others] = expectArray(dig(node, 'authors', 'nodes'), 'commit authors')
      .map((actor) => profile(dig(actor, 'user')))
    if (dig(node, 'authors', 'pageInfo', 'hasNextPage') !== false || others.includes(null)) partial = true
    const commit = datedCommit(dig(node, 'oid'), dig(node, 'committedDate'), author ?? null)
    commit.coAuthors = others.filter((p) => p !== null)
    return commit
  })
  return { entries, more, cursor, coAuthors: partial ? 'partial' : 'included' }
}

async function readPage(ctx: CollectContext, repo: RawRepo, window: HistoryWindow, graphql: boolean): Promise<AuthorPage> {
  const since = `${window.from}T00:00:00Z`
  const until = `${window.to}T23:59:59Z`
  if (graphql) {
    const { data, errors } = await ctx.client.graphql(HISTORY_QUERY, {
      owner: repo.owner, repo: repo.name, since, until, after: window.after,
    }, parseHistory, { step: 'people' })
    if (errors.length) data.coAuthors = 'partial'
    return data
  }
  const params = new URLSearchParams({ since, until, per_page: String(PAGE_SIZE), page: String(window.page) })
  const entries = await ctx.client.get(`/repos/${repo.owner}/${repo.name}/commits?${params}`, parseCommitAuthors, { step: 'people' })
  return { entries, more: entries.length === PAGE_SIZE, cursor: null }
}

export async function sampleContributors(
  ctx: CollectContext,
  repo: RawRepo,
  annualCommits: number | null,
  needsAuthors: boolean,
  choose: (retry: boolean) => Promise<boolean>,
): Promise<RawContributorSample | null> {
  const { client, span } = ctx
  const signedIn = () => client.authenticated && !client.samlBlocked
  let graphql = signedIn()
  const people = new Map<string, RawListedContributor>()
  const seen = new Set<string>()
  let unidentified = 0
  let coAuthors: RawContributorSample['coAuthors']
  let standard: RawContributorSample | undefined
  const snapshot = (complete: boolean): RawContributorSample => ({
    contributors: [...people.values()], commits: seen.size, complete, unidentified, ...(coAuthors && { coAuthors }),
  })
  const from = Date.parse(`${span.from}T00:00:00Z`)
  const until = Date.parse(`${addDays(span.to, 1)}T00:00:00Z`)

  // Use the count already requested for the report only as a scheduling hint, not proof of completeness.
  const spans = annualCommits !== null && annualCommits <= STANDARD_PAGES * PAGE_SIZE ? [span] : splitSpan(span, STANDARD_PAGES)
  const pending: HistoryWindow[] = spans.map((dates) => ({ ...dates, page: 1, after: null }))
  for (let request = 1; request <= EXTENDED_PAGES && pending.length; request++) {
    if (!signedIn()) {
      if (standard) return standard
      graphql = false
      if (!needsAuthors) return seen.size ? snapshot(false) : null
    }
    const window = pending.shift()!
    const read = () => readPage(ctx, repo, window, graphql)
    const what = standard ? 'additional yearly commit authors' : graphql ? 'linked authors and co-authors' : 'yearly commit authors'
    let page = await attempt(ctx, what, async () => {
      try {
        return await read()
      } catch (error) {
        const retryable = error instanceof NetworkError || (error instanceof HttpError && error.status >= 500)
        if (!standard || !retryable || !await choose(true) || !signedIn()) throw error
        return read()
      }
    })
    if (standard && (!page || !signedIn())) return standard
    if (!page && graphql && needsAuthors) {
      // Keep the primary-author scan available if GitHub cannot serve linked co-authors.
      graphql = false
      page = await attempt(ctx, 'yearly commit authors', read)
    }
    // A failed co-author check must not turn the weekly list into a verified ranking.
    if (!page) return seen.size || !needsAuthors ? snapshot(false) : null
    if (coAuthors !== 'partial') coAuthors = page.coAuthors ?? (coAuthors ? 'partial' : undefined)
    for (const entry of page.entries) {
      const time = Date.parse(entry.date)
      if (time < from || time >= until || seen.has(entry.sha)) continue
      seen.add(entry.sha)
      if (!entry.author) unidentified++
      const credited = new Set<string>()
      for (const author of [entry.author, ...(entry.coAuthors ?? [])]) {
        if (!author) continue
        const key = isCopilotLogin(author.login) ? 'copilot' : author.login.toLowerCase()
        if (credited.has(key)) continue
        credited.add(key)
        const current = people.get(key)
        people.set(key, { ...(current ?? author), contributions: (current?.contributions ?? 0) + 1 })
      }
    }
    // Rotate through unfinished windows; quiet periods give their remaining pages to busy ones.
    if (page.more) pending.push({ ...window, page: window.page + 1, after: page.cursor })
    if (request === STANDARD_PAGES && pending.length) {
      // Entries are replaced, not mutated, so this fallback survives an interrupted extension.
      standard = snapshot(false)
      if (!await choose(false)) return standard
    }
  }
  return snapshot(pending.length === 0)
}
