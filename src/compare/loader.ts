/**
 * Non-React orchestrator for loading two profiles. Sides load one after the other (GitHub search is capped at 10
 * a minute, so parallel loading would only trade places in the queue), one side failing never stops the other,
 * and aborting stops everything quietly.
 */
import { classifyError, isAbort, type ErrorInfo } from '../app/wrappedState.ts'
import { getBoostToken, getIncludePrivate, getTokenLogin } from '../boost/tokenStore.ts'
import type { CollectedData, CollectOptions, CollectProgress } from '../data/types.ts'
import type { WrappedStats } from '../stats/types.ts'
import type { Side } from './rows.ts'

export type LoaderEvent =
  | { type: 'start'; side: Side }
  | { type: 'progress'; side: Side; progress: CollectProgress }
  | { type: 'ready'; side: Side; stats: WrappedStats }
  | { type: 'error'; side: Side; error: ErrorInfo }

export interface LoaderModules {
  collectAll: (options: CollectOptions) => Promise<CollectedData>
  computeStats: (data: CollectedData) => WrappedStats
}

export interface LoaderDeps {
  loadModules?: () => Promise<LoaderModules>
  /** Whether the shared cache already holds a fresh result for this profile (so loading it is cheap). */
  isCached?: (login: string, year: number) => Promise<boolean>
  /** Read just in time; a public run never sees it. */
  getToken?: () => string | null
  /** Whether the visitor allowed private contributions for token runs. Defaults to the in-memory choice (off). */
  getIncludePrivate?: () => boolean
  /** Owner of the held token, when known: private contributions are only requested for that account. */
  getTokenLogin?: () => string | null
}

const defaultModules = async (): Promise<LoaderModules> => {
  const [{ collectAll }, { computeStats }] = await Promise.all([import('../data/collect.ts'), import('../stats/compute/index.ts')])
  return { collectAll: (options) => collectAll(options), computeStats: (data) => computeStats(data) }
}

const defaultIsCached = async (login: string, year: number): Promise<boolean> => {
  try {
    const { getSharedCache, isFresh } = await import('../data/cache.ts')
    const stored = await getSharedCache().results.get(login, year)
    return Boolean(stored) && isFresh(stored as NonNullable<typeof stored>, new Date())
  } catch {
    return false
  }
}

/**
 * Finished profiles for this tab only, so flipping back to a comparison (or retrying one side) costs nothing.
 * Token-backed results stay in memory and are keyed apart from public ones; nothing here is ever persisted.
 */
const memory = new Map<string, WrappedStats>()

const memoryKey = (login: string, year: number, authenticated: boolean, includePrivate = false): string =>
  `${login.toLowerCase()}:${year}:${authenticated ? (includePrivate ? 'auth-private' : 'auth') : 'pub'}`

export function clearCompareMemory(): void {
  memory.clear()
}

export function peekCompareMemory(login: string, year: number, authenticated = false, includePrivate = false): WrappedStats | undefined {
  return memory.get(memoryKey(login, year, authenticated, includePrivate))
}

/** People already loaded in this tab for a year and mode, most recent first. Bringing one back costs no requests. */
export function listCompareMemory(year: number, authenticated = false, includePrivate = false): WrappedStats[] {
  const suffix = memoryKey('', year, authenticated, includePrivate)
  return [...memory.entries()]
    .filter(([key]) => key.endsWith(suffix))
    .map(([, stats]) => stats)
    .reverse()
}

/** Keeps a token out of any message the UI might render. */
function scrub(error: unknown, token: string): void {
  if (!(error instanceof Error)) return
  if (error.message.includes(token)) error.message = error.message.split(token).join('[token]')
  if (error.stack?.includes(token)) error.stack = error.stack.split(token).join('[token]')
}

/** Private contributions belong only to the token's own account (unknown owner: the visitor's choice stands). */
function ownsToken(login: string, deps: LoaderDeps): boolean {
  const owner = (deps.getTokenLogin ?? getTokenLogin)()
  return owner === null || owner.toLowerCase() === login.toLowerCase()
}

/** Profiles that would need real network work: not in memory and not freshly cached. */
export async function countUncached(logins: readonly string[], year: number, deps: LoaderDeps = {}): Promise<number> {
  const authenticated = Boolean((deps.getToken ?? getBoostToken)())
  const includePrivate = authenticated && (deps.getIncludePrivate ?? getIncludePrivate)()
  const isCached = deps.isCached ?? defaultIsCached
  const flags = await Promise.all(
    logins.map(
      async (login) =>
        memory.has(memoryKey(login, year, authenticated, includePrivate && ownsToken(login, deps))) || (!authenticated && (await isCached(login, year))),
    ),
  )
  return flags.filter((cached) => !cached).length
}

/** Neutral (third-person) step labels: the collector's own copy is written to "you". */
const STEP_LABELS: Record<string, string> = {
  profile: 'Finding the profile',
  calendar: 'Reading the contribution calendar',
  history: 'Looking back over the years',
  repos: 'Browsing repositories',
  commits: 'Counting commits',
  prs: 'Tallying pull requests',
  issues: 'Sorting through issues',
  reviews: 'Counting reviews',
  stars: 'Counting stars given',
  copilot: 'Checking in on Copilot',
  boost: 'Adding up exact numbers',
  community: 'Counting conversations joined',
  wrap: 'Wrapping it up',
}

export function compareProgressLabel(progress: Pick<CollectProgress, 'step'> | null): string {
  if (!progress) return 'Getting ready'
  return STEP_LABELS[progress.step] ?? 'Working on it'
}

export interface RunCompareOptions {
  a: string
  b: string
  year: number
  signal: AbortSignal
  onEvent: (event: LoaderEvent) => void
  /** Load only these sides (used to retry a single side). */
  sides?: readonly Side[]
  deps?: LoaderDeps
}

async function loadSide(
  opts: RunCompareOptions,
  side: Side,
  modules: LoaderModules,
  token: string | null,
  includePrivate: boolean,
): Promise<void> {
  const login = side === 'a' ? opts.a : opts.b
  const { signal, onEvent } = opts
  includePrivate = includePrivate && ownsToken(login, opts.deps ?? {})
  const key = memoryKey(login, opts.year, Boolean(token), includePrivate)
  const remembered = memory.get(key)
  if (remembered) {
    onEvent({ type: 'ready', side, stats: remembered })
    return
  }
  onEvent({ type: 'start', side })
  try {
    const data = await modules.collectAll({
      username: login,
      year: opts.year,
      signal,
      onProgress: (progress) => {
        if (!signal.aborted) onEvent({ type: 'progress', side, progress })
      },
      ...(token ? { token, includePrivate } : {}),
    })
    const stats = modules.computeStats(data)
    if (signal.aborted) return
    memory.set(key, stats)
    onEvent({ type: 'ready', side, stats })
  } catch (error) {
    if (token) scrub(error, token)
    if (signal.aborted || isAbort(error)) return
    onEvent({ type: 'error', side, error: classifyError(error, login) })
  }
}

export async function runCompare(opts: RunCompareOptions): Promise<void> {
  const deps = opts.deps ?? {}
  const token = (deps.getToken ?? getBoostToken)()
  const includePrivate = Boolean(token) && (deps.getIncludePrivate ?? getIncludePrivate)()
  const sides = opts.sides ?? (['a', 'b'] as const)
  let modules: LoaderModules
  try {
    modules = await (deps.loadModules ?? defaultModules)()
  } catch (error) {
    if (opts.signal.aborted) return
    for (const side of sides) opts.onEvent({ type: 'error', side, error: classifyError(error, side === 'a' ? opts.a : opts.b) })
    return
  }
  for (const side of sides) {
    if (opts.signal.aborted) return
    await loadSide(opts, side, modules, token, includePrivate)
  }
}
