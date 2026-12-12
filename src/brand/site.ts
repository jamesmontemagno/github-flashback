/** Shared by Vite's metadata and the browser's titles, share links, and artwork. */
const domain = 'GitHubFlashback.com'

export const siteName = 'GitHub Flashback'
export const homeTitle = `${siteName} | Your GitHub Year in Review`
export const homeDescription =
  'Revisit your GitHub year in review. Explore developer, repository, comparison, and AI coding stats with shareable cards and highlight videos. An unofficial project.'

export function publicSite(override?: string) {
  const value = override?.trim() || `https://${domain}/`
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || /[?#]/.test(value)) {
    throw new Error('VITE_SITE_URL must be an HTTP(S) site URL without credentials, a query, or a fragment.')
  }
  const path = url.pathname.replace(/\/+$/, '')
  const host = url.host === domain.toLowerCase() ? domain : url.host
  return { siteUrl: `${url.origin}${path}/`, siteLabel: `${host}${path}` }
}
