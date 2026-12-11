/**
 * Pre-filled "create a token" links. Scope and permission names were checked against docs.github.com:
 * classic scopes `read:user` and `repo`; fine-grained account permission `plan` (read) and repository permissions
 * `pull_requests` / `discussions` (read). Metadata (read) is always granted to fine-grained tokens.
 */
import { brandConfig } from '../brand/brand.config.ts'

const NAME = `${brandConfig.productName} Boost`

/** Classic token form with scopes ticked. `repo` is GitHub's broad private-repo scope (it includes write access). */
export function classicTokenUrl(options: { repo?: boolean } = {}): string {
  const scopes = options.repo ? 'read:user,repo' : 'read:user'
  return `https://github.com/settings/tokens/new?scopes=${scopes}&description=${encodeURIComponent(NAME)}`
}

/** Fine-grained token form with a short expiry and read-only permissions ticked. */
export function fineGrainedTokenUrl(): string {
  const params = new URLSearchParams({
    name: NAME,
    description: `Read-only token for ${brandConfig.productName}`,
    expires_in: '30',
    plan: 'read',
    pull_requests: 'read',
    discussions: 'read',
  })
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`
}

export const TOKEN_SETTINGS_URL = 'https://github.com/settings/tokens'
