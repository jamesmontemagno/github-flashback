import { describe, expect, it } from 'vitest'
import { exampleUsage } from './fixture.ts'
import { activeSurfaces, modelsModel, surfaceModel } from './mediaModel.ts'

const usage = exampleUsage(2025, new Date(2026, 0, 1))

describe('modelsModel', () => {
  it('ranks models busiest first with shares of all model calls', () => {
    const m = modelsModel(usage, 5)!
    expect(m.rows.length).toBeLessThanOrEqual(5)
    expect(m.rows[0]).toBe(m.top)
    for (let i = 1; i < m.rows.length; i++) expect(m.rows[i]!.calls).toBeLessThanOrEqual(m.rows[i - 1]!.calls)
    expect(m.rows.reduce((sum, r) => sum + r.share, 0)).toBeLessThanOrEqual(1 + 1e-9)
    expect(m.top.share).toBeGreaterThan(0)
  })
  it('is null without any model calls', () => {
    expect(modelsModel({ ...usage, models: [] })).toBeNull()
    expect(modelsModel({ ...usage, models: [{ name: 'x', requests: 0, tokens: 0, premiumRequests: 0 }] })).toBeNull()
  })
})

describe('surfaceModel', () => {
  it('describes one surface with a 24-hour histogram and its own top models', () => {
    const cli = surfaceModel(usage, 'cli')!
    expect(cli.hours).toHaveLength(24)
    expect(cli.hours.reduce((a, b) => a + b, 0)).toBe(cli.prompts)
    expect(cli.peakHour).not.toBeNull()
    expect(cli.models.length).toBeGreaterThan(0)
    expect(cli.models.length).toBeLessThanOrEqual(3)
    expect(cli.shared).toBe(true)
  })
  it('is null for a surface with no activity', () => {
    expect(surfaceModel(usage, 'other')).toBeNull()
  })
  it('lists the active surfaces busiest first, skipping "other"', () => {
    const list = activeSurfaces(usage)
    expect(list.map((s) => s.id).sort()).toEqual(['app', 'cli', 'vscode'])
    for (let i = 1; i < list.length; i++) expect(list[i]!.prompts).toBeLessThanOrEqual(list[i - 1]!.prompts)
    expect(list.reduce((sum, s) => sum + s.share, 0)).toBeGreaterThan(0.95)
  })
})
