import { describe, expect, it } from 'vitest'
import { isValidUsername, parseUsernameInput } from './username.ts'

function ok(input: string) {
  const result = parseUsernameInput(input)
  if (!result.ok) throw new Error(`expected ok for "${input}", got ${result.issue}`)
  return result
}

describe('parseUsernameInput', () => {
  it('accepts plain usernames, @handles, and padded input', () => {
    expect(ok('octocat').username).toBe('octocat')
    expect(ok('  @octocat ').username).toBe('octocat')
    expect(ok('a').username).toBe('a')
    expect(ok('monalisa-the-great').username).toBe('monalisa-the-great')
  })

  it('extracts the login from pasted profile URLs', () => {
    expect(ok('https://github.com/octocat')).toMatchObject({ username: 'octocat', fromUrl: true })
    expect(ok('github.com/octocat/')).toMatchObject({ username: 'octocat', fromUrl: true })
    expect(ok('http://www.github.com/octocat/Hello-World?tab=repositories').username).toBe('octocat')
    expect(ok('<https://github.com/octocat#readme>').username).toBe('octocat')
  })

  it('rejects empty input and non-profile github pages', () => {
    expect(parseUsernameInput('   ')).toMatchObject({ ok: false, issue: 'empty' })
    expect(parseUsernameInput('@')).toMatchObject({ ok: false, issue: 'empty' })
    expect(parseUsernameInput('https://github.com/')).toMatchObject({ ok: false, issue: 'empty' })
    expect(parseUsernameInput('github.com/settings')).toMatchObject({ ok: false, issue: 'reserved-path' })
    expect(parseUsernameInput('https://github.com/sponsors/octocat')).toMatchObject({ ok: false, issue: 'reserved-path' })
  })

  it('enforces GitHub username rules', () => {
    expect(parseUsernameInput('-octo')).toMatchObject({ ok: false, issue: 'edge-hyphen' })
    expect(parseUsernameInput('octo-')).toMatchObject({ ok: false, issue: 'edge-hyphen' })
    expect(parseUsernameInput('oc--to')).toMatchObject({ ok: false, issue: 'double-hyphen' })
    expect(parseUsernameInput('octo_cat')).toMatchObject({ ok: false, issue: 'invalid-chars' })
    expect(parseUsernameInput('octo cat')).toMatchObject({ ok: false, issue: 'invalid-chars' })
    expect(parseUsernameInput('a'.repeat(40))).toMatchObject({ ok: false, issue: 'too-long' })
    expect(ok('a'.repeat(39)).username).toHaveLength(39)
    expect(parseUsernameInput('dependabot[bot]')).toMatchObject({ ok: false, issue: 'bot' })
  })
})

describe('isValidUsername', () => {
  it('matches the GitHub pattern', () => {
    expect(isValidUsername('octocat')).toBe(true)
    expect(isValidUsername('Octo-Cat-1')).toBe(true)
    expect(isValidUsername('-x')).toBe(false)
    expect(isValidUsername('')).toBe(false)
  })
})
