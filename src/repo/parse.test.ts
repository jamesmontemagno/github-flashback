import { describe, expect, it } from 'vitest'
import { parseRepoInput } from './parse.ts'

describe('parseRepoInput', () => {
  it.each([
    ['octocat/Hello-World', 'octocat', 'Hello-World', false],
    ['  octocat/Hello-World  ', 'octocat', 'Hello-World', false],
    ['@octocat/Hello-World', 'octocat', 'Hello-World', false],
    ['github.com/octocat/Hello-World', 'octocat', 'Hello-World', true],
    ['https://github.com/octocat/Hello-World', 'octocat', 'Hello-World', true],
    ['https://www.github.com/octocat/Hello-World/', 'octocat', 'Hello-World', true],
    ['https://github.com/octocat/Hello-World/pull/42?diff=split#top', 'octocat', 'Hello-World', true],
    ['https://github.com/octocat/Hello-World.git', 'octocat', 'Hello-World', true],
    ['<https://github.com/octocat/.github>', 'octocat', '.github', true],
    ['microsoft/vscode_extension.v2', 'microsoft', 'vscode_extension.v2', false],
  ])('accepts %s', (input, owner, repo, fromUrl) => {
    expect(parseRepoInput(input)).toEqual({ ok: true, owner, repo, fromUrl })
  })

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['octocat', 'missing-name'],
    ['octocat/', 'missing-name'],
    ['https://github.com/octocat', 'missing-name'],
    ['-bad/repo', 'invalid-owner'],
    ['bad--owner/repo', 'invalid-owner'],
    ['octocat/has space', 'invalid-name'],
    ['octocat/..', 'invalid-name'],
    ['https://github.com/settings/profile', 'not-a-repo-url'],
    ['https://gitlab.com/octocat/Hello-World', 'not-a-repo-url'],
  ])('rejects %j as %s', (input, issue) => {
    const result = parseRepoInput(input)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issue).toBe(issue)
      expect(result.message.length).toBeGreaterThan(10)
    }
  })
})
