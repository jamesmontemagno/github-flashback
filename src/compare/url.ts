/** Compare route + share-link builders. Pure, so the form, the share panel, and the tests agree on one format. */
import { routeHref, type Route } from '../app/router.ts'
import { brandConfig } from '../brand/brand.config.ts'

export const DEMO_LOGIN_A = 'octocat'
export const DEMO_LOGIN_B = 'hubot'

export type CompareRoute = Extract<Route, { name: 'compare' }>

export function compareRoute(a: string, b: string, year: number, demo = false): CompareRoute {
  return { name: 'compare', a, b, year, ...(demo ? { demo: true } : {}) }
}

export function emptyCompareRoute(year: number): CompareRoute {
  return { name: 'compare', year }
}

export function demoCompareRoute(year: number): CompareRoute {
  return compareRoute(DEMO_LOGIN_A, DEMO_LOGIN_B, year, true)
}

/** In-app link, e.g. `#/compare/mona/hubot?year=2025`. */
export function compareHref(a: string, b: string, year: number, demo = false): string {
  return routeHref(compareRoute(a, b, year, demo))
}

/** Absolute, shareable page URL. It carries only the two usernames and the year. */
export function compareDeepLink(a: string, b: string, year: number, demo = false): string {
  const base = brandConfig.siteUrl.endsWith('/') ? brandConfig.siteUrl : `${brandConfig.siteUrl}/`
  return `${base}${compareHref(a, b, year, demo)}`
}

export function sameUser(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
