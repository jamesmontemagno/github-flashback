import { describe, expect, it } from 'vitest'
import { classicTokenUrl, fineGrainedTokenUrl } from './links.ts'

describe('token links', () => {
  it('pre-fills the classic token form with read:user, and adds repo only on request', () => {
    const url = new URL(classicTokenUrl())
    expect(url.origin + url.pathname).toBe('https://github.com/settings/tokens/new')
    expect(url.searchParams.get('scopes')).toBe('read:user')
    expect(url.searchParams.get('description')).toBe('GitHub Flashback Boost')
    expect(new URL(classicTokenUrl({ repo: true })).searchParams.get('scopes')).toBe('read:user,repo')
  })

  it('pre-fills a short-lived, read-only fine-grained token', () => {
    const url = new URL(fineGrainedTokenUrl())
    expect(url.origin + url.pathname).toBe('https://github.com/settings/personal-access-tokens/new')
    expect(url.searchParams.get('plan')).toBe('read')
    expect(url.searchParams.get('pull_requests')).toBe('read')
    expect(url.searchParams.get('discussions')).toBe('read')
    expect(url.searchParams.get('expires_in')).toBe('30')
    expect([...url.searchParams.values()]).not.toContain('write')
    expect((url.searchParams.get('name') ?? '').length).toBeLessThanOrEqual(40)
  })
})
