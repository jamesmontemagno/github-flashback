/** Parsing for the repository box: `owner/name`, `github.com/owner/name`, and pasted GitHub URLs. */
import { isValidRepoName, isValidUsername } from '../app/username.ts'

export type RepoInputIssue = 'empty' | 'missing-name' | 'invalid-owner' | 'invalid-name' | 'not-a-repo-url'

export type RepoParse =
  | { ok: true; owner: string; repo: string; fromUrl: boolean }
  | { ok: false; issue: RepoInputIssue; message: string }

const REPO_URL_RE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.*)$/i

/** First path segments on github.com that are pages, not owners. */
const RESERVED_OWNERS = new Set([
  'about',
  'collections',
  'contact',
  'enterprise',
  'events',
  'explore',
  'features',
  'issues',
  'login',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'organizations',
  'pricing',
  'pulls',
  'search',
  'settings',
  'signup',
  'sponsors',
  'topics',
  'trending',
])

function fail(issue: RepoInputIssue, message: string): RepoParse {
  return { ok: false, issue, message }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function parseRepoInput(input: string): RepoParse {
  let text = input.trim().replace(/^<|>$/g, '').trim()
  if (!text) return fail('empty', 'Enter a repository like octocat/Hello-World to get started.')

  let fromUrl = false
  const url = REPO_URL_RE.exec(text)
  if (url) {
    fromUrl = true
    text = url[1] ?? ''
  } else if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) {
    return fail('not-a-repo-url', 'Only github.com repositories are supported. Try owner/name.')
  }

  text = text.replace(/[?#].*$/, '').replace(/^\/+/, '').replace(/^@+/, '')
  const parts = text.split('/')
  const ownerRaw = safeDecode(parts[0] ?? '').trim()
  let name = safeDecode(parts[1] ?? '').trim()

  if (!ownerRaw) return fail('empty', 'Enter a repository like octocat/Hello-World to get started.')
  if (RESERVED_OWNERS.has(ownerRaw.toLowerCase())) {
    return fail('not-a-repo-url', 'That looks like a GitHub page rather than a repository. Try github.com/owner/name.')
  }
  if (!name) {
    return fail(
      'missing-name',
      fromUrl
        ? 'That link points to an owner, not a repository. Try github.com/owner/name.'
        : 'Add the repository name after a slash, like octocat/Hello-World.',
    )
  }
  if (!isValidUsername(ownerRaw)) {
    return fail('invalid-owner', 'Owners can only contain letters, numbers, and single hyphens.')
  }
  name = name.replace(/\.git$/i, '')
  if (!isValidRepoName(name)) {
    return fail('invalid-name', 'Repository names can only contain letters, numbers, dots, hyphens, and underscores.')
  }
  return { ok: true, owner: ownerRaw, repo: name, fromUrl }
}

export const repoSlug = (owner: string, repo: string): string => `${owner}/${repo}`
