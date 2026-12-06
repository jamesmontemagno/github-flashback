/**
 * Non-React orchestrator for loading two profiles. Sides load one after the other (GitHub search is capped at 10
 * a minute, so parallel loading would only trade places in the queue), one side failing never stops the other,
 * and aborting stops everything quietly.
 */
import { classifyError, isAbort, type ErrorInfo } from '../app/wrappedState.ts'
import { getBoostToken } from '../boost/tokenStore.ts'
import { resolveTokenViewer } from '../boost/viewer.ts'
import type { ResultScope } from '../data/cache.ts'
import { isFetchUsable } from '../data/freshness.ts'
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
  /** Whether the browser cache already holds a usable result for this profile (so loading it is cheap). */
  isCached?: (login: string, year: number, scope: ResultScope) => Promise<boolean>
  /** Read just in time; a public run never sees it. */
  getToken?: () => string | null
  /** The token owner's login, under which Boost results are saved. Only asked when a token is held. */
  getViewer?: () => Promise<string | null>
}

const defaultModules = async (): Promise<LoaderModules> => {
  const [{ collectAll }, { computeStats }] = await Promise.all([import('../data/collect.ts'), import('../stats/compute/index.ts')])
  return { collectAll: (options) => collectAll(options), computeStats: (data) => computeStats(data) }
}

const defaultIsCached = async (login: string, year: number, scope: ResultScope): Promise<boolean> => {
  try {
    const [{ getSharedCache }, { assessFreshness }] = await Promise.all([import('../data/cache.ts'), import('../data/freshness.ts')])
    const stored = await getSharedCache().results.get(login, year, scope)
    return !!stored && assessFreshness({ year, through: stored.data.through, storedAt: stored.storedAt }, new Date()).usable
  } catch {
    return false
  }
}

/**
 * Finished profiles for this tab only, so flipping back to a comparison (or retrying one side) costs nothing.
 * Token-backed results are keyed apart from public ones. Saving in the browser is the data layer's job.
 */
const memory = new Map<string, WrappedStats>()

const memoryKey = (login: string, year: number, authenticated: boolean): string =>
  `${login.toLowerCase()}:${year}:${authenticated ? 'auth' : 'pub'}`

/** A remembered profile that is still fresh enough to show (see `data/freshness.ts`); older ones are forgotten. */
function recall(key: string): WrappedStats | undefined {
  const stats = memory.get(key)
  if (stats && !isFetchUsable(stats, new Date())) {
    memory.delete(key)
    return undefined
  }
  return stats
}

export function clearCompareMemory(): void {
  memory.clear()
}

export function peekCompareMemory(login: string, year: number, authenticated = false): WrappedStats | undefined {
  return recall(memoryKey(login, year, authenticated))
}

/** People already loaded in this tab for a year and mode, most recent first. Bringing one back costs no requests. */
export function listCompareMemory(year: number, authenticated = false): WrappedStats[] {
  const suffix = memoryKey('', year, authenticated)
  return [...memory.keys()]
    .filter((key) => key.endsWith(suffix))
    .flatMap((key) => recall(key) ?? [])
    .reverse()
}

/** Keeps a token out of any message the UI might render. */
function scrub(error: unknown, token: string): void {
  if (!(error instanceof Error)) return
  if (error.message.includes(token)) error.message = error.message.split(token).join('[token]')
  if (error.stack?.includes(token)) error.stack = error.stack.split(token).join('[token]')
}

/** Profiles that would need real network work: not in memory and without a usable copy in the browser. */
export async function countUncached(logins: readonly string[], year: number, deps: LoaderDeps = {}): Promise<number> {
  const authenticated = Boolean((deps.getToken ?? getBoostToken)())
  const isCached = deps.isCached ?? defaultIsCached
  // Compare token runs are always strictly public numbers (see `loadSide`), saved per token owner.
  const viewer = authenticated ? await (deps.getViewer ?? resolveTokenViewer)() : null
  const scope: ResultScope | null = !authenticated ? { mode: 'public' } : viewer ? { mode: 'boost', viewer } : null
  const flags = await Promise.all(
    logins.map(
      async (login) => recall(memoryKey(login, year, authenticated)) !== undefined || (scope !== null && (await isCached(login, year, scope))),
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
  /** Skip remembered and saved results and fetch both profiles again. */
  refresh?: boolean
  deps?: LoaderDeps
}

export interface RunCompareResult {
  readySides: readonly Side[]
  freshSides: readonly Side[]
}

async function loadSide(
  opts: RunCompareOptions,
  side: Side,
  modules: LoaderModules,
  token: string | null,
  viewer: string | null,
): Promise<{ ready: boolean; fresh: boolean }> {
  const login = side === 'a' ? opts.a : opts.b
  const { signal, onEvent } = opts
  const key = memoryKey(login, opts.year, Boolean(token))
  const remembered = opts.refresh ? undefined : recall(key)
  if (remembered) {
    onEvent({ type: 'ready', side, stats: remembered })
    return { ready: true, fresh: false }
  }
  onEvent({ type: 'start', side })
  try {
    let fresh = false
    const data = await modules.collectAll({
      username: login,
      year: opts.year,
      signal,
      onProgress: (progress) => {
        if (!signal.aborted) onEvent({ type: 'progress', side, progress })
      },
      ...(opts.refresh ? { refresh: true } : {}),
      ...(token
        ? {
            onFresh: () => {
              if (!signal.aborted && (opts.deps?.getToken ?? getBoostToken)() === token) fresh = true
            },
          }
        : {}),
      ...(token ? { token, includePrivate: false, viewer } : {}),
    })
    const stats = modules.computeStats(data)
    if (signal.aborted) return { ready: false, fresh: false }
    memory.set(key, stats)
    onEvent({ type: 'ready', side, stats })
    return { ready: true, fresh }
  } catch (error) {
    if (token) scrub(error, token)
    if (signal.aborted || isAbort(error)) return { ready: false, fresh: false }
    onEvent({ type: 'error', side, error: classifyError(error, login) })
    return { ready: false, fresh: false }
  }
}

export async function runCompare(opts: RunCompareOptions): Promise<RunCompareResult> {
  const deps = opts.deps ?? {}
  const token = (deps.getToken ?? getBoostToken)()
  const sides = opts.sides ?? (['a', 'b'] as const)
  const readySides: Side[] = []
  const freshSides: Side[] = []
  let loaded: [LoaderModules, string | null]
  try {
    loaded = await Promise.all([
      (deps.loadModules ?? defaultModules)(),
      token ? (deps.getViewer ?? resolveTokenViewer)() : Promise.resolve(null),
    ])
  } catch (error) {
    if (opts.signal.aborted) return { readySides, freshSides }
    for (const side of sides) opts.onEvent({ type: 'error', side, error: classifyError(error, side === 'a' ? opts.a : opts.b) })
    return { readySides, freshSides }
  }
  const [modules, viewer] = loaded
  for (const side of sides) {
    if (opts.signal.aborted) return { readySides, freshSides }
    const result = await loadSide(opts, side, modules, token, viewer)
    if (result.ready) readySides.push(side)
    if (result.fresh) freshSides.push(side)
  }
  return { readySides, freshSides }
}
