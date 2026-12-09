import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { CopilotArchetypeId } from '../stats/types.ts'
import { LOCAL_ARCHETYPE_THRESHOLDS, classifyLocalCopilot, hasLocalCopilot, localHighlights, shouldBlend, surfaceShares, usageBrand, withLocalCopilot, withoutLocalCopilot } from './blend.ts'
import { modelLabel } from './derive.ts'
import { exampleUsage } from './fixture.ts'
import { buildUsage } from './merge.ts'
import type { CopilotCliUsage, CopilotSurfaceId } from './types.ts'

const YEAR = 2025
const full = new Date(YEAR + 1, 0, 1)
const example = () => exampleUsage(YEAR, full)

/** The example with each surface's prompt count (and model calls per prompt) replaced, so the split is exact. */
function withSplit(split: Partial<Record<CopilotSurfaceId, number>>, callsPerPrompt = 10): CopilotCliUsage {
  const base = example()
  const template = base.surfaces[0]!
  const surfaces = (Object.entries(split) as [CopilotSurfaceId, number][]).map(([id, turns]) => {
    const source = base.surfaces.find((s) => s.id === id) ?? template
    return { ...source, id, totals: { ...source.totals, turns, sessions: Math.max(1, Math.round(turns / 5)), modelCalls: turns * callsPerPrompt } }
  })
  return buildUsage({ schema: base.schema, year: base.year, generatedAt: base.generatedAt, surfaces, repos: null })
}

const idOf = (usage: CopilotCliUsage): CopilotArchetypeId => classifyLocalCopilot(usage).id as CopilotArchetypeId

describe('classifyLocalCopilot', () => {
  it.each<[string, Partial<Record<CopilotSurfaceId, number>>, CopilotArchetypeId]>([
    ['a handful of prompts', { cli: 10 }, 'copilot-curious'],
    ['all three main surfaces in regular use', { app: 300, cli: 300, vscode: 300 }, 'surface-hopper'],
    ['mostly the CLI', { cli: 700, app: 100, vscode: 100 }, 'terminal-native'],
    ['mostly the app', { app: 700, cli: 100, vscode: 100 }, 'app-native'],
    ['mostly VS Code', { vscode: 700, cli: 100, app: 100 }, 'editor-loyalist'],
    ['two surfaces, neither dominant', { app: 300, cli: 300 }, 'surface-hopper'],
    ['a clear lead over a second surface', { app: 600, cli: 300 }, 'app-native'],
  ])('%s', (_name, split, expected) => {
    expect(idOf(withSplit(split))).toBe(expected)
  })

  it('puts delegation ahead of the home surface when each prompt fans out into many model calls', () => {
    expect(idOf(withSplit({ cli: 700, app: 100, vscode: 100 }, LOCAL_ARCHETYPE_THRESHOLDS.wranglerCallsPerPrompt))).toBe('agent-wrangler')
  })

  it('lets three busy surfaces beat delegation', () => {
    expect(idOf(withSplit({ app: 300, cli: 300, vscode: 300 }, 40))).toBe('surface-hopper')
  })

  it('ignores the catch-all surface when picking a home', () => {
    expect(idOf(withSplit({ other: 900, cli: 100 }))).toBe('copilot-curious')
  })

  it('judges surfaces without unlabeled app-or-CLI sessions, which cannot vote for either', () => {
    expect(idOf(withSplit({ unlabeled: 700, cli: 300 }))).toBe('terminal-native')
    expect(idOf(withSplit({ unlabeled: 900 }))).toBe('pair-programmer')
    expect(idOf(withSplit({ unlabeled: 900 }, LOCAL_ARCHETYPE_THRESHOLDS.wranglerCallsPerPrompt))).toBe('agent-wrangler')
  })
})

describe('surfaceShares and localHighlights', () => {
  it('lists busy surfaces first with shares that add up to one', () => {
    const shares = surfaceShares(withSplit({ app: 100, cli: 300, vscode: 600 }))
    expect(shares.map((s) => s.id)).toEqual(['vscode', 'cli', 'app'])
    expect(shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1, 6)
    expect(shares[0]?.label).toBe('VS Code')
  })

  it('reports the headline numbers and flags a premium total that is only a floor', () => {
    const usage = example()
    const h = localHighlights(usage)
    expect(h.prompts).toBe(usage.totals.turns)
    expect(h.tokens).toBe(usage.totals.inputTokens + usage.totals.outputTokens)
    expect(h.premiumKnown).toBe(true)
    expect(h.premiumAtLeast).toBe(true)
    expect(h.topModel?.label).toBe(modelLabel(usage.models[0]!.name))
    expect(localHighlights(withSplit({ cli: 50 })).premiumAtLeast).toBe(false)
  })
})

describe('withLocalCopilot', () => {
  const base = () => sampleStats('no-copilot', YEAR)

  it('marks Copilot as detected and swaps in the local archetype without touching the rest', () => {
    const plain = base()
    const blended = withLocalCopilot(plain, example())
    expect(hasLocalCopilot(blended)).toBe(true)
    expect(blended.copilot.detected).toBe(true)
    expect(blended.copilot.archetype).toEqual(classifyLocalCopilot(example()))
    expect(blended.totals).toBe(plain.totals)
    expect(hasLocalCopilot(plain)).toBe(false)
  })

  it('hands the original back, even after blending twice', () => {
    const plain = base()
    const once = withLocalCopilot(plain, example())
    const twice = withLocalCopilot(once, withSplit({ app: 500, cli: 100 }))
    expect(withoutLocalCopilot(once)).toBe(plain)
    expect(withoutLocalCopilot(twice)).toBe(plain)
    expect(withoutLocalCopilot(plain)).toBe(plain)
    expect(twice.localCopilot?.surfaces.map((s) => s.id).sort()).toEqual(['app', 'cli'])
  })

  it('strips a local export from a copy that lost its provenance', () => {
    const copy = { ...withLocalCopilot(base(), example()) }
    expect(withoutLocalCopilot(copy).localCopilot).toBeUndefined()
  })

  it('does not blend an export from another year or an empty one', () => {
    const plain = base()
    expect(withLocalCopilot(plain, exampleUsage(YEAR - 1, new Date(YEAR, 0, 1)))).toBe(plain)
    const empty = withSplit({ cli: 0 })
    expect(withLocalCopilot(plain, { ...empty, totals: { ...empty.totals, turns: 0, sessions: 0 } })).toBe(plain)
  })
})

describe('shouldBlend', () => {
  it.each<[Parameters<typeof shouldBlend>[0], Parameters<typeof shouldBlend>[1], boolean]>([
    ['live', 'file', true],
    ['live', 'saved', true],
    ['live', 'example', false],
    ['live', null, false],
    ['demo', 'example', true],
    ['demo', 'file', true],
    ['demo', null, false],
    ['saved', 'file', false],
    ['saved', 'example', false],
    ['saved', 'saved', false],
  ])('%s with %s is %s', (mode, source, expected) => {
    expect(shouldBlend(mode, source)).toBe(expected)
  })
})

describe('modelLabel', () => {
  it.each([
    ['claude-sonnet-4.5', 'Claude Sonnet 4.5'],
    ['gpt-5-mini', 'GPT-5 Mini'],
    ['claude-3-5-sonnet', 'Claude 3.5 Sonnet'],
    ['gpt-4o', 'GPT-4o'],
    ['auto', 'Auto'],
    ['gpt-5.3-codex', 'GPT-5.3 Codex'],
    ['mai-code-1.1-flash', 'MAI Code 1.1 Flash'],
    ['claude-opus-4.7-xhigh', 'Claude Opus 4.7 XHigh'],
    ['kimi-k3', 'Kimi K3'],
    ['qwen2.5-coder:1.5b', 'Qwen2.5 Coder 1.5B'],
    ['gemma4:latest', 'Gemma4'],
    ['Phi-4-mini-instruct-generic-gpu:5', 'Phi 4 Mini Instruct Generic GPU'],
    ['bartowski/MiMo-V2.6-Distill-Qwen-9B-GGUF:Q4_K_M', 'MiMo V2.6 Distill Qwen 9B GGUF'],
  ])('%s -> %s', (id, label) => {
    expect(modelLabel(id)).toBe(label)
  })
})

describe('exports with other agents', () => {
  const agents = (split: Record<string, number>) => withSplit(split as Partial<Record<CopilotSurfaceId, number>>)

  it('says Copilot only when every active surface is Copilot', () => {
    expect(usageBrand(withSplit({ cli: 40, vscode: 10 }))).toBe('Copilot')
    expect(usageBrand(agents({ cli: 40, 'claude-code': 10 }))).toBe('AI')
    expect(usageBrand(null)).toBe('AI')
  })

  it('reads the Copilot archetype from the Copilot surfaces only', () => {
    expect(classifyLocalCopilot(agents({ cli: 40, 'claude-code': 400 })).id).toBe('terminal-native')
    expect(classifyLocalCopilot(agents({ cli: 5, 'claude-code': 400 })).id).toBe('copilot-curious')
  })

  it('leaves the Copilot chapter as GitHub reported it when the export has no Copilot activity', () => {
    const stats = sampleStats('no-copilot', YEAR)
    const blended = withLocalCopilot(stats, agents({ 'claude-code': 50, codex: 20 }))
    expect(blended.localCopilot).toBeDefined()
    expect(blended.copilot).toBe(stats.copilot)
  })
})