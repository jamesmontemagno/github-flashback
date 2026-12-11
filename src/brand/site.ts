/** Shared by Vite's social metadata and the browser's share links and artwork. */
const domain = 'GitHubFlashback.com'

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
