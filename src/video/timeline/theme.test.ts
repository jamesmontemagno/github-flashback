import { beforeAll, expect, it, vi } from 'vitest'
import { drive, flashback } from '../../brand/colors.ts'
import { parseColor } from '../../render/color.ts'
import { makeLayout } from '../../render/layout.ts'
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
  'seeks deterministically through the profile drive and repo photo album (%s)',
  (aspect) => {
    const stats = sampleStats('heavy', 2024)
    const profile = buildVideoProject(stats, { aspect })
    const repo = buildRepoVideoProject(demoRepoStats(2024), { aspect, kind: 'recap' })
    for (const project of [profile, repo]) {
      const opening = frameAt(project, 0.3)
      const poster = frameAt(project, 2.2)
      if (project === profile) {
        expect(opening.texts.map((t) => t.text)).toContain('TAPE')
        const latch = project.cues.filter((cue) => cue.kind === 'latch')
        expect(latch).toHaveLength(1)
        const deck = frameAt(project, latch[0].t)
        expect(deck.texts.some(({ text, size }) => text === 'PLAY' && size > 30)).toBe(true)
        expect(poster.colors.map(parseColor)).toEqual(
          expect.arrayContaining([drive.sunset, flashback.yellow, flashback.magenta, flashback.cyan].map(parseColor)),
        )
      } else {
        expect(project.cues.filter((cue) => cue.kind === 'shutter')).toHaveLength(1)
        expect(project.cues.some((cue) => cue.kind === 'rewind' || cue.kind === 'latch')).toBe(false)
        expect(opening.texts.map((t) => t.text)).not.toContain('TAPE')
        expect(poster.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Hello-World', '2024 Flashback']))
      }
      expect(poster.texts.some((t) => t.text === 'TAPE')).toBe(false)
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

it.each(['vertical', 'square', 'landscape'] as const)('keeps the complete animated crew visible on the final slide and last frame (%s)', (aspect) => {
  for (const count of [1, 6, 25, 100, 490]) {
    const stats = demoRepoStats(2024)
    stats.people.contributors.value = Array.from({ length: count }, (_, i) => ({
      login: `q-${i}`, avatarUrl: null, url: '', commits: i + 1, firstTime: false,
    }))
    const project = buildRepoVideoProject(stats, { aspect, kind: 'thanks' })
    const end = project.scenes.at(-1)!
    const { safe } = makeLayout(project.size)
    // Fallback initials are painted at each portrait's center, with font size equal to its radius.
    const portraits = (t: number) => frameAt(project, t).texts.filter(({ text }) => text === 'Q')
    const stillTime = end.start + (end.end - end.start) * 0.8
    const still = portraits(stillTime)
    const last = portraits(project.duration)
    expect(still).toHaveLength(count)
    expect(last).toHaveLength(count)
    expect(last).not.toEqual(still)
    expect(portraits(stillTime)).toEqual(still)
    if (count > 1) expect(new Set(still.map((p) => Math.round(p.size))).size).toBeGreaterThan(1)
    for (const faces of [still, last]) {
      expect(faces.every(({ x, y, size: r }) =>
        r > 0 && x - r >= safe.x && x + r <= safe.x + safe.w && y - r >= safe.y && y + r <= safe.y + safe.h,
      )).toBe(true)
      expect(faces.every((a, i) => faces.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) >= a.size + b.size))).toBe(true)
    }
  }
})

it('keeps estimates and unavailable metrics distinct at the still slide position', () => {
  const stats = sampleStats('heavy')
  stats.totals.commits = { provenance: 'estimated', value: 123 }
  stats.totals.reviews = { provenance: 'unavailable', value: 0 }
  const project = buildVideoProject(stats, { aspect: 'square' })
  const scene = project.scenes.find((s) => s.id === 'totals')!
  const rec = frameAt(project, scene.start + (scene.end - scene.start) * 0.8)
  expect(rec.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['≈123', 'n/a']))
})
