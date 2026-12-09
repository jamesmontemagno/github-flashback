import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { sampleStatsWithLocalCopilot } from '../copilotCli/sample.ts'
import { withLocalCopilot, withoutLocalCopilot } from '../copilotCli/blend.ts'
import { buildUsage } from '../copilotCli/merge.ts'
import { cards, cardKinds, altFor, copilotKinds, resolveThemeId } from './registry.ts'
import { buildZip, fileNameFor, zipPlan } from './export.ts'
import { rarityFor, serialFor, statFill } from './draw/trading.ts'
import { unzipSync } from 'fflate'

const stats = sampleStats('heavy')

describe('registry', () => {
  it('has fifteen cards with alt text for every sample', () => {
    expect(cardKinds).toHaveLength(15)
    for (const s of [sampleStats('heavy'), sampleStats('light'), sampleStats('no-copilot'), sampleStats('boost'), sampleStatsWithLocalCopilot()]) {
      for (const c of cards) {
        expect(altFor(c.kind, s).length).toBeGreaterThan(10)
      }
    }
  })
  it('offers the Phase 1 cards everywhere, years with two years of history, and boost only in Boost mode', () => {
    const phase1 = cards.filter((c) => c.kind !== 'years' && c.kind !== 'boost' && c.kind !== 'copilot' && c.group !== 'copilot')
    for (const s of [sampleStats('heavy'), sampleStats('light'), sampleStats('no-copilot'), sampleStats('boost')]) {
      for (const c of phase1) expect(c.available(s)).toBe(true)
    }
    const years = cards.find((c) => c.kind === 'years')!
    const boost = cards.find((c) => c.kind === 'boost')!
    const copilot = cards.find((c) => c.kind === 'copilot')!
    const heavy = sampleStats('heavy')
    expect(copilot.available(heavy)).toBe(true)
    expect(copilot.available(sampleStats('no-copilot'))).toBe(false)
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
  it('offers the Copilot-export cards only when an export is blended in', () => {
    const local = sampleStatsWithLocalCopilot()
    const group = cards.filter((c) => c.group === 'copilot')
    expect(group.map((c) => c.kind)).toEqual(['copilot-models', 'copilot-app', 'copilot-cli', 'copilot-vscode'])
    for (const c of group) {
      expect(c.available(local)).toBe(true)
      expect(c.available(sampleStats('heavy'))).toBe(false)
      expect(c.available(withoutLocalCopilot(local))).toBe(false)
      expect(resolveThemeId(c, 'light')).toBe('pearl')
    }
    expect(copilotKinds).toEqual(['copilot', ...group.map((c) => c.kind)])
  })
  it('hides a surface card when that surface has no activity', () => {
    const local = sampleStatsWithLocalCopilot()
    const onlyCli = { ...local, localCopilot: { ...local.localCopilot!, surfaces: local.localCopilot!.surfaces.filter((s) => s.id === 'cli') } }
    const open = cards.filter((c) => c.group === 'copilot' && c.available(onlyCli)).map((c) => c.kind)
    expect(open).toEqual(['copilot-models', 'copilot-cli'])
  })
  it('keeps the generic AI models card but hides Copilot cards for non-Copilot local usage', () => {
    const local = sampleStatsWithLocalCopilot()
    const usage = local.localCopilot!
    const agentUsage = buildUsage({
      schema: usage.schema,
      year: usage.year,
      generatedAt: usage.generatedAt,
      surfaces: [{ ...usage.surfaces[0]!, id: 'claude-code' }],
      repos: null,
    })
    const aiOnly = withLocalCopilot(sampleStats('no-copilot', usage.year), agentUsage)
    expect(aiOnly.copilot.detected).toBe(false)
    const available = cards.filter((c) => (c.kind === 'copilot' || c.group === 'copilot') && c.available(aiOnly))
    expect(available.map((c) => c.kind)).toEqual(['copilot-models'])
    expect(altFor('copilot-models', aiOnly)).toContain('Your AI models')
  })
})

describe('export naming', () => {
  it('sanitises file names', () => {
    expect(fileNameFor({ year: 2025, username: 'Octo Cat/../x', kind: 'summary', size: 'story', theme: 'dark' })).toBe(
      'github-unwrapped-2025-octo-cat-x-summary-story-dark.png',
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
  it('zips the Copilot set at every size with one pearl file per card', () => {
    const local = sampleStatsWithLocalCopilot()
    const plan = zipPlan(local, { sizes: ['landscape', 'square', 'portrait'], themes: ['dark'], kinds: copilotKinds })
    expect(plan).toHaveLength(3 * 5)
    expect(new Set(plan.map((p) => p.theme))).toEqual(new Set(['pearl']))
    expect(zipPlan(stats, { sizes: ['landscape'], themes: ['dark'], kinds: copilotKinds }).map((p) => p.kind)).toEqual(['copilot'])
  })
})

describe('trading helpers', () => {
  it('are bounded and deterministic', () => {
    expect(statFill(0, 100)).toBe(0)
    expect(statFill(1e9, 100)).toBeLessThanOrEqual(1)
    expect(serialFor('octocat', 2025)).toBe(serialFor('octocat', 2025))
    expect(serialFor('octocat', 2026, 583231)).toBe('No. 583231-2026')
    expect(serialFor('octocat', 2025)).toMatch(/^No\. \d{4}-2025$/)
    expect(rarityFor(0)).toBe('Common')
    expect(rarityFor(5)).not.toBe(rarityFor(1e6))
  })
})
