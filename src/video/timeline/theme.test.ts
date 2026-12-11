import { beforeEach, expect, it, vi } from 'vitest'
import { sampleStats } from '../../stats/sample.ts'
import { type Ctx2D } from '../../render/index.ts'
import { buildVideoProject, campaignVideoTheme } from './index.ts'
import { SCENE_DRAW } from './scenes.ts'

vi.mock('../../render/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../render/index.ts')>()
  return {
    ...actual,
    createSurface: vi.fn(() => ({ ctx: {}, canvas: {} })),
    drawBackground: vi.fn(),
    drawGlow: vi.fn(),
    drawBrandHeader: vi.fn(),
    drawLockup: vi.fn(),
    drawText: vi.fn(),
    fillRoundRect: vi.fn(),
  }
})

vi.mock('./scenes.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scenes.ts')>()
  return { SCENE_DRAW: Object.fromEntries(Object.keys(actual.SCENE_DRAW).map((id) => [id, vi.fn()])) }
})

beforeEach(() => vi.clearAllMocks())

it('keeps general, archetype, and AI chapters on the same neutral campaign canvas', () => {
  const stats = sampleStats('heavy')
  stats.archetype = { ...stats.archetype, accent: 'purple' }
  const project = buildVideoProject(stats, { aspect: 'vertical' })
  const noop = () => undefined
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => (key in target ? target[key as string] : key === 'measureText' ? () => ({ width: 10 }) : noop),
    set: (target, key, value) => ((target[key as string] = value), true),
  }) as unknown as Ctx2D
  for (const id of ['intro', 'archetype', 'copilot'] as const) {
    const scene = project.scenes.find((s) => s.id === id)!
    project.renderFrame(ctx, (scene.start + scene.end) / 2)
    expect(SCENE_DRAW[id]).toHaveBeenLastCalledWith(expect.objectContaining({ env: expect.objectContaining({ theme: campaignVideoTheme }) }))
  }
})
