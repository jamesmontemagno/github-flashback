import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { readSavedBytes } from './unpack.ts'
import {
  MAX_JSON_BYTES,
  SavedFileError,
  makeEnvelope,
  parseSavedEnvelope,
  parseSavedJson,
  safeAvatarUrl,
  safeGithubUrl,
  type SavedFileErrorCode,
} from './validate.ts'

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const envelope = () => clone(makeEnvelope(sampleStats('heavy', 2025), new Date('2026-03-14T12:00:00Z'), 'https://example.test/wrapped/'))
const codeOf = (fn: () => unknown): SavedFileErrorCode | 'no error' => {
  try {
    fn()
    return 'no error'
  } catch (error) {
    if (error instanceof SavedFileError) return error.code
    throw error
  }
}

describe('parseSavedJson', () => {
  it('accepts every demo variant and keeps the stats intact', () => {
    for (const variant of ['heavy', 'light', 'no-copilot', 'boost'] as const) {
      const stats = sampleStats(variant, 2025)
      const parsed = parseSavedJson(JSON.stringify(makeEnvelope(stats, new Date('2026-03-14T12:00:00Z'), 'https://example.test/')))
      expect(parsed.stats).toEqual(clone(stats))
      expect(parsed.savedAt).toBe('2026-03-14T12:00:00.000Z')
    }
  })

  it('tolerates a byte order mark and unknown extra fields', () => {
    const value = envelope() as unknown as Record<string, unknown>
    value.extra = { anything: true }
    ;(value.stats as Record<string, unknown>).futureField = [1, 2, 3]
    const parsed = parseSavedJson(`\ufeff${JSON.stringify(value)}`)
    expect((parsed.stats as unknown as Record<string, unknown>).futureField).toEqual([1, 2, 3])
  })

  it.each<[string, (e: Record<string, unknown>) => void, SavedFileErrorCode]>([
    ['wrong app', (e) => (e.app = 'something-else'), 'not-wrapped'],
    ['missing app', (e) => delete e.app, 'not-wrapped'],
    ['format 0', (e) => (e.format = 0), 'not-wrapped'],
    ['format as text', (e) => (e.format = '1'), 'not-wrapped'],
    ['a newer format', (e) => (e.format = 2), 'newer-format'],
    ['no savedAt', (e) => delete e.savedAt, 'not-wrapped'],
    ['bad savedAt', (e) => (e.savedAt = 'yesterday-ish'), 'not-wrapped'],
    ['no stats', (e) => delete e.stats, 'not-wrapped'],
    ['stats is an array', (e) => (e.stats = []), 'not-wrapped'],
  ])('rejects %s', (_name, mutate, code) => {
    const value = envelope() as unknown as Record<string, unknown>
    mutate(value)
    expect(codeOf(() => parseSavedEnvelope(value))).toBe(code)
  })

  it.each<[string, (s: Record<string, any>) => void]>([
    ['username', (s) => (s.username = 'not a user!')],
    ['year', (s) => (s.year = 1850)],
    ['totals', (s) => delete s.totals],
    ['a stat value', (s) => (s.totals.commits.value = 'lots')],
    ['calendar days', (s) => (s.calendar.days = 'none')],
    ['a day level', (s) => (s.calendar.days[0].level = 9)],
    ['hourly length', (s) => (s.timing.hourly = [1, 2, 3])],
    ['languages', (s) => (s.languages = {})],
    ['archetype accent', (s) => (s.archetype.accent = 'chartreuse')],
    ['copilot', (s) => (s.copilot = null)],
    ['profile', (s) => (s.profile = 'me')],
    ['negative count', (s) => (s.calendar.total = -4)],
    ['too many days', (s) => (s.calendar.days = Array.from({ length: 5000 }, () => s.calendar.days[0]))],
  ])('rejects stats with a bad %s', (_name, mutate) => {
    const value = envelope() as unknown as { stats: Record<string, any> }
    mutate(value.stats)
    expect(codeOf(() => parseSavedEnvelope(value))).toBe('not-wrapped')
  })

  it('rejects malformed JSON, scalars and oversized text', () => {
    expect(codeOf(() => parseSavedJson('{ nope'))).toBe('unreadable')
    expect(codeOf(() => parseSavedJson(''))).toBe('unreadable')
    expect(codeOf(() => parseSavedJson('42'))).toBe('not-wrapped')
    expect(codeOf(() => parseSavedJson('null'))).toBe('not-wrapped')
    expect(codeOf(() => parseSavedJson(' '.repeat(MAX_JSON_BYTES + 1)))).toBe('too-big')
  })

  it('gives a friendly message and never leaks the failing path into it', () => {
    const value = envelope() as unknown as { stats: { totals: unknown } }
    delete (value.stats as Partial<typeof value.stats>).totals
    try {
      parseSavedEnvelope(value)
    } catch (error) {
      expect((error as Error).message).toBe('This file does not look like a GitHub Unwrapped. Pick the ZIP you saved from GitHub Unwrapped, or its unwrapped.json.')
      expect((error as SavedFileError).detail).toContain('totals')
    }
  })

  it('rewrites every link to github.com and drops foreign avatars', () => {
    const value = envelope() as unknown as { stats: Record<string, any> }
    const s = value.stats
    s.profile.htmlUrl = 'javascript:alert(1)'
    s.profile.avatarUrl = 'https://evil.example/a.png'
    s.profile.orgs = [{ login: 'o', avatarUrl: 'data:image/svg+xml,<svg onload=alert(1)>' }]
    s.collaborators = [{ login: 'c', avatarUrl: 'http://avatars.githubusercontent.com/u/1', interactions: 1 }]
    s.topRepos = [
      { fullName: 'octo/cat', url: 'https://evil.example/octo/cat', activity: 1, isOwn: true, language: null, stars: 0 },
      { fullName: '"><x', url: 'vbscript:1', activity: 1, isOwn: false, language: null, stars: 0 },
    ]
    s.prs.fastestMerge = { title: 't', repo: 'octo/cat', number: 1, url: 'https://user:pw@github.com/octo/cat/pull/1', hours: 1 }
    const parsed = parseSavedEnvelope(value).stats
    expect(parsed.profile.htmlUrl).toBe(`https://github.com/${s.username}`)
    expect(parsed.profile.avatarUrl).toBe('')
    expect(parsed.profile.orgs[0]?.avatarUrl).toBe('')
    expect(parsed.collaborators[0]?.avatarUrl).toBe('')
    expect(parsed.topRepos[0]?.url).toBe('https://github.com/octo/cat')
    expect(parsed.topRepos[1]?.url).toBe('https://github.com/')
    expect(parsed.prs.fastestMerge?.url).toBe('https://github.com/octo/cat')
  })

  it('drops a Copilot export a hand-edited file tries to carry', () => {
    const value = envelope() as unknown as { stats: Record<string, unknown> }
    value.stats.localCopilot = { schema: 2, year: 2025 }
    expect(parseSavedEnvelope(value).stats.localCopilot).toBeUndefined()
  })

  it('does not let __proto__ keys pollute anything', () => {
    const text = JSON.stringify(envelope()).replace('"notes":', '"__proto__":{"polluted":true},"notes":')
    parseSavedJson(text)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('url helpers', () => {
  it('only allows plain https links on the expected hosts', () => {
    expect(safeGithubUrl('https://github.com/a/b')).toBe('https://github.com/a/b')
    expect(safeGithubUrl('http://github.com/a/b')).toBe('https://github.com/')
    expect(safeGithubUrl('https://github.com.evil.test/a')).toBe('https://github.com/')
    expect(safeGithubUrl(42, 'https://github.com/x')).toBe('https://github.com/x')
    expect(safeAvatarUrl('https://avatars.githubusercontent.com/u/1?v=4')).toBe('https://avatars.githubusercontent.com/u/1?v=4')
    expect(safeAvatarUrl('https://avatars.githubusercontent.com.evil.test/u/1')).toBe('')
  })
})

describe('readSavedBytes', () => {
  const json = () => JSON.stringify(envelope())

  it('reads a bare unwrapped.json', () => {
    expect(readSavedBytes(strToU8(json())).stats.username).toBe(sampleStats('heavy', 2025).username)
  })

  it.each(['unwrapped.json', 'wrapped.json'])('reads %s out of a zip, also when it sits in a folder', (filename) => {
    const flat = zipSync({ [filename]: strToU8(json()), 'index.html': strToU8('<p>hi</p>') })
    const nested = zipSync({ [`my-report/${filename}`]: strToU8(json()) })
    expect(readSavedBytes(flat).stats.year).toBe(2025)
    expect(readSavedBytes(nested).stats.year).toBe(2025)
  })

  it('prefers the current filename when a bundle also contains a legacy copy', () => {
    const zip = zipSync({ 'wrapped.json': strToU8('old data'), 'unwrapped.json': strToU8(json()) })
    expect(readSavedBytes(zip).stats.year).toBe(2025)
  })

  it('reports a zip without unwrapped.json and a zip that is not a zip', () => {
    expect(codeOf(() => readSavedBytes(zipSync({ 'index.html': strToU8('x') })))).toBe('missing-file')
    expect(codeOf(() => readSavedBytes(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6])))).toBe('unreadable')
  })

  it.each(['unwrapped.json', 'wrapped.json'])('rejects oversized %s by its declared size without inflating it', (filename) => {
    const zip = zipSync({ [filename]: strToU8(' '.repeat(MAX_JSON_BYTES + 10)) })
    expect(zip.length).toBeLessThan(100_000)
    expect(codeOf(() => readSavedBytes(zip))).toBe('too-big')
  })

  it('never inflates other entries, even a huge or corrupt one', () => {
    const good = strToU8(json())
    const big = new Uint8Array(40 * 1024 * 1024)
    const zip = zipSync({ 'unwrapped.json': good, 'images/huge.bin': [big, { level: 9 }], 'video.mp4': [strToU8('x'.repeat(2000)), { level: 0 }] })
    expect(readSavedBytes(zip).stats.username).toBe(sampleStats('heavy', 2025).username)

    // Corrupt the compressed body of the huge entry: if it were inflated, fflate would throw.
    const name = strToU8('images/huge.bin')
    const at = (() => {
      for (let i = 0; i < zip.length - name.length; i++) if (name.every((b, k) => zip[i + k] === b)) return i
      return -1
    })()
    expect(at).toBeGreaterThan(0)
    const broken = zip.slice()
    for (let i = at + name.length; i < at + name.length + 12; i++) broken[i] = 0xff
    expect(() => unzipSync(broken)).toThrow()
    expect(readSavedBytes(broken).stats.username).toBe(sampleStats('heavy', 2025).username)
  })

  it('rejects files over the size cap before reading them', () => {
    expect(codeOf(() => readSavedBytes(new Uint8Array(100 * 1024 * 1024 + 1)))).toBe('too-big')
    expect(codeOf(() => readSavedBytes(new Uint8Array(MAX_JSON_BYTES + 1).fill(32)))).toBe('too-big')
  })
})
