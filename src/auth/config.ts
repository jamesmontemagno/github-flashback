/**
 * "Sign in with GitHub" settings, baked in at build time. Sign-in is only offered (and required) when both the
 * GitHub App client ID and the token broker URL are set; without them the site works with public data only.
 */
export interface AuthConfig {
  clientId: string
  brokerUrl: string
}

const env = import.meta.env as Record<string, string | undefined>
const clientId = env.VITE_GITHUB_APP_CLIENT_ID?.trim()
const brokerUrl = env.VITE_AUTH_BROKER_URL?.trim().replace(/\/+$/, '')
let config: AuthConfig | null = clientId && brokerUrl ? { clientId, brokerUrl } : null

/** Public totals can be read even on a build without GitHub App sign-in. */
export function getPublicBrokerUrl(): string | undefined {
  return config?.brokerUrl ?? brokerUrl
}

export function getAuthConfig(): AuthConfig | null {
  return config
}

/** True when this build has "Sign in with GitHub" configured. */
export function isSignInEnabled(): boolean {
  return config !== null
}

/** Test hook. */
export function setAuthConfigForTests(next: AuthConfig | null): void {
  config = next
}

/** Where GitHub sends the visitor back: the site root (GitHub drops the hash, so the route is restored separately). */
export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString()
}
