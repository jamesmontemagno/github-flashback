import { describe, expect, it } from 'vitest'
import { makeCollectedData } from './fixtures.ts'
import { computeLanguages } from './languages.ts'
import type { RepoActivity } from '../../data/repoActivity.ts'

describe('computeLanguages', () => {
  it('uses byte proportions for active repos and primary language for repos without a breakdown', () => {
    const data = makeCollectedData({
      repoLanguages: {
        'octocat/hello-world': { TypeScript: 900, CSS: 100 },
      },
    })
    const activity = new Map<string, RepoActivity>([
      ['octocat/hello-world', { fullName: 'octocat/hello-world', activity: 2 }],
      ['octocat/game-engine', { fullName: 'octocat/game-engine', activity: 1 }],
    ])

    const languages = computeLanguages(data, activity)

    expect(languages.map(({ name, share }) => [name, share])).toEqual([
      ['TypeScript', 0.6],
      ['Rust', 1 / 3],
      ['CSS', 1 / 15],
    ])
    expect(languages.map(({ repoCount }) => repoCount)).toEqual([1, 1, 1])
  })
})
