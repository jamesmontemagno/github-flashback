import { describe, expect, it } from 'vitest'
import type { ErrorInfo } from '../app/wrappedState.ts'
import { compareAlt, compareShareText } from './copy.ts'
import { sideErrorCopy } from './errorCopy.ts'
import { buildRows } from './rows.ts'
import { person, stat } from './testing.ts'
import { compareVerdict } from './verdict.ts'

describe('sideErrorCopy', () => {
  it('sends missing and unsupported accounts to the edit path, not retry', () => {
    const missing = sideErrorCopy({ kind: 'not-found', message: 'x' }, 'ghost')
    expect(missing.title).toBe('We couldn’t find @ghost')
    expect(missing).toMatchObject({ canEdit: true, canRetry: false })

    const org = sideErrorCopy({ kind: 'unsupported', message: 'x', accountType: 'Organization' }, 'acme')
    expect(org.title).toBe('@acme is an organization')
    expect(org).toMatchObject({ canEdit: true, canRetry: false })
  })

  it('offers a retry for transient problems', () => {
    const kinds: ErrorInfo[] = [
      { kind: 'rate-limit', message: 'x', resetAt: 1_800_000_000, authenticated: false },
      { kind: 'network', message: 'x' },
      { kind: 'invalid-token', message: 'x' },
      { kind: 'unknown', message: 'It broke' },
    ]
    for (const error of kinds) expect(sideErrorCopy(error, 'mona').canRetry).toBe(true)
  })

  it('explains the rate limit in plain words', () => {
    const copy = sideErrorCopy({ kind: 'rate-limit', message: 'x', resetAt: 1_800_000_000, authenticated: false }, 'mona')
    expect(copy.title).toBe('GitHub asked us to pause')
    expect(copy.body).toContain('anonymous visitors')
    expect(copy.body).toContain('resets around')
  })

  it('never points at a token when sign-in is not configured', () => {
    expect(sideErrorCopy({ kind: 'rate-limit', message: 'x', authenticated: false }, 'mona').tokenAction).toBeNull()
    expect(sideErrorCopy({ kind: 'rate-limit', message: 'x', authenticated: true }, 'mona').tokenAction).toBeNull()
    expect(sideErrorCopy({ kind: 'invalid-token', message: 'x' }, 'mona').tokenAction).toBeNull()
    expect(sideErrorCopy({ kind: 'network', message: 'x' }, 'mona').tokenAction).toBeNull()
  })

  it('points at signing in, never a PAT, when sign-in is configured', () => {
    const limited = sideErrorCopy({ kind: 'rate-limit', message: 'x', authenticated: false }, 'mona', true)
    const expired = sideErrorCopy({ kind: 'invalid-token', message: 'x' }, 'mona', true)
    expect(limited.tokenAction).toBe('signin')
    expect(expired.tokenAction).toBe('signin')
    for (const copy of [limited, expired]) expect(`${copy.title} ${copy.body}`).not.toMatch(/\bPAT\b|token/)
  })

  it('surfaces an unknown error message', () => {
    expect(sideErrorCopy({ kind: 'unknown', message: 'It broke' }, 'mona').body).toBe('It broke')
  })
})

describe('share copy', () => {
  const verdict = compareVerdict(
    person({ login: 'mona', name: 'Mona', commits: stat(900), prsMerged: stat(90) }),
    person({ login: 'hubot', name: 'Hubot', reviews: stat(200) }),
  )

  it('ends the post with the link so shortening for X keeps it intact', () => {
    const text = compareShareText(verdict, 2025, 'https://example.test/#/compare/mona/hubot?year=2025')
    expect(text.startsWith('Head to head, #GitHubFlashback 2025: Mona pulls ahead of Hubot')).toBe(true)
    expect(text.endsWith('https://example.test/#/compare/mona/hubot?year=2025')).toBe(true)
  })

  it('writes alt text with both names, the headline, and every row', () => {
    const rows = buildRows(person({ name: 'Mona' }), person({ name: 'Hubot' }))
    const alt = compareAlt(verdict, 2025, rows)
    expect(alt).toContain('GitHub Flashback 2025 head to head: Mona versus Hubot.')
    expect(alt).toContain(verdict.headline)
    expect(alt).toContain('Commits: Mona 500, Hubot 500')
    expect(alt).not.toMatch(/comment/i)
  })
})
