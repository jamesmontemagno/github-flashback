import type { AccentKey, IsoDate, Stat } from '../stats/types.ts'

/** Bump when the shape of `RepoStats` changes. */
export const REPO_SCHEMA_VERSION = 1

/** Version the optional scan separately so older reports can still be reopened. */
export const CO_AUTHOR_SCAN_VERSION = 1

/** A `Stat` that may also be a lower bound ("100+") rather than a point estimate. */
export interface RepoStat<T> extends Stat<T> {
  atLeast?: boolean
}

export interface RepoMeta {
  owner: string
  name: string
  fullName: string
  description: string | null
  /** https://github.com/owner/name */
  url: string
  /** The owner's avatar (user or organization). */
  avatarUrl: string | null
  stars: number
  forks: number
  language: string | null
  license: string | null
  /** ISO timestamp. */
  createdAt: string
  archived: boolean
  isFork: boolean
  /** GitHub reports a size of 0: nothing has been pushed yet. */
  isEmpty: boolean
}

export interface WeekBucket {
  /** Sunday that starts the week, `YYYY-MM-DD` (UTC). */
  start: IsoDate
  commits: number
}

export interface BusiestDay {
  date: IsoDate
  commits: number
}

export interface Contributor {
  login: string
  avatarUrl: string | null
  url: string
  /** Observed commit credits, including linked co-authorship when available. */
  commits: number
  /** Their first-ever commit to the repository landed this year. */
  firstTime: boolean
  /** `copilot`: GitHub Copilot's combined entry (coding agent and co-authored commits), drawn with the Copilot 3D head. */
  kind?: 'copilot'
}

export interface LanguageSlice {
  name: string
  bytes: number
  /** 0..1 */
  share: number
}

export interface ReleaseEntry {
  tag: string
  name: string
  /** `YYYY-MM-DD` */
  date: IsoDate
  prerelease: boolean
  url: string
}

export interface PersonalityTrait {
  label: string
  value: string
}

export interface Personality {
  id: string
  /** "The Fast Shipper" */
  name: string
  tagline: string
  /** A short celebratory paragraph. */
  copy: string
  /** Facts that earned the label, e.g. "42 releases". */
  traits: PersonalityTrait[]
  accent: AccentKey
}

export interface RepoTotals {
  commits: RepoStat<number>
  pullRequestsOpened: RepoStat<number>
  pullRequestsMerged: RepoStat<number>
  pullRequestsClosedUnmerged: RepoStat<number>
  issuesOpened: RepoStat<number>
  issuesClosed: RepoStat<number>
  releases: RepoStat<number>
  /** People credited on commits during the year, plus GitHub Copilot when it helped (other bots excluded). */
  contributors: RepoStat<number>
  /** People whose first-ever commit to the repository landed during the year. */
  newContributors: RepoStat<number>
  starsGained: RepoStat<number>
  forksGained: RepoStat<number>
}

export interface RepoActivity {
  weekly: RepoStat<WeekBucket[]>
  busiestDay: RepoStat<BusiestDay | null>
  busiestWeek: RepoStat<WeekBucket | null>
  /** 0 = January */
  busiestMonth: RepoStat<{ month: number; commits: number } | null>
  /** 0 = Sunday */
  busiestWeekday: RepoStat<{ weekday: number; commits: number; share: number } | null>
  busiestHour: RepoStat<{ hour: number; commits: number } | null>
  /** Twelve values, January first. */
  months: RepoStat<number[]>
  /** Seven values, Sunday first. */
  weekdays: RepoStat<number[] | null>
  /** Twenty-four values. */
  hours: RepoStat<number[] | null>
  activeWeeks: RepoStat<number>
  /** The longest unbroken run of weeks (or days when daily data exists) with commits. */
  streak: RepoStat<{ unit: 'day' | 'week'; length: number } | null>
}

export interface RepoPeople {
  /** Stored by observed commit count. Use `contributorCredits` for the display order and any ranks. */
  contributors: RepoStat<Contributor[]>
  /** New reports use the selected year. Older saved reports can contain an all-time fallback. */
  scope: 'year' | 'all-time'
  /** Identified automation accounts left off the wall. By default Copilot gets one combined credit instead. */
  bots: number
  /** The underlying contributor or commit listing was capped or interrupted. */
  truncated: boolean
  /** Present only after a complete dated scan with linked co-authors. */
  coAuthorScanVersion?: number
}

export interface RepoSpeed {
  medianMergeHours: RepoStat<number | null>
  /** Share of sampled merged PRs that merged within 24 hours (0..1). */
  mergedWithinDay: RepoStat<number | null>
  medianIssueCloseHours: RepoStat<number | null>
  medianFirstResponseHours: RepoStat<number | null>
}

/** GitHub Copilot's share of the year, from the Search API. */
export interface RepoCopilot {
  /** Coding agent commits plus commits co-authored with Copilot (a commit with both counts twice). */
  commits: RepoStat<number>
  /** Commits authored by the Copilot coding agent. */
  agentCommits: RepoStat<number>
  /** Commits with a `Co-authored-by: Copilot` trailer (Copilot in VS Code, the CLI, and the app). */
  coAuthoredCommits: RepoStat<number>
  /** Pull requests the Copilot coding agent opened. */
  agentPullRequests: RepoStat<number>
  /** Of those, the ones that were merged. */
  agentPullRequestsMerged: RepoStat<number>
  /** Pull requests Copilot code review reviewed. */
  reviewedPullRequests: RepoStat<number>
}

export interface RepoBudget {
  /** HTTP requests sent to api.github.com for this report. */
  requests: number
  /** Epoch seconds when a rate limit cleared, when one cut the report short. */
  rateLimitedUntil: number | null
  authenticated: boolean
}

export interface RepoStats {
  schemaVersion: typeof REPO_SCHEMA_VERSION
  repo: RepoMeta
  year: number
  /** Last day covered, `YYYY-MM-DD` (today for the current year). */
  through: IsoDate
  isPartialYear: boolean
  /** The repository was created after the year ended. */
  notYetCreated: boolean
  totals: RepoTotals
  /** Absent only in reports saved before star charts were added. */
  starHistory?: RepoStarHistory
  activity: RepoActivity
  people: RepoPeople
  copilot: RepoCopilot
  speed: RepoSpeed
  languages: RepoStat<LanguageSlice[]>
  releases: RepoStat<ReleaseEntry[]>
  personality: Personality
  /** Footnotes for sampled, estimated, or unavailable numbers. */
  notes: string[]
  warnings: string[]
  budget: RepoBudget
  /** ISO timestamp of the collection. */
  generatedAt: string
  /** Built from the bundled sample, not from GitHub. */
  demo: boolean
}

/** What the collector hands to `computeRepoStats`: raw, already-validated GitHub data. */
export interface RawRepo {
  owner: string
  name: string
  description: string | null
  avatarUrl: string | null
  stars: number
  forks: number
  language: string | null
  license: string | null
  createdAt: string
  archived: boolean
  isFork: boolean
  isEmpty: boolean
}

export interface RawCommitWeek {
  /** Unix seconds of the Sunday that starts the week. */
  week: number
  total: number
  /** Sunday first. */
  days: number[]
}

export interface RawContributorWeek {
  /** Unix seconds of the Sunday that starts the week. */
  w: number
  /** Commits. */
  c: number
}

export interface RawContributorStats {
  login: string
  avatarUrl: string | null
  isBot: boolean
  weeks: RawContributorWeek[]
}

export interface RawListedContributor {
  login: string
  avatarUrl: string | null
  isBot: boolean
  contributions: number
}

export interface RawContributorSample {
  contributors: RawListedContributor[]
  /** Unique dated commits inspected on the default branch. */
  commits: number
  /** The dated commit listing was exhausted, rather than capped or interrupted. */
  complete: boolean
  /** Commits whose author could not be linked to a GitHub profile. */
  unidentified: number
  /** GitHub-linked co-authors within the pages read. Absent for a primary-author-only REST scan. */
  coAuthors?: 'included' | 'partial'
}

export interface RawTimedItem {
  createdAt: string
  closedAt: string
}

export interface RawRelease {
  tag: string
  name: string
  publishedAt: string
  prerelease: boolean
  url: string
}

/** A count from the Search API. */
export interface RawCount {
  total: number
  /** GitHub flagged the search as incomplete. */
  incomplete: boolean
}

export interface RawAgentPullRequests extends RawCount {
  /** Merged pull requests among the `read` items GitHub returned. */
  merged: number
  read: number
}

export interface RawCopilot {
  /** `author:copilot-swe-agent[bot]` commit search. */
  agentCommits: RawCount | null
  /** `"Co-authored-by: Copilot"` commit search. */
  coAuthoredCommits: RawCount | null
  agentPullRequests: RawAgentPullRequests | null
  reviewedPullRequests: RawCount | null
  /**
   * Copilot commits (either kind) dated before the year began. A total of 0 means Copilot is new to the repository;
   * null means the check failed, absent means it wasn't run.
   */
  priorCommits?: RawCount | null
}

export interface RawStarsResult {
  series?: StarSeries
  gained: number
  /** Number of star-history pages fetched. */
  pages: number
}

export interface RawForksResult {
  gained: number
  /** The first page was full of this year's forks, so the true number is higher. */
  atLeast: boolean
}

export interface RepoRaw {
  repo: RawRepo
  year: number
  through: IsoDate
  /** ISO timestamp of the collection (for deterministic output in tests). */
  collectedAt: string
  commits: RawCount | null
  prsOpened: RawCount | null
  prsMerged: RawCount | null
  prsClosedUnmerged: RawCount | null
  issuesOpened: RawCount | null
  issuesClosed: RawCount | null
  mergedSample: RawTimedItem[] | null
  closedIssueSample: RawTimedItem[] | null
  /** Last 52 weeks only; present when it covers the whole year. */
  commitActivity: RawCommitWeek[] | null
  /** All-time weekly commits per contributor (GitHub lists at most 100 people). */
  contributorStats: RawContributorStats[] | null
  /** Whether the statistics response hit GitHub's cap before filtering unlinked profiles. */
  contributorStatsCapped?: boolean
  /** Dated default-branch credits supplement capped statistics and check linked co-authors when signed in. */
  contributorSample: RawContributorSample | null
  /** `[weekday 0-6, hour 0-23, commits]` rows, all-time. */
  punchCard: [number, number, number][] | null
  languages: Record<string, number> | null
  releases: RawRelease[] | null
  /** The releases listing was cut off before reaching the start of the year. */
  releasesTruncated: boolean
  stars: RawStarsResult | null
  starHistory?: RepoStarHistory
  forksGained: RawForksResult | null
  /** GitHub Copilot searches; missing means they were not run. */
  copilot?: RawCopilot | null
  warnings: string[]
  budget: RepoBudget
  demo?: boolean
}
import type { RepoStarHistory, StarSeries } from './stars.ts'
