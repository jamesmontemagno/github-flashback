import { brandConfig } from '../brand/brand.config.ts'
import { routeHref } from '../app/router.ts'
import type { WrappedStats } from '../stats/types.ts'

/** Canonical deep link to a result (site URL + the app's own route builder). */
export function deepLinkFor(stats: Pick<WrappedStats, 'username' | 'year'>): string {
  const base = brandConfig.siteUrl.endsWith('/') ? brandConfig.siteUrl : `${brandConfig.siteUrl}/`
  return `${base}${routeHref({ name: 'results', username: stats.username, year: stats.year })}`
}
