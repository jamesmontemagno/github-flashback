/**
 * Deterministic `CollectedData` builders for unit, e2e, and QA tests.
 * `makeCollectedData()` is a realistic, fully-populated 2025 year for `octocat`; pass a deep-partial
 * override to tweak any part (arrays are replaced wholesale, objects are merged).
 */
import type {
  CollectedData,
  Counted,
  RawCommit,
  RawIssue,
  RawPr,
  RawRepo,
  RawThread,
} from '../../data/types.ts'
import type { DayCount, IsoDate } from '../types.ts'
import { hashSeed, mulberry32 } from '../../util/rng.ts'
import type { Rng } from '../../util/rng.ts'
import { addDays, dayDiff, isoFromParts, weekdayOf } from './dates.ts'

export type DeepPartial<T> = T extends readonly (infer U)[]
  ? U[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T

/** A clock after the fixture year so `isPartialYear` is false by default. */
export const FIXTURE_NOW = new Date('2026-01-02T12:00:00.000Z')

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function mergeDeep<T>(base: T, patch: DeepPartial<T> | undefined): T {
  if (patch === undefined) return base
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch as T
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    out[key] = mergeDeep(out[key], value as DeepPartial<unknown>)
  }
  return out as T
}

export const counted = (total: number, flags: Partial<Omit<Counted, 'total'>> = {}): Counted => ({
  total,
  ok: flags.ok ?? true,
  incomplete: flags.incomplete ?? false,
})

export function levelFor(count: number, max: number): DayCount['level'] {
  if (count <= 0 || max <= 0) return 0
  const ratio = count / max
  if (ratio > 0.75) return 4
  if (ratio > 0.5) return 3
  if (ratio > 0.25) return 2
  return 1
}

export function makeDay(date: IsoDate, count: number, max = Math.max(count, 1)): DayCount {
  return { date, count, level: levelFor(count, max) }
}

/** Dense Jan 1..through series; `countFor` receives the date and zero-based day index. */
export function makeCalendarDays(
  year: number,
  through: IsoDate,
  countFor: (date: IsoDate, index: number) => number,
): DayCount[] {
  const start = isoFromParts(year, 1, 1)
  const length = dayDiff(start, through) + 1
  const counts: { date: IsoDate; count: number }[] = []
  for (let i = 0; i < length; i++) {
    const date = addDays(start, i)
    counts.push({ date, count: Math.max(0, Math.round(countFor(date, i))) })
  }
  const max = counts.reduce((m, d) => Math.max(m, d.count), 0)
  return counts.map((d) => makeDay(d.date, d.count, max))
}

export const makeCommit = (overrides: Partial<RawCommit> = {}): RawCommit => {
  const sha = overrides.sha ?? 'a'.repeat(40)
  return {
    sha,
    repo: 'octocat/hello-world',
    url: `https://github.com/octocat/hello-world/commit/${sha}`,
    message: 'feat: add a thing',
    authoredAt: '2025-03-11T14:30:00.000-07:00',
    ...overrides,
  }
}

export const makePr = (overrides: Partial<RawPr> = {}): RawPr => {
  const repo = overrides.repo ?? 'octocat/hello-world'
  const number = overrides.number ?? 1
  return {
    number,
    title: `Pull request ${number}`,
    repo,
    url: `https://github.com/${repo}/pull/${number}`,
    createdAt: '2025-03-10T10:00:00Z',
    closedAt: '2025-03-10T16:00:00Z',
    mergedAt: '2025-03-10T16:00:00Z',
    state: 'closed',
    comments: 0,
    author: 'octocat',
    ...overrides,
  }
}

export const makeIssue = (overrides: Partial<RawIssue> = {}): RawIssue => {
  const repo = overrides.repo ?? 'octocat/hello-world'
  const number = overrides.number ?? 1
  return {
    number,
    title: `Issue ${number}`,
    repo,
    url: `https://github.com/${repo}/issues/${number}`,
    createdAt: '2025-03-10T10:00:00Z',
    closedAt: null,
    state: 'open',
    comments: 0,
    author: 'octocat',
    ...overrides,
  }
}

export const makeThread = (overrides: Partial<RawThread> = {}): RawThread => {
  const repo = overrides.repo ?? 'octocat/hello-world'
  const number = overrides.number ?? 1
  const kind = overrides.kind ?? 'pr'
  const author = overrides.author ?? 'alice'
  return {
    number,
    title: `Thread ${number}`,
    repo,
    url: `https://github.com/${repo}/${kind === 'pr' ? 'pull' : 'issues'}/${number}`,
    kind,
    comments: 3,
    author,
    authorAvatarUrl: `https://avatars.githubusercontent.com/${author}`,
    createdAt: '2025-03-10T10:00:00Z',
    ...overrides,
  }
}

const REPOS: RawRepo[] = [
  makeRepo('octocat/hello-world', 'TypeScript', 128),
  makeRepo('octocat/game-engine', 'Rust', 64),
  makeRepo('octocat/data-notes', 'Python', 22),
  makeRepo('octocat/dotfiles', 'Shell', 9),
  makeRepo('octocat/site', 'JavaScript', 5),
  makeRepo('octocat/spoon-knife', 'HTML', 12, true),
]

function makeRepo(fullName: string, language: string | null, stars: number, fork = false): RawRepo {
  return {
    fullName,
    url: `https://github.com/${fullName}`,
    stars,
    language,
    createdAt: '2019-05-01T00:00:00Z',
    pushedAt: '2025-11-20T00:00:00Z',
    fork,
    archived: false,
  }
}

const SUBJECTS = [
  'feat: add dark mode toggle',
  'fix: handle empty state in the list view',
  'refactor: simplify cache invalidation',
  'docs: update the readme',
  'test: cover the retry logic',
  'chore: bump dependencies',
  'fix: typo in config',
  'feat(ui): polish the settings page',
  'perf: speed up the parser',
  'Merge pull request #12 from octocat/feature',
  ':sparkles: add the new onboarding flow',
  'fix flaky test',
]

/** Relative likelihood of a commit landing in each local hour (a typical daytime developer with a few late nights). */
const HOUR_WEIGHTS = [1, 0.5, 0.3, 0.2, 0.1, 0.2, 0.5, 1, 2, 4, 5, 5, 3, 4, 5, 5, 4, 3, 2, 2, 2, 2, 2, 1.5]

function weightedIndex(rng: Rng, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  let roll = rng() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i] as number
    if (roll < 0) return i
  }
  return weights.length - 1
}

const pad = (n: number): string => String(n).padStart(2, '0')

export function makeCommitSample(
  rng: Rng,
  year: number,
  count: number,
  opts: { repos?: readonly string[]; hourWeights?: readonly number[]; offset?: string } = {},
): RawCommit[] {
  const repos = opts.repos ?? ['octocat/hello-world', 'octocat/hello-world', 'octocat/game-engine', 'octocat/data-notes']
  const weights = opts.hourWeights ?? HOUR_WEIGHTS
  const offset = opts.offset ?? '-07:00'
  const out: RawCommit[] = []
  for (let i = 0; i < count; i++) {
    const date = addDays(isoFromParts(year, 1, 1), Math.floor(rng() * 365))
    const hour = weightedIndex(rng, weights)
    const repoName = repos[Math.floor(rng() * repos.length)] as string
    const sha = (hashSeed(`${year}:${i}`).toString(16) + hashSeed(`sha:${i}`).toString(16)).padEnd(40, '0')
    out.push({
      sha,
      repo: repoName,
      url: `https://github.com/${repoName}/commit/${sha}`,
      message: SUBJECTS[Math.floor(rng() * SUBJECTS.length)] as string,
      authoredAt: `${date}T${pad(hour)}:${pad(Math.floor(rng() * 60))}:00.000${offset}`,
    })
  }
  return out
}

const COLLABORATORS = ['alice', 'bob', 'carol', 'dave', 'erin', 'dependabot[bot]']

function makeThreads(rng: Rng, count: number, kindWeights: { pr: number }): RawThread[] {
  const out: RawThread[] = []
  for (let i = 0; i < count; i++) {
    const author = COLLABORATORS[Math.floor(rng() * COLLABORATORS.length)] as string
    const repoName = rng() < 0.7 ? 'octocat/hello-world' : 'vercel/next.js'
    out.push(
      makeThread({
        number: 100 + i,
        repo: repoName,
        kind: rng() < kindWeights.pr ? 'pr' : 'issue',
        author,
        comments: 1 + Math.floor(rng() * 12),
        title: `Discussion ${100 + i}`,
      }),
    )
  }
  return out
}

function makePrSample(year: number, rng: Rng): RawPr[] {
  const out: RawPr[] = []
  const repos = ['octocat/hello-world', 'octocat/hello-world', 'octocat/game-engine', 'vercel/next.js', 'facebook/react']
  for (let i = 0; i < 30; i++) {
    const created = new Date(Date.UTC(year, 0, 5 + i * 11, 9 + (i % 8)))
    const hoursOpen = 1 + Math.floor(rng() * 72)
    const merged = i % 5 !== 4
    const end = new Date(created.getTime() + hoursOpen * 3_600_000).toISOString()
    out.push(
      makePr({
        number: 200 + i,
        repo: repos[i % repos.length] as string,
        createdAt: created.toISOString(),
        closedAt: end,
        mergedAt: merged ? end : null,
        state: 'closed',
        comments: Math.floor(rng() * 9),
      }),
    )
  }
  return out
}

export function makeCollectedData(overrides?: DeepPartial<CollectedData>): CollectedData {
  const year = overrides?.year ?? 2025
  const username = overrides?.username ?? 'octocat'
  const through = overrides?.through ?? isoFromParts(year, 12, 31)
  const rng = mulberry32(hashSeed(`${username}:${year}`))

  const days = makeCalendarDays(year, through, (date, index) => {
    if (date === isoFromParts(year, 3, 14)) return 42
    const quiet = date >= isoFromParts(year, 8, 10) && date <= isoFromParts(year, 8, 20)
    if (quiet) return 0
    const weekend = weekdayOf(date) === 0 || weekdayOf(date) === 6
    const base = weekend ? 1.2 : 4.5
    return rng() < (weekend ? 0.35 : 0.8) ? base + rng() * 6 + (index % 17 === 0 ? 5 : 0) : 0
  })
  const total = days.reduce((sum, d) => sum + d.count, 0)

  const commits = makeCommitSample(rng, year, 120)
  const pullRequests = makePrSample(year, rng)

  const base: CollectedData = {
    username,
    year,
    fetchedAt: `${year + 1}-01-02T00:00:00.000Z`,
    through,
    profile: {
      login: username,
      id: 583231,
      name: 'The Octocat',
      avatarUrl: `https://avatars.githubusercontent.com/${username}`,
      htmlUrl: `https://github.com/${username}`,
      bio: 'Making things.',
      company: '@github',
      location: 'San Francisco',
      createdAt: '2011-01-25T18:44:36Z',
      followers: 1200,
      following: 9,
      publicRepos: REPOS.length,
      publicGists: 8,
      type: 'User',
    },
    orgs: [{ login: 'github', avatarUrl: 'https://avatars.githubusercontent.com/u/9919' }],
    repos: REPOS.map((r) => ({ ...r })),
    calendar: { days, source: 'graphql', previousYearTotal: Math.round(total * 0.8) },
    counts: {
      commits: counted(commits.length * 10),
      pullRequests: counted(pullRequests.length),
      pullRequestsMerged: counted(pullRequests.filter((p) => p.mergedAt).length),
      issuesOpened: counted(14),
      issuesClosed: counted(11),
      reviews: counted(38),
      commentedThreads: counted(96),
      ossPullRequests: counted(pullRequests.filter((p) => !p.repo.startsWith(`${username}/`)).length),
      newRepos: counted(2),
    },
    collaboratorStars: counted(500),
    starsGiven: { total: 47, ok: true, incomplete: false },
    samples: {
      pullRequests,
      issues: [
        makeIssue({ number: 300, createdAt: `${year}-02-01T10:00:00Z`, comments: 4 }),
        makeIssue({ number: 301, createdAt: `${year}-06-12T10:00:00Z`, state: 'closed', closedAt: `${year}-06-13T10:00:00Z` }),
      ],
      commits,
      commentedThreads: makeThreads(rng, 40, { pr: 0.6 }),
      reviewedThreads: makeThreads(rng, 25, { pr: 1 }),
    },
    copilot: {
      codingAgentPrs: counted(2),
      codingAgentPrsMerged: counted(1),
      codingAgentSample: [
        makePr({ number: 900, repo: 'octocat/hello-world', author: 'Copilot' }),
        makePr({ number: 901, repo: 'octocat/data-notes', author: 'Copilot' }),
      ],
      reviewedByCopilot: counted(1),
      coAuthoredCommits: counted(3),
    },
    boost: null,
    warnings: [],
    rateLimit: { remaining: 40, limit: 60, resetAt: null, requestsMade: 20 },
  }
  return mergeDeep(base, overrides)
}

/** A user with no activity at all: empty calendar year, empty samples, every count zero. */
export function makeZeroActivityData(overrides?: DeepPartial<CollectedData>): CollectedData {
  const year = overrides?.year ?? 2025
  const through = overrides?.through ?? isoFromParts(year, 12, 31)
  const zero = counted(0)
  const base = makeCollectedData({
    year,
    through,
    repos: [],
    calendar: { days: makeCalendarDays(year, through, () => 0), previousYearTotal: 0 },
    counts: {
      commits: zero,
      pullRequests: zero,
      pullRequestsMerged: zero,
      issuesOpened: zero,
      issuesClosed: zero,
      reviews: zero,
      commentedThreads: zero,
      ossPullRequests: zero,
      newRepos: zero,
    },
    collaboratorStars: zero,
    starsGiven: zero,
    samples: { pullRequests: [], issues: [], commits: [], commentedThreads: [], reviewedThreads: [] },
    copilot: {
      codingAgentPrs: zero,
      codingAgentPrsMerged: zero,
      codingAgentSample: [],
      reviewedByCopilot: zero,
      coAuthoredCommits: zero,
    },
    profile: { publicRepos: 0 },
  })
  return mergeDeep(base, overrides)
}
