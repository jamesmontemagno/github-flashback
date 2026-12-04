import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { localCopilotLines, surfaceShares } from './blend.ts'
import { parseCopilotCliUsage } from './parse.ts'
import { toExportShape } from './store.ts'

const header = (harness = 'claude-code', year = 2026) => JSON.stringify({ type: 'header', schema: 'github-wrapped.agent-usage/1', year, generatedAt: '2026-12-04T23:30:00Z', harness })
const line = (fields: Record<string, unknown>) => JSON.stringify({ type: 'session', minutes: 30, prompts: 5, ...fields })
const log = (...lines: string[]) => [header(), ...lines].join('\n')

const claudeFile = log(
  line({ session: 1, start: '2026-03-04T09:12', prompts: 14, modelCalls: 61, inputTokens: 1000, outputTokens: 200, premiumRequests: null, models: { 'claude-sonnet-4-5': { requests: 61, tokens: 1200 } }, tools: { Edit: 9 } }),
  line({ session: 1, start: '2026-03-05T08:00', prompts: 2, models: { 'claude-sonnet-4-5': { requests: 4, tokens: 50 } } }),
)
const codexFile = [header('codex'), line({ session: 1, start: '2026-03-05T22:40', prompts: 3, inputTokens: 400, outputTokens: 31, models: { 'gpt-5-codex': { requests: 9, tokens: 431 } }, tools: { apply_patch: 4 } })].join('\n')
// Each agent exports its own file; dropping several at once (or the merge prompt) joins them.
const sample = [claudeFile, codexFile].join('\n')

describe('parseCopilotCliUsage: agent-usage logs', () => {
  it('adds up joined Claude Code and Codex exports into per-harness surfaces', () => {
    const result = parseCopilotCliUsage(sample)
    if (!result.ok) throw new Error(result.errors.join('\n'))
    const { usage } = result
    expect(usage.year).toBe(2026)
    expect(surfaceShares(usage).map((s) => [s.id, s.label, s.prompts])).toEqual([
      ['claude-code', 'Claude Code', 16],
      ['codex', 'Codex', 3],
    ])
    const claude = usage.surfaces.find((s) => s.id === 'claude-code')!
    expect(claude.totals.sessions).toBe(1)
    expect(claude.totals.activeDays).toBe(2)
    expect(claude.totals.sessionMinutes).toBe(60)
    expect(claude.longestSession).toEqual({ minutes: 60, turns: 16, date: '2026-03-04' })
    expect(claude.premiumTracked).toBe(false)
    expect(claude.models).toEqual([{ name: 'claude-sonnet-4-5', requests: 65, tokens: 1250, premiumRequests: 0 }])
    // 2026-03-04 is a Wednesday (3); hours are the local hour the line started.
    expect(usage.hours[3]?.[9]).toBe(14)
    expect(usage.days.find((d) => d.date === '2026-03-05')).toEqual({ date: '2026-03-05', sessions: 2, turns: 5, tokens: 431 })
    expect(usage.tools.map((t) => t.name).sort()).toEqual(['Edit', 'apply_patch'])
    expect(localCopilotLines(usage)[0]).toBe('19 agent prompts across Claude Code and Codex')
  })

  it('never keeps fields outside the schema, such as prompt text or paths', () => {
    const result = parseCopilotCliUsage(log(line({ session: 1, start: '2026-01-02T10:00', prompt: 'SECRET prompt', cwd: 'C:\\SECRET\\repo', title: 'SECRET' })))
    if (!result.ok) throw new Error(result.errors.join('\n'))
    expect(JSON.stringify(result.usage)).not.toContain('SECRET')
    expect(result.notes.join(' ')).toMatch(/Left out 3 items/)
  })

  it('maps Copilot harness ids onto the existing Copilot surfaces and accepts other:<name>', () => {
    const result = parseCopilotCliUsage(log(line({ surface: 'copilot-cli', session: 1, start: '2026-01-02T10:00' }), line({ surface: 'other:my-agent', session: 2, start: '2026-01-02T11:00' })))
    if (!result.ok) throw new Error(result.errors.join('\n'))
    expect(surfaceShares(result.usage).map((s) => s.label).sort()).toEqual(['Copilot CLI', 'my-agent'])
  })

  it('keeps the harness split when remembered on this device', () => {
    const first = parseCopilotCliUsage(sample)
    if (!first.ok) throw new Error('sample should parse')
    const again = parseCopilotCliUsage(JSON.stringify(toExportShape(first.usage)))
    if (!again.ok) throw new Error(again.errors.join('\n'))
    expect(again.usage.surfaces.map((s) => s.id)).toEqual(first.usage.surfaces.map((s) => s.id))
    expect(again.usage.totals).toEqual(first.usage.totals)
  })

  it('accepts the example in the prompt that agents are given', () => {
    const prompt = readFileSync(resolve(process.cwd(), 'prompts/export-agent-usage.md'), 'utf8')
    const examples = [...prompt.matchAll(/```jsonl\r?\n([\s\S]*?)```/g)].map((m) => m[1] ?? '')
    expect(examples).toHaveLength(2)
    const result = parseCopilotCliUsage(examples.join('\n'))
    if (!result.ok) throw new Error(result.errors.join('\n'))
    expect(result.usage.surfaces.map((s) => s.id)).toEqual(['claude-code', 'codex'])
    expect(result.notes).toEqual([])
  })

  it('refuses to merge exports that would double count or mix years', () => {
    const twice = parseCopilotCliUsage([claudeFile, claudeFile].join('\n'))
    expect(twice.ok).toBe(false)
    if (!twice.ok) expect(twice.errors.join(' ')).toMatch(/two exports from "claude-code"/)

    const otherYear = parseCopilotCliUsage([claudeFile, header('codex', 2025), line({ session: 1, start: '2025-03-05T10:00' })].join('\n'))
    expect(otherYear.ok).toBe(false)
    if (!otherYear.ok) expect(otherYear.errors.join(' ')).toMatch(/same year/)

    const shared = parseCopilotCliUsage([header('copilot-cli'), line({ surface: 'copilot-app', session: 1, start: '2026-01-02T10:00' }), header('copilot-app'), line({ session: 1, start: '2026-01-03T10:00' })].join('\n'))
    expect(shared.ok).toBe(false)
    if (!shared.ok) expect(shared.errors.join(' ')).toMatch(/counted twice/)
  })

  it('rejects zoned timestamps, unknown harnesses and missing prompt counts', () => {
    const zoned = parseCopilotCliUsage(log(line({ session: 1, start: '2026-01-02T10:00Z' })))
    expect(zoned.ok).toBe(false)
    if (!zoned.ok) expect(zoned.errors[0]).toMatch(/no time zone/)

    const unknown = parseCopilotCliUsage([header('My Agent'), line({ session: 1, start: '2026-01-02T10:00' })].join('\n'))
    expect(unknown.ok).toBe(false)

    const noPrompts = parseCopilotCliUsage(log(JSON.stringify({ type: 'session', session: 1, start: '2026-01-02T10:00' })))
    expect(noPrompts.ok).toBe(false)

    const empty = parseCopilotCliUsage(header())
    expect(empty.ok).toBe(false)
  })
})
