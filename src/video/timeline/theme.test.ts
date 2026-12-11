import { beforeAll, expect, it, vi } from 'vitest'
import { drive, flashback } from '../../brand/colors.ts'
import { parseColor } from '../../render/color.ts'
import { recordingCtx } from '../../render/recordingCtx.ts'
import { demoRepoStats } from '../../repo/demo.ts'
import { buildRepoVideoProject } from '../../repo/video.ts'
import { sampleStats } from '../../stats/sample.ts'
import { buildVideoProject } from './index.ts'
import type { VideoProject } from '../types.ts'

beforeAll(() => {
  vi.stubGlobal('Path2D', class {})
})

function frameAt(project: VideoProject, time: number) {
  const rec = recordingCtx(project.size)
  project.renderFrame(rec.ctx, time)
  return rec
}

it.each(['vertical', 'square', 'landscape'] as const)(
  'seeks deterministically through the cassette, landscape, and credits (%s)',
  (aspect) => {
    const stats = sampleStats('heavy', 2024)
    const profile = buildVideoProject(stats, { aspect })
    const repo = buildRepoVideoProject(demoRepoStats(2024), { aspect, kind: 'recap' })
    for (const project of [profile, repo]) {
      const opening = frameAt(project, 0.3)
      expect(opening.texts.map((t) => t.text)).toContain('TAPE')
      const latch = project.cues.filter((cue) => cue.kind === 'latch')
      expect(latch).toHaveLength(1)
      const deck = frameAt(project, latch[0].t)
      expect(deck.texts.some(({ text, size }) => text === 'PLAY' && size > 30)).toBe(true)
      const poster = frameAt(project, 2.2)
      expect(poster.texts.some((t) => t.text === 'TAPE')).toBe(false)
      expect(poster.colors.map(parseColor)).toEqual(
        expect.arrayContaining([drive.sunset, flashback.yellow, flashback.magenta, flashback.cyan].map(parseColor)),
      )
      const finale = frameAt(project, project.duration)
      for (const frame of [opening, poster, finale]) {
        expect(frame.texts.map((t) => t.text)).toContain('GitHubFlashback.com')
      }
      expect(finale.log).not.toEqual(poster.log)
      expect(frameAt(project, 2.2).log).toEqual(poster.log)
    }
    expect(frameAt(repo, repo.duration).texts.map((t) => t.text)).toEqual(
      expect.arrayContaining(['THANK YOU', 'to all contributors', 'octocat/Hello-World']),
    )
    expect(frameAt(profile, 2.2).texts.map((t) => t.text)).toContain(`@${stats.username}`)
  },
)

it('keeps estimates and unavailable metrics distinct at the still slide position', () => {
  const stats = sampleStats('heavy')
  stats.totals.commits = { provenance: 'estimated', value: 123 }
  stats.totals.reviews = { provenance: 'unavailable', value: 0 }
  const project = buildVideoProject(stats, { aspect: 'square' })
  const scene = project.scenes.find((s) => s.id === 'totals')!
  const rec = frameAt(project, scene.start + (scene.end - scene.start) * 0.8)
  expect(rec.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['≈123', 'n/a']))
})
