import { beforeEach, expect, it, vi } from 'vitest'
import { sampleStats } from '../../stats/sample.ts'
import { type Ctx2D, themes, themeForAccent } from '../../render/index.ts'
import { buildVideoProject } from './index.ts'
import { SCENE_DRAW } from './scenes.ts'

vi.mock('../../render/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../render/index.ts')>()
  return {
    ...actual,
    createSurface: vi.fn(() => ({ ctx: {}, canvas: {} })),
    drawBackground: vi.fn(),
    drawGlow: vi.fn(),
    drawBrandHeader: vi.fn(),
    fillRoundRect: vi.fn(),
  }
})

vi.mock('./scenes.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scenes.ts')>()
  return { SCENE_DRAW: Object.fromEntries(Object.keys(actual.SCENE_DRAW).map((id) => [id, vi.fn()])) }
})

beforeEach(() => vi.clearAllMocks())

it('uses green general scenes while preserving archetype and Copilot scene themes', () => {
  const stats = sampleStats('heavy')
  stats.archetype = { ...stats.archetype, accent: 'purple' }
  const project = buildVideoProject(stats, { aspect: 'vertical' })
  const ctx = { save() {}, restore() {}, drawImage() {}, translate() {}, fillRect() {} } as unknown as Ctx2D
  for (const id of ['intro', 'archetype', 'copilot'] as const) {
    const scene = project.scenes.find((s) => s.id === id)!
    project.renderFrame(ctx, (scene.start + scene.end) / 2)
    const expected = id === 'intro' ? themes.dark : id === 'copilot' ? themes.pearl : themeForAccent('purple')
    expect(SCENE_DRAW[id]).toHaveBeenLastCalledWith(expect.objectContaining({ env: expect.objectContaining({ theme: expected }) }))
  }
})
