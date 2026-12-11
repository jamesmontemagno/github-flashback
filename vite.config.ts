import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'
import { homeDescription, homeTitle, publicSite, siteName } from './src/brand/site.ts'

const cspFor = (connectExtra: string[]) =>
  [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://avatars.githubusercontent.com https://github.com",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    // github.com serves only the public profile contribution graph (`<login>.contribs`).
    ["connect-src 'self' https://api.github.com https://github.com", ...connectExtra].join(' '),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

/** The sign-in token broker is the only non-GitHub origin the page may call, and only when this build is configured for it. */
function brokerOrigin(url: string | undefined): string[] {
  if (!url?.trim()) return []
  const parsed = new URL(url.trim())
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') throw new Error('VITE_AUTH_BROKER_URL must use https')
  return [parsed.origin]
}

const escapeMarkup = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * HTML hardening and metadata. The CSP and referrer metas go right after `<meta charset>` (which must stay within
 * the first 1024 bytes) in production builds only: Vite dev needs inline scripts for HMR.
 */
const htmlPlugin = (): Plugin => {
  let csp = cspFor([])
  let siteUrl: string
  return {
    name: 'wrapped-html',
    configResolved(config) {
      siteUrl = publicSite(config.env.VITE_SITE_URL).siteUrl
      csp = cspFor(brokerOrigin(config.env.VITE_AUTH_BROKER_URL as string | undefined))
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const image = `${siteUrl}og-image.png`
        const title = escapeMarkup(homeTitle)
        const description = escapeMarkup(homeDescription)
        const imageAlt = `${siteName}, an unofficial year in review, illustrated by a striped cassette tape.`
        const website = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: siteUrl })
          .replace(/</g, '\\u003c')
        const metadata = [
          `<title>${title}</title>`,
          `<meta name="description" content="${description}" />`,
          `<link rel="canonical" href="${escapeMarkup(siteUrl)}" />`,
          '<meta property="og:type" content="website" />',
          `<meta property="og:title" content="${title}" />`,
          `<meta property="og:description" content="${description}" />`,
          `<meta property="og:url" content="${escapeMarkup(siteUrl)}" />`,
          `<meta property="og:site_name" content="${escapeMarkup(siteName)}" />`,
          `<meta property="og:image" content="${escapeMarkup(image)}" />`,
          '<meta property="og:image:width" content="1200" />',
          '<meta property="og:image:height" content="630" />',
          `<meta property="og:image:alt" content="${escapeMarkup(imageAlt)}" />`,
          '<meta name="twitter:card" content="summary_large_image" />',
          `<meta name="twitter:title" content="${title}" />`,
          `<meta name="twitter:description" content="${description}" />`,
          `<meta name="twitter:image" content="${escapeMarkup(image)}" />`,
          `<meta name="twitter:image:alt" content="${escapeMarkup(imageAlt)}" />`,
          `<script type="application/ld+json">${website}</script>`,
        ].join('\n    ')
        const hardening = ctx.server
          ? ''
          : `\n    <meta http-equiv="Content-Security-Policy" content="${escapeMarkup(csp)}" />\n    <meta name="referrer" content="no-referrer" />`
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />${hardening}`)
          .replace('<!--SITE_META-->', () => metadata)
      },
    },
    generateBundle() {
      // Hash routes are client views, not separate crawlable pages.
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeMarkup(siteUrl)}</loc></url>\n</urlset>\n`,
      })
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`,
      })
    },
  }
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), htmlPlugin()],
  server: {
    allowedHosts: ['.adcproxy.io'],
  },
  preview: {
    allowedHosts: [],
  },
  build: {
    target: 'es2023',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'mediabunny', test: /node_modules[\\/]mediabunny/, priority: 20 },
            { name: 'fflate', test: /node_modules[\\/]fflate/, priority: 20 },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
    globals: false,
    // Keep local deployment settings out of the suite; auth tests opt in with setAuthConfigForTests.
    env: { VITE_SITE_URL: '', VITE_GITHUB_APP_CLIENT_ID: '', VITE_AUTH_BROKER_URL: '', VITE_PUBLIC_SHARE_LINKS_ENABLED: '' },
  },
})
