import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { cards, cardKinds, altFor, resolveThemeId } from './registry.ts'
import { buildZip, fileNameFor, zipPlan } from './export.ts'
import { rarityFor, serialFor, statFill } from './draw/trading.ts'
import { unzipSync } from 'fflate'

const stats = sampleStats('heavy')

describe('registry', () => {
  it('has eleven cards with alt text for every sample', () => {
    expect(cardKinds).toHaveLength(11)
    for (const s of [sampleStats('heavy'), sampleStats('light'), sampleStats('no-copilot'), sampleStats('boost')]) {
      for (const c of cards) {
        expect(altFor(c.kind, s).length).toBeGreaterThan(10)
      }
    }
  })
  it('offers the Phase 1 cards everywhere, years with two years of history, and boost only in Boost mode', () => {
    const phase1 = cards.filter((c) => c.kind !== 'years' && c.kind !== 'boost')
    for (const s of [sampleStats('heavy'), sampleStats('light'), sampleStats('no-copilot'), sampleStats('boost')]) {
      for (const c of phase1) expect(c.available(s)).toBe(true)
    }
    const years = cards.find((c) => c.kind === 'years')!
    const boost = cards.find((c) => c.kind === 'boost')!
    const heavy = sampleStats('heavy')
    expect(years.available(heavy)).toBe(true)
    expect(years.available({ ...heavy, yearHistory: null })).toBe(false)
    expect(years.available({ ...heavy, yearHistory: undefined })).toBe(false)
    expect(years.available({ ...heavy, yearHistory: [{ year: heavy.year, total: 5 }] })).toBe(false)
    expect(boost.available(heavy)).toBe(false)
    expect(boost.available(sampleStats('boost'))).toBe(true)
    expect(boost.available({ ...sampleStats('boost'), boost: null })).toBe(false)
    expect(boost.available({ ...sampleStats('boost'), boost: {} })).toBe(false)
    expect(boost.available({ ...heavy, boost: sampleStats('boost').boost })).toBe(false)
  })
  it('pins copilot to pearl', () => {
    const c = cards.find((x) => x.kind === 'copilot')!
    expect(resolveThemeId(c, 'light')).toBe('pearl')
  })
})

describe('export naming', () => {
  it('sanitises file names', () => {
    expect(fileNameFor({ year: 2025, username: 'Octo Cat/../x', kind: 'summary', size: 'story', theme: 'dark' })).toBe(
      'github-wrapped-2025-octo-cat-x-summary-story-dark.png',
    )
  })
  it('plans and zips with an injected renderer, deduping the copilot card', async () => {
    const sel = { sizes: ['landscape', 'square'] as const, themes: ['dark', 'light'] as const, kinds: ['summary', 'copilot'] as const }
    const plan = zipPlan(stats, { sizes: [...sel.sizes], themes: [...sel.themes], kinds: [...sel.kinds] })
    expect(plan).toHaveLength(2 * 2 + 2)
    const progress: number[] = []
    const blob = await buildZip(stats, { sizes: [...sel.sizes], themes: [...sel.themes], kinds: [...sel.kinds] }, {
      onProgress: (d) => progress.push(d),
      deps: { render: async () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) as unknown as Blob, yieldToUi: async () => undefined },
    })
    const bytes = await new Promise<Uint8Array>((resolve) => {
      const fr = new FileReader()
      fr.onload = () => resolve(new Uint8Array(fr.result as ArrayBuffer))
      fr.readAsArrayBuffer(blob)
    })
    const files = unzipSync(bytes)
    expect(Object.keys(files)).toHaveLength(plan.length)
    expect(progress.at(-1)).toBe(plan.length)
  })
})

describe('trading helpers', () => {
  it('are bounded and deterministic', () => {
    expect(statFill(0, 100)).toBe(0)
    expect(statFill(1e9, 100)).toBeLessThanOrEqual(1)
    expect(serialFor('octocat', 2025)).toBe(serialFor('octocat', 2025))
    expect(serialFor('octocat', 2025)).toMatch(/^No\. \d{4}-2025$/)
    expect(rarityFor(0)).toBe('Common')
    expect(rarityFor(5)).not.toBe(rarityFor(1e6))
  })
})
