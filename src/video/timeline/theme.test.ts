import { beforeAll, expect, it, vi } from 'vitest'
import { drive, flashback } from '../../brand/colors.ts'
import { sampleStatsWithLocalCopilot } from '../../copilotCli/sample.ts'
import { parseColor, withAlpha } from '../../render/color.ts'
import { makeLayout } from '../../render/layout.ts'
import { recordingCtx } from '../../render/recordingCtx.ts'
import { themes } from '../../render/themes.ts'
import { demoRepoStats } from '../../repo/demo.ts'
import { buildRepoVideoProject } from '../../repo/video.ts'
import { computeCalendar } from '../../stats/compute/calendar.ts'
import { computeTiming } from '../../stats/compute/timing.ts'
import { sampleStats } from '../../stats/sample.ts'
import { hashSeed } from '../../util/rng.ts'
import { classicRide, profileRide } from '../ride.ts'
import type { VideoProject } from '../types.ts'
import { buildVideoProject, type SceneId } from './index.ts'

beforeAll(() => {
  vi.stubGlobal('Path2D', class {})
})

function frameAt(project: VideoProject, time: number) {
  const rec = recordingCtx(project.size)
  project.renderFrame(rec.ctx, time)
  return rec
}

function slide(project: VideoProject, id: SceneId) {
  const scene = project.scenes.find((s) => s.id === id)!
  return frameAt(project, scene.start + (scene.end - scene.start) * 0.8)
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
          expect.arrayContaining([drive.glass, flashback.sky, flashback.magenta, flashback.cyan].map(parseColor)),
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

it('changes the silhouette before the archetype reveal, even with identical names, timing, and paint', () => {
  const stats = sampleStats('heavy', 2025)
  const shots = new Set<string>()
  for (const [id, vehicle] of [['daily-driver', 'coupe'], ['polyglot', 'camper'], ['steady-builder', 'rally']] as const) {
    stats.archetype.id = id
    const project = buildVideoProject(stats, { aspect: 'square' })
    const ride = profileRide(stats, project.seed)
    expect(ride.vehicle).toBe(vehicle)
    const poster = frameAt(project, 2.2)
    expect(poster.colors).toContain(ride.paint)
    expect(poster.texts.map((t) => t.text)).not.toContain(stats.archetype.title)
    shots.add(poster.log.join('\n'))
  }
  expect(shots.size).toBe(3)
  Object.assign(stats.archetype, { id: 'retired-archetype' })
  expect(profileRide(stats, hashSeed('octocat:2025'))).toEqual(classicRide)
})

it('varies the route and finish within an archetype, but bases the sky on commit timing', () => {
  const stats = sampleStats('heavy', 2025)
  const seed = hashSeed('octocat:2025')
  const first = profileRide(stats, seed)
  const other = profileRide(stats, hashSeed('breeze:2025'))
  expect(first.vehicle).toBe(other.vehicle)
  expect(first.paint).not.toBe(other.paint)
  expect(first.urban).not.toBe(other.urban)
  expect(first.light).toBe('night')
  for (const [tone, light] of [['early-bird', 'dawn'], ['daytime', 'gold'], ['unknown', 'sunset']] as const) {
    stats.timing.chronotype = tone
    expect(profileRide(stats, seed)).toEqual({ ...first, light })
  }
})

it.each(['vertical', 'square', 'landscape'] as const)('seeks through the city and stereo and back to the same ride (%s)', (aspect) => {
  const stats = sampleStats('heavy', 2025)
  stats.archetype.id = 'open-source-wanderer'
  const project = buildVideoProject(stats, { aspect })
  const city = slide(project, 'busiest')
  const deck = slide(project, 'rhythm')
  for (const frame of [city, deck]) {
    const texts = frame.texts.map((t) => t.text)
    expect(texts).toContain('GitHubFlashback.com')
    expect(texts).not.toContain('2025') // No year plate on either cutaway.
  }
  expect(city.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['October 14', '58 contributions', 'Less', 'More']))
  expect(deck.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['COMMITS', '12am', '8pm', expect.stringContaining('999 timestamped commits')]))
  const road = slide(project, 'languages')
  expect(road.texts.map((t) => t.text)).toContain('2025')
  expect(road.colors).toContain(profileRide(stats, project.seed).paint)
  expect(slide(project, 'rhythm').log).toEqual(deck.log)
  expect(slide(project, 'busiest').log).toEqual(city.log)
  expect(slide(project, 'languages').log).toEqual(road.log)
})

it('lights only reported days, preserves estimates and lower bounds, and falls back to weekday contributions', () => {
  const stats = sampleStats('light', 2025)
  stats.timing = computeTiming([])
  stats.isPartialYear = true
  stats.through = '2025-01-12'
  stats.calendar = computeCalendar({
    ...stats, source: 'search-fallback',
    days: [{ date: '2025-01-05', count: 3, level: 1 }, { date: '2025-01-06', count: 9, level: 4 }],
  })
  const theme = themes.dark
  const project = buildVideoProject(stats, { aspect: 'square', theme })
  const city = slide(project, 'busiest')
  const ramp = theme.heat.map((color) => withAlpha(color, 1))
  const panes = city.colors.map((color) => withAlpha(color, 1)).filter((color) => ramp.includes(color))
  expect(panes).toEqual([...stats.calendar.days.map((day) => ramp[day.level]), ...ramp])
  expect(city.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['January 6', '≈9 contributions', expect.stringContaining('Peak day: Monday')]))
  const labels = slide(project, 'rhythm').texts.map((t) => t.text)
  expect(labels).toEqual(expect.arrayContaining(['CONTRIBUTIONS', 'Sun', 'Sat', '≈25% of contributions on weekends']))
  expect(labels.join(' ')).not.toMatch(/12am|timestamped commits/)

  stats.calendar.partial = true
  expect(slide(buildVideoProject(stats, { aspect: 'square' }), 'busiest').texts.map((t) => t.text)).toContain('9+ contributions')
})

it('keeps the quiet city but returns directly to the road without timing or contributions', () => {
  const stats = sampleStats('light', 2025)
  stats.calendar = computeCalendar({ ...stats, source: 'profile', days: [] })
  stats.timing = computeTiming([])
  const project = buildVideoProject(stats, { aspect: 'vertical' })
  const city = slide(project, 'busiest')
  expect(city.texts.map((t) => t.text)).toContain('A quiet year')
  expect(project.scenes.some((s) => s.id === 'rhythm')).toBe(false)
  expect(slide(project, 'languages').texts.map((t) => t.text)).toContain('2025')
})

it('keeps AI-only shots independent of the profile ride and the blended prompt rhythm on the road', () => {
  const stats = sampleStatsWithLocalCopilot(2025)
  const original = buildVideoProject(stats, { aspect: 'landscape', kind: 'copilot' })
  const other = structuredClone(stats)
  other.archetype.id = 'the-pioneer'
  other.timing = computeTiming([])
  const ai = buildVideoProject(other, { aspect: 'landscape', kind: 'copilot' })
  expect(frameAt(ai, 2.2).log).toEqual(frameAt(original, 2.2).log)
  expect(slide(ai, 'copilotRhythm').log).toEqual(slide(original, 'copilotRhythm').log)
  const main = buildVideoProject(other, { aspect: 'landscape' })
  expect(slide(main, 'copilotRhythm').texts.map((t) => t.text)).toContain('2025')
  expect(slide(main, 'rhythm').texts.map((t) => t.text)).toContain('CONTRIBUTIONS')
})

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
  const rec = slide(project, 'totals')
  expect(rec.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['≈123', 'n/a']))
})
