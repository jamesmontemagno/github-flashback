/** GitHub username parsing + validation. Accepts `octocat`, `@octocat`, and pasted profile URLs. */
import { sameLogin } from '../stats/compute/shared.ts'

export const USERNAME_MAX = 39

/** Compare a parsed profile name to the verified login, never an anonymous visitor. */
export function isOwnProfile(username: string, login: string | null): boolean {
  return !!login && sameLogin(username, login)
}

/** 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen. */
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

const PROFILE_URL_RE = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]*)/i

/** First path segments on github.com that are pages, not profiles. */
const RESERVED_PATHS = new Set([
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

export type UsernameIssue =
  | 'empty'
  | 'too-long'
  | 'invalid-chars'
  | 'edge-hyphen'
  | 'double-hyphen'
  | 'bot'
  | 'reserved-path'

export type UsernameParse =
  | { ok: true; username: string; fromUrl: boolean }
  | { ok: false; issue: UsernameIssue; message: string }

export function isValidUsername(value: string): boolean {
  return USERNAME_RE.test(value)
}

/** Repository names: letters, digits, `.`, `_`, and `-`, up to 100 chars, and not `.` or `..`. */
const REPO_NAME_RE = /^[\w.-]{1,100}$/

export function isValidRepoName(value: string): boolean {
  return REPO_NAME_RE.test(value) && value !== '.' && value !== '..'
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function fail(issue: UsernameIssue, message: string): UsernameParse {
  return { ok: false, issue, message }
}

export function parseUsernameInput(input: string): UsernameParse {
  let text = input.trim().replace(/^<|>$/g, '').trim()
  if (!text) return fail('empty', 'Enter a GitHub username to get started.')

  let fromUrl = false
  const url = PROFILE_URL_RE.exec(text)
  if (url) {
    fromUrl = true
    const segment = safeDecode(url[1] ?? '')
    if (!segment) return fail('empty', 'That link does not point to a profile. Try github.com/<username>.')
    if (RESERVED_PATHS.has(segment.toLowerCase())) {
      return fail('reserved-path', 'That looks like a GitHub page rather than a profile. Try github.com/<username>.')
    }
    text = segment
  }

  text = text.replace(/^@+/, '')
  if (!text) return fail('empty', 'Enter a GitHub username to get started.')

  if (/\[bot\]$/i.test(text)) {
    return fail('bot', 'Bot accounts are not supported. Try a person’s username instead.')
  }
  if (text.length > USERNAME_MAX) {
    return fail('too-long', `GitHub usernames are at most ${USERNAME_MAX} characters.`)
  }
  if (!/^[a-z\d-]+$/i.test(text)) {
    return fail('invalid-chars', 'Usernames can only contain letters, numbers, and single hyphens.')
  }
  if (text.startsWith('-') || text.endsWith('-')) {
    return fail('edge-hyphen', 'Usernames cannot start or end with a hyphen.')
  }
  if (text.includes('--')) {
    return fail('double-hyphen', 'Usernames cannot contain two hyphens in a row.')
  }
  if (!USERNAME_RE.test(text)) {
    return fail('invalid-chars', 'That does not look like a valid GitHub username.')
  }
  return { ok: true, username: text, fromUrl }
}
