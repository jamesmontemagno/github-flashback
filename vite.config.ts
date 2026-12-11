import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'

const cspFor = (connectExtra: string[]) =>
  [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://avatars.githubusercontent.com https://github.com",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    ["connect-src 'self' https://api.github.com", ...connectExtra].join(' '),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')

/** The sign-in token broker is the only other origin the page may call, and only when this build is configured for it. */
function brokerOrigin(url: string | undefined): string[] {
  if (!url?.trim()) return []
  const parsed = new URL(url.trim())
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') throw new Error('VITE_AUTH_BROKER_URL must use https')
  return [parsed.origin]
}

const SITE_DESCRIPTION =
  'Rewind your year on GitHub. Stats, a video, and shareable cards generated entirely in your browser. An independent, unofficial project.'

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** `VITE_BASE` (path) and `VITE_SITE_URL` (absolute URL) are the only deployment knobs. */
function resolveSiteUrl(base: string): string {
  const url = process.env.VITE_SITE_URL ?? `https://jamesmontemagno.github.io${base}`
  return url.endsWith('/') ? url : `${url}/`
}

/**
 * HTML hardening and metadata. The CSP and referrer metas go right after `<meta charset>` (which must stay within
 * the first 1024 bytes) in production builds only: Vite dev needs inline scripts for HMR.
 */
const htmlPlugin = (base: string): Plugin => {
  let csp = cspFor([])
  return {
    name: 'wrapped-html',
    configResolved(config) {
      csp = cspFor(brokerOrigin(config.env.VITE_AUTH_BROKER_URL as string | undefined))
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const siteUrl = resolveSiteUrl(base)
        const image = `${siteUrl}og-image.png`
        const social = [
          `<link rel="canonical" href="${escapeAttr(siteUrl)}" />`,
          `<meta property="og:url" content="${escapeAttr(siteUrl)}" />`,
          '<meta property="og:site_name" content="GitHub Flashback" />',
          `<meta property="og:image" content="${escapeAttr(image)}" />`,
          '<meta property="og:image:width" content="1200" />',
          '<meta property="og:image:height" content="630" />',
          '<meta property="og:image:alt" content="GitHub Flashback, an unofficial year in review, illustrated by a striped cassette tape." />',
          '<meta name="twitter:card" content="summary_large_image" />',
          '<meta name="twitter:title" content="GitHub Flashback" />',
          `<meta name="twitter:description" content="${escapeAttr(SITE_DESCRIPTION)}" />`,
          `<meta name="twitter:image" content="${escapeAttr(image)}" />`,
        ].join('\n    ')
        const hardening = ctx.server
          ? ''
          : `\n    <meta http-equiv="Content-Security-Policy" content="${escapeAttr(csp)}" />\n    <meta name="referrer" content="no-referrer" />`
        return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />${hardening}`).replace('<!--SOCIAL_META-->', social)
      },
    },
  }
}

// https://vite.dev/config/
const base = process.env.VITE_BASE ?? '/wrapped/'

export default defineConfig({
  base,
  plugins: [react(), htmlPlugin(base)],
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
    // A local .env with the sign-in settings must not change what the suite sees; auth tests opt in with setAuthConfigForTests.
    env: { VITE_GITHUB_APP_CLIENT_ID: '', VITE_AUTH_BROKER_URL: '', VITE_PUBLIC_SHARE_LINKS_ENABLED: '' },
  },
})
