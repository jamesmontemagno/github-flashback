/**
 * Cache hits are published first. Signed-in profiles overlap within one request budget; fresh anonymous profiles
 * remain sequential because of their smaller Search budget. One side failing never stops the other.
 */
import { classifyError, isAbort, type ErrorInfo } from '../app/wrappedState.ts'
import { getBoostToken, getBoostTokenVersion, subscribeBoostToken } from '../boost/tokenStore.ts'
import { resolveTokenViewer } from '../boost/viewer.ts'
import type { ResultScope } from '../data/cache.ts'
import { isFetchUsable } from '../data/freshness.ts'
import { GitHubRequestCoordinator } from '../data/client.ts'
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
  isCached?: (login: string, year: number, scope: ResultScope, anyRetained?: boolean) => Promise<boolean>
  /** `anyRetained`: also accept an older copy within retention (the visitor asked for the saved comparison). */
  readCached?: (login: string, year: number, scope: ResultScope, anyRetained?: boolean) => Promise<CollectedData | undefined>
  /** Read just in time; a public run never sees it. */
  getToken?: () => string | null
  /** The token owner's login, under which Boost results are saved. Only asked when a token is held. */
  getViewer?: () => Promise<string | null>
}

const defaultModules = async (): Promise<LoaderModules> => {
  const [{ collectAll }, { computeStats }] = await Promise.all([import('../data/collect.ts'), import('../stats/compute/index.ts')])
  return { collectAll: (options) => collectAll(options), computeStats: (data) => computeStats(data) }
}

/**
 * A saved full profile is preferred, since it holds more than a quick collection, but either one answers a comparison.
 * `anyRetained` takes the newest retained copy instead, matching the date "Load last Flashback" shows.
 */
const defaultReadCached = async (login: string, year: number, scope: ResultScope, anyRetained = false): Promise<CollectedData | undefined> => {
  try {
    const [{ getSharedCache }, { assessFreshness, isRetained }] = await Promise.all([import('../data/cache.ts'), import('../data/freshness.ts')])
    const now = new Date()
    let newest: { data: CollectedData; storedAt: number } | undefined
    for (const from of [scope, { ...scope, quick: true }]) {
      const stored = await getSharedCache().results.get(login, year, from)
      if (!stored) continue
      if (anyRetained) {
        if (isRetained(stored.storedAt, now) && (!newest || stored.storedAt > newest.storedAt)) newest = stored
      } else if (!stored.partial && assessFreshness({ year, through: stored.data.through, storedAt: stored.storedAt }, now).usable) {
        return stored.data
      }
    }
    return newest?.data
  } catch {
    return undefined
  }
}
const defaultIsCached = async (login: string, year: number, scope: ResultScope, anyRetained = false): Promise<boolean> =>
  (await defaultReadCached(login, year, scope, anyRetained)) !== undefined

/**
 * Finished profiles for this tab only, so flipping back to a comparison (or retrying one side) costs nothing.
 * Token-backed results are keyed apart from public ones. Saving in the browser is the data layer's job.
 */
const memory = new Map<string, WrappedStats>()
let memoryViewer: string | null = null
let tokenVersion = getBoostTokenVersion()
subscribeBoostToken(() => {
  const nextVersion = getBoostTokenVersion()
  if (nextVersion !== tokenVersion) clearCompareMemory()
  tokenVersion = nextVersion
})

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
  memoryViewer = null
}

function selectMemoryViewer(viewer: string | null): void {
  const next = viewer?.toLowerCase() ?? null
  if (next !== memoryViewer) {
    for (const key of memory.keys()) if (key.endsWith(':auth')) memory.delete(key)
    memoryViewer = next
  }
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
export async function countUncached(logins: readonly string[], year: number, deps: LoaderDeps = {}, anyRetained = false): Promise<number> {
  const authenticated = Boolean((deps.getToken ?? getBoostToken)())
  const isCached = deps.isCached ?? defaultIsCached
  // Compare token runs are always strictly public numbers (see `loadSide`), saved per token owner.
  const viewer = authenticated ? await (deps.getViewer ?? resolveTokenViewer)() : null
  if (authenticated) selectMemoryViewer(viewer)
  const scope: ResultScope | null = !authenticated ? { mode: 'public' } : viewer ? { mode: 'boost', viewer } : null
  const flags = await Promise.all(
    logins.map(
      async (login) => recall(memoryKey(login, year, authenticated)) !== undefined || (scope !== null && (await isCached(login, year, scope, anyRetained))),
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
  wrap: 'Finishing your comparison',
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
  /** Show any retained saved side, however old (the visitor pressed "Load last Flashback"). */
  preferSaved?: boolean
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
  coordinator?: GitHubRequestCoordinator,
): Promise<{ ready: boolean; fresh: boolean }> {
  const login = side === 'a' ? opts.a : opts.b
  const { signal, onEvent } = opts
  const key = memoryKey(login, opts.year, Boolean(token))
  onEvent({ type: 'start', side })
  try {
    let fresh = false
    const data = await modules.collectAll({
      username: login,
      year: opts.year,
      signal,
      // Compare shows a handful of headline figures, so it skips the slow, exact parts of a full profile.
      quick: true,
      onProgress: (progress) => {
        if (!signal.aborted && (opts.deps?.getToken ?? getBoostToken)() === token) onEvent({ type: 'progress', side, progress })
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
      ...(coordinator ? { coordinator } : {}),
    })
    const stats = modules.computeStats(data)
    if (signal.aborted || (opts.deps?.getToken ?? getBoostToken)() !== token) return { ready: false, fresh: false }
    memory.set(key, stats)
    onEvent({ type: 'ready', side, stats })
    return { ready: true, fresh }
  } catch (error) {
    if (token) scrub(error, token)
    if (signal.aborted || isAbort(error) || (opts.deps?.getToken ?? getBoostToken)() !== token) return { ready: false, fresh: false }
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
    if (token) scrub(error, token)
    for (const side of sides) opts.onEvent({ type: 'error', side, error: classifyError(error, side === 'a' ? opts.a : opts.b) })
    return { readySides, freshSides }
  }
  const [modules, viewer] = loaded
  const active = () => !opts.signal.aborted && (deps.getToken ?? getBoostToken)() === token
  if (!active()) return { readySides, freshSides }
  if (token) selectMemoryViewer(viewer)
  const scope: ResultScope | null = token ? (viewer ? { mode: 'boost', viewer } : null) : { mode: 'public' }
  const cached = await Promise.allSettled(sides.map(async (side) => {
    if (opts.refresh) return false
    const login = side === 'a' ? opts.a : opts.b
    const key = memoryKey(login, opts.year, Boolean(token))
    let stats = recall(key)
    let reopened = false
    if (!stats && scope) {
      const data = await (deps.readCached ?? defaultReadCached)(login, opts.year, scope, opts.preferSaved === true)
      if (data) stats = modules.computeStats(data)
      reopened = opts.preferSaved === true
    }
    if (!stats || !active()) return false
    // A reopened copy may be partial, so later ordinary comparisons must not recall it.
    if (!reopened) memory.set(key, stats)
    opts.onEvent({ type: 'ready', side, stats })
    return true
  }))
  const results = new Map<Side, { ready: boolean; fresh: boolean }>()
  const coordinator = token ? new GitHubRequestCoordinator({ authenticated: true }) : undefined
  const load = async (side: Side, index: number) => {
    if (!active()) return
    const saved = cached[index]
    if (saved.status === 'rejected') {
      if (token) scrub(saved.reason, token)
      opts.onEvent({ type: 'error', side, error: classifyError(saved.reason, side === 'a' ? opts.a : opts.b) })
      return
    }
    results.set(side, saved.value ? { ready: true, fresh: false } : await loadSide(opts, side, modules, token, viewer, coordinator))
  }
  if (token) await Promise.all(sides.map(load))
  else {
    for (const [index, side] of sides.entries()) await load(side, index)
  }
  for (const side of sides) {
    if (results.get(side)?.ready) readySides.push(side)
    if (results.get(side)?.fresh) freshSides.push(side)
  }
  return { readySides, freshSides }
}
