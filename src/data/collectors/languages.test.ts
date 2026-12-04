import { describe, expect, it } from 'vitest'
import { GitHubClient } from '../client.ts'
import { makeContext } from './context.ts'
import { collectRepoLanguages } from './languages.ts'
import { makeCommit } from '../../stats/compute/fixtures.ts'
import { createMockGitHub } from '../__fixtures__/mockGitHub.ts'

describe('collectRepoLanguages', () => {
  it('limits byte-breakdown requests to the 8 most active repositories', async () => {
    const github = createMockGitHub()
    const ctx = makeContext(
      new GitHubClient({ fetch: github.fetch, cache: null }),
      'octocat',
      2025,
      { from: '2025-01-01', to: '2025-12-31' },
      { warn: () => undefined, noteRateLimited: () => undefined },
    )
    const commits = Array.from({ length: 10 }, (_, index) =>
      makeCommit({ repo: `octocat/repo-${String(index).padStart(2, '0')}` }),
    )
    commits.push(makeCommit({ repo: 'octocat/repo-09' }))

    const languages = await collectRepoLanguages(ctx, {
      commits,
      pullRequests: [],
      issues: [],
      reviewedThreads: [],
      commentedThreads: [],
    })

    expect(github.calls).toHaveLength(8)
    expect(Object.keys(languages)).toHaveLength(8)
    expect(languages).toHaveProperty('octocat/repo-09')
    expect(languages).not.toHaveProperty('octocat/repo-08')
  })
})
