/**
 * "Sign in with GitHub" settings, baked in at build time. Sign-in is only offered (and required) when both the
 * GitHub App client ID and the token broker URL are set; without them the site keeps its token-free behavior.
 */
export interface AuthConfig {
  clientId: string
  brokerUrl: string
}

const fromEnv = (): AuthConfig | null => {
  const env = import.meta.env as Record<string, string | undefined>
  const clientId = env.VITE_GITHUB_APP_CLIENT_ID?.trim() ?? ''
  const brokerUrl = env.VITE_AUTH_BROKER_URL?.trim().replace(/\/+$/, '') ?? ''
  return clientId && brokerUrl ? { clientId, brokerUrl } : null
}

let config: AuthConfig | null = fromEnv()

export function getAuthConfig(): AuthConfig | null {
  return config
}

/** True when this build has "Sign in with GitHub" configured. */
export function isSignInEnabled(): boolean {
  return config !== null
}

/** Flip to true to offer the personal-access-token fallback again next to "Sign in with GitHub". */
const PAT_FALLBACK_ENABLED = false

/** Whether to show any personal-access-token entry. Always shown when sign-in is not configured, since it is then the only way. */
export function isPatEntryVisible(): boolean {
  return !isSignInEnabled() || PAT_FALLBACK_ENABLED
}

/** Test hook. */
export function setAuthConfigForTests(next: AuthConfig | null): void {
  config = next
}

/** Where GitHub sends the visitor back: the site root (GitHub drops the hash, so the route is restored separately). */
export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).toString()
}
