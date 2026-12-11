import { describe, expect, it } from 'vitest'
import { computeCommitText, extractWords, isMergeCommit } from './commitText.ts'
import { makeCommit } from './fixtures.ts'

const commits = (...messages: string[]) => messages.map((message, i) => makeCommit({ sha: String(i).padStart(40, '0'), message }))

describe('computeCommitText', () => {
  it('keeps conventional-commit types, skips merge commits, and counts each word once per commit', () => {
    const result = computeCommitText(
      commits(
        'fix: login bug',
        'fix(auth): token refresh',
        'feat: add search',
        'Merge pull request #12 from octocat/feature',
        'fix fix fix the typo',
      ),
    )
    expect(result.sampleSize).toBe(4)
    expect(result.topWord).toBe('fix')
    expect(result.topWords[0]).toEqual({ word: 'fix', count: 3 })
    expect(result.topWords.map((w) => w.word)).not.toContain('merge')
    expect(result.topWords.map((w) => w.word)).not.toContain('the')
  })

  it('only reads the subject line', () => {
    const result = computeCommitText(commits('tidy things\n\nlong body mentioning bananas and bananas'))
    expect(result.topWords.map((w) => w.word)).toEqual(['things', 'tidy'])
  })

  it('requires a word to repeat once the sample is large enough', () => {
    const many = commits(...Array.from({ length: 20 }, (_, i) => (i < 5 ? 'refactor parser' : `unique${'x'.repeat(i)} thing`)))
    const result = computeCommitText(many)
    expect(result.topWords.map((w) => w.word)).toEqual(['thing', 'parser', 'refactor'])
  })

  it('drops urls, hashes, versions, and single letters', () => {
    expect(extractWords('bump to v2 for a1b2c3d4 see https://example.com/x now')).toEqual(['bump', 'see', 'now'])
  })

  it('detects merge subjects', () => {
    expect(isMergeCommit("Merge branch 'main' into feature")).toBe(true)
    expect(isMergeCommit('Merge pull request #3 from a/b')).toBe(true)
    expect(isMergeCommit('Merging strategies explained')).toBe(false)
  })

  it('counts unicode emoji and gitmoji shortcodes together', () => {
    const result = computeCommitText(commits('🎉 first release', ':sparkles: polish', ':sparkles: more polish', '© 2025 update'))
    expect(result.emoji).toEqual([
      { emoji: '✨', count: 2 },
      { emoji: '🎉', count: 1 },
    ])
    expect(result.topWords.map((w) => w.word)).not.toContain('sparkles')
  })

  it('returns an empty result for no commits', () => {
    expect(computeCommitText([])).toEqual({ sampleSize: 0, topWords: [], topWord: null, emoji: [] })
  })
})
