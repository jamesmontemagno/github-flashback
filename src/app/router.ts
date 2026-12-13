/**
 * Tiny hash router: `#/`, `#/u/<user>?year=YYYY`, `#/compare[/<a>/<b>]?year=`, `#/repo[/<owner>/<name>]?year=`,
 * `#/copilot?year=`, `#/copilot/report?year=&demo=1`, `#/demo?variant=&year=`, `#/about`. Unknown hashes fall back to landing.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { SampleVariant } from '../stats/sample.ts'
import { isValidRepoName, isValidUsername } from './username.ts'
import { currentYear, normalizeYear } from './years.ts'
import { reportIds, type ReportKind } from './reportKinds.ts'

export type Route =
  | { name: 'landing'; kind?: ReportKind; year?: number }
  | { name: 'results'; username: string; year: number }
  /** Public, owner-published snapshot; no sign-in is needed to read it. */
  | { name: 'shared'; username: string; year: number }
  /** Head-to-head. `a`/`b` are absent on the empty form; `demo` compares two sample profiles without any network. */
  | { name: 'compare'; a?: string; b?: string; year: number; demo?: boolean }
  /** A single repository's year. `owner`/`repo` are absent on the empty form; `demo` uses sample data. */
  | {
      name: 'repo'
      owner?: string
      repo?: string
      year: number
      demo?: boolean
    }
  /** Just the visitor's own Copilot export, no GitHub data and no sign-in. */
  | { name: 'copilot'; year: number }
  /** The loaded AI usage export as its own report. `demo` shows the made-up example without touching the import. */
  | { name: 'copilotReport'; year: number; demo?: boolean }
  | { name: 'demo'; variant: SampleVariant; year?: number }
  | { name: 'about'; section?: AboutSection }

/** Sub-routes of `#/about`, e.g. `#/about/privacy`. */
export const aboutSections = ['tags', 'methodology', 'copilot', 'privacy', 'accessibility', 'legal'] as const
export type AboutSection = (typeof aboutSections)[number]

function isAboutSection(value: string | undefined): value is AboutSection {
  return value !== undefined && (aboutSections as readonly string[]).includes(value)
}

export const demoVariants: SampleVariant[] = ['heavy', 'light', 'no-copilot', 'boost']

function isVariant(value: string | null): value is SampleVariant {
  return value !== null && (demoVariants as string[]).includes(value)
}

function decode(segment: string | undefined): string | null {
  try {
    return decodeURIComponent(segment ?? '')
  } catch {
    return null
  }
}

export function parseHash(hash: string, now: Date = new Date()): Route {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  const [pathPart = '', queryPart = ''] = raw.split('?', 2)
  const segments = pathPart.split('/').filter(Boolean)
  const query = new URLSearchParams(queryPart)
  const year = normalizeYear(query.get('year'), now) ?? currentYear(now)
  const demo = query.get('demo') === '1'

  const head = segments[0]
  if (!head) {
    const kind = query.get('kind')
    const selectedKind = reportIds.find((id) => id === kind)
    const selectedYear = normalizeYear(query.get('year'), now)
    return { name: 'landing', ...(selectedKind ? { kind: selectedKind } : {}), ...(selectedYear !== null ? { year: selectedYear } : {}) }
  }
  if (head === 'u' && segments.length === 2) {
    const username = decode(segments[1])
    if (username === null || !isValidUsername(username)) return { name: 'landing' }
    return { name: 'results', username, year }
  }
  if (head === 'share' && segments.length === 2) {
    const username = decode(segments[1])
    if (username === null || !isValidUsername(username)) return { name: 'landing' }
    return { name: 'shared', username, year }
  }
  if (head === 'compare') {
    if (segments.length === 1) return { name: 'compare', year, ...(demo ? { demo } : {}) }
    if (segments.length === 3) {
      const a = decode(segments[1])
      const b = decode(segments[2])
      if (a === null || b === null || !isValidUsername(a) || !isValidUsername(b)) return { name: 'landing' }
      return { name: 'compare', a, b, year, ...(demo ? { demo } : {}) }
    }
    return { name: 'landing' }
  }
  if (head === 'repo') {
    const options = demo ? { demo } : {}
    if (segments.length === 1) return { name: 'repo', year, ...options }
    if (segments.length === 3) {
      const owner = decode(segments[1])
      const repo = decode(segments[2])
      if (owner === null || repo === null || !isValidUsername(owner) || !isValidRepoName(repo)) return { name: 'landing' }
      return { name: 'repo', owner, repo, year, ...options }
    }
    return { name: 'landing' }
  }
  if (head === 'copilot' && segments.length === 1) return { name: 'copilot', year }
  if (head === 'copilot' && segments.length === 2 && segments[1] === 'report') return { name: 'copilotReport', year, ...(demo ? { demo } : {}) }
  if (head === 'demo' && segments.length === 1) {
    const variant = query.get('variant')
    return { name: 'demo', variant: isVariant(variant) ? variant : 'heavy', ...(query.has('year') ? { year } : {}) }
  }
  if (head === 'about' && segments.length === 1) return { name: 'about' }
  if (head === 'about' && segments.length === 2) {
    const section = segments[1]
    return isAboutSection(section) ? { name: 'about', section } : { name: 'about' }
  }
  return { name: 'landing' }
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'landing':
      if (!route.kind && route.year === undefined) return '#/'
      {
        const params = new URLSearchParams()
        if (route.kind) params.set('kind', route.kind)
        if (route.year !== undefined) params.set('year', String(route.year))
        return `#/?${params}`
      }
    case 'results':
      return `#/u/${encodeURIComponent(route.username)}?year=${route.year}`
    case 'shared':
      return `#/share/${encodeURIComponent(route.username)}?year=${route.year}`
    case 'compare': {
      const path = route.a && route.b ? `#/compare/${encodeURIComponent(route.a)}/${encodeURIComponent(route.b)}` : '#/compare'
      return `${path}?year=${route.year}${route.demo ? '&demo=1' : ''}`
    }
    case 'repo': {
      const path = route.owner && route.repo ? `#/repo/${encodeURIComponent(route.owner)}/${encodeURIComponent(route.repo)}` : '#/repo'
      return `${path}?year=${route.year}${route.demo ? '&demo=1' : ''}`
    }
    case 'copilot':
      return `#/copilot?year=${route.year}`
    case 'copilotReport':
      return `#/copilot/report?year=${route.year}${route.demo ? '&demo=1' : ''}`
    case 'demo': {
      const params = new URLSearchParams()
      if (route.variant !== 'heavy') params.set('variant', route.variant)
      if (route.year !== undefined) params.set('year', String(route.year))
      return params.size ? `#/demo?${params}` : '#/demo'
    }
    case 'about':
      return route.section ? `#/about/${route.section}` : '#/about'
  }
}

/** Stable identity for a route, used to reset scroll/focus only when the page really changes. */
export function routeKey(route: Route): string {
  switch (route.name) {
    case 'landing':
      return route.kind || route.year !== undefined ? `landing:${route.kind ?? ''}:${route.year ?? ''}` : 'landing'
    case 'results':
      return `u:${route.username.toLowerCase()}:${route.year}`
    case 'shared':
      return `share:${route.username.toLowerCase()}:${route.year}`
    case 'compare':
      return `compare:${route.a?.toLowerCase() ?? ''}:${route.b?.toLowerCase() ?? ''}:${route.year}:${route.demo ? 'demo' : ''}`
    case 'repo':
      return `repo:${route.owner?.toLowerCase() ?? ''}/${route.repo?.toLowerCase() ?? ''}:${route.year}:${route.demo ? 'demo' : ''}`
    case 'copilot':
      return `copilot:${route.year}`
    case 'copilotReport':
      return `copilot-report:${route.year}:${route.demo ? 'demo' : ''}`
    case 'demo':
      return route.year === undefined ? 'demo' : `demo:${route.year}`
    default:
      return route.name
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const getSnapshot = () => window.location.hash
const getServerSnapshot = () => ''

export interface Navigate {
  (route: Route, options?: { replace?: boolean }): void
}

export function useHashRoute(): { route: Route; navigate: Navigate } {
  const hash = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const route = useMemo(() => parseHash(hash), [hash])
  const navigate = useCallback<Navigate>((next, options) => {
    const href = routeHref(next)
    if (options?.replace) window.location.replace(href)
    else window.location.hash = href
  }, [])
  return { route, navigate }
}
