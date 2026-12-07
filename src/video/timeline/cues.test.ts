import { describe, expect, it } from 'vitest'
import { sampleStatsWithLocalCopilot } from '../../copilotCli/sample.ts'
import { sampleStats } from '../../stats/sample.ts'
import { READ_HOLD, SCENE_LENGTH, buildCues, hasScene, planScenes } from './cues.ts'
import { readingTime } from '../readingTime.ts'

const durationOf = (stats: ReturnType<typeof sampleStats>, id: string): number => {
  const scene = planScenes(stats).scenes.find((s) => s.id === id)!
  return scene.end - scene.start
}

const kinds = ['heavy', 'light', 'no-copilot', 'boost'] as const

describe('timeline plan', () => {
  for (const kind of kinds) {
    it(`${kind}: scenes contiguous and cues sorted and in range`, () => {
      const stats = sampleStats(kind)
      const plan = planScenes(stats)
      const cues = buildCues(stats, plan.scenes)
      expect(plan.duration).toBeGreaterThanOrEqual(45)
      expect(plan.scenes[0]?.start).toBe(0)
      plan.scenes.forEach((s, i) => {
        if (i > 0) expect(s.start).toBeCloseTo(plan.scenes[i - 1]!.end, 6)
        expect(cues.some((c) => c.t >= s.start && c.t < s.end)).toBe(true)
      })
      expect(plan.scenes.at(-1)?.end).toBeCloseTo(plan.duration, 6)
      for (let i = 1; i < cues.length; i++) expect(cues[i]!.t).toBeGreaterThanOrEqual(cues[i - 1]!.t)
      for (const c of cues) {
        expect(c.t).toBeGreaterThanOrEqual(0)
        expect(c.t).toBeLessThanOrEqual(plan.duration)
      }
    })
  }

  it('heavy stats include every public scene, incl. copilot and years, but not boost', () => {
    const plan = planScenes(sampleStats('heavy'))
    expect(plan.ids).toHaveLength(12)
    expect(plan.ids).toContain('copilot')
    expect(plan.ids).toContain('years')
    expect(plan.ids).not.toContain('boost')
  })

  it('boost stats add the exact-numbers scene after prs', () => {
    const plan = planScenes(sampleStats('boost'))
    expect(plan.ids).toHaveLength(13)
    expect(plan.ids.indexOf('years')).toBe(plan.ids.indexOf('streak') + 1)
    expect(plan.ids.indexOf('boost')).toBe(plan.ids.indexOf('prs') + 1)
    expect(plan.duration).toBeGreaterThan(planScenes(sampleStats('heavy')).duration)
  })

  it('years scene needs at least two usable years of history', () => {
    const full = sampleStats('heavy')
    const base = planScenes(full).duration
    expect(hasScene(full, 'years')).toBe(true)

    const one = structuredClone(full)
    one.yearHistory = (one.yearHistory ?? []).slice(-1)
    expect(hasScene(one, 'years')).toBe(false)
    expect(planScenes(one).ids).not.toContain('years')
    expect(planScenes(one).duration).toBeCloseTo(base - durationOf(full, 'years'), 3)

    const none = structuredClone(full)
    none.yearHistory = []
    expect(hasScene(none, 'years')).toBe(false)
    const plan = planScenes(none)
    expect(plan.ids).toHaveLength(11)
    expect(plan.scenes.at(-1)?.end).toBeCloseTo(plan.duration, 6)
  })

  it('boost scene needs boost mode and at least one exact section', () => {
    const boost = sampleStats('boost')
    expect(hasScene(boost, 'boost')).toBe(true)

    const publicMode = structuredClone(boost)
    publicMode.mode = 'public'
    expect(hasScene(publicMode, 'boost')).toBe(false)

    const noData = structuredClone(boost)
    noData.boost = null
    expect(hasScene(noData, 'boost')).toBe(false)

    const empty = structuredClone(boost)
    empty.boost = {}
    expect(hasScene(empty, 'boost')).toBe(false)
    expect(planScenes(empty).ids).not.toContain('boost')
  })

  it('years and boost scenes carry their own audio cues inside their window', () => {
    const stats = sampleStats('boost')
    const plan = planScenes(stats)
    const cues = buildCues(stats, plan.scenes)
    for (const id of ['years', 'boost'] as const) {
      const sc = plan.scenes.find((s) => s.id === id)!
      const own = cues.filter((c) => c.t >= sc.start - 0.1 && c.t < sc.end)
      expect(own.length).toBeGreaterThanOrEqual(8)
      expect(own.some((c) => c.kind === 'whoosh')).toBe(true)
      expect(own.some((c) => c.kind === 'hit' || c.kind === 'chime')).toBe(true)
    }
  })

  it('skips the prs scene when no PR facts exist and re-flows', () => {
    const full = sampleStats('heavy')
    const bare = structuredClone(full)
    bare.prs.fastestMerge = null
    bare.prs.longestLived = null
    bare.prs.hottestThread = null
    bare.totals.mergeRate = { value: null, provenance: 'exact' }
    bare.commitText.topWord = null
    bare.commitText.emoji = []
    expect(hasScene(full, 'prs')).toBe(true)
    expect(hasScene(bare, 'prs')).toBe(false)
    const plan = planScenes(bare)
    expect(plan.ids).not.toContain('prs')
    expect(plan.ids).toHaveLength(11)
    expect(plan.duration).toBeCloseTo(planScenes(full).duration - durationOf(full, 'prs'), 3)
    expect(plan.duration).toBeGreaterThanOrEqual(40)
    expect(plan.scenes.at(-1)?.end).toBeCloseTo(plan.duration, 6)
    plan.scenes.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(plan.scenes[i].end, 6))
    const cues = buildCues(bare, plan.scenes)
    expect(cues.every((c) => c.t >= 0 && c.t <= plan.duration)).toBe(true)
  })

  it('omits the Copilot beat when no activity was detected', () => {
    const plan = planScenes(sampleStats('no-copilot'))
    expect(plan.ids).not.toContain('copilot')
    expect(plan.ids).toHaveLength(11)
    expect(plan.duration).toBeCloseTo(planScenes(sampleStats('heavy')).duration - durationOf(sampleStats('heavy'), 'copilot'), 3)
  })

  it('holds each content scene long enough to read before moving on', () => {
    const plan = planScenes(sampleStats('heavy'))
    for (const s of plan.scenes.filter((x) => x.id !== 'intro' && x.id !== 'outro')) expect(s.end - s.start).toBeGreaterThanOrEqual(3.4 + READ_HOLD - 1e-6)
  })

  it('is deterministic', () => {
    const a = JSON.stringify(buildCues(sampleStats('heavy'), planScenes(sampleStats('heavy')).scenes))
    expect(JSON.stringify(buildCues(sampleStats('heavy'), planScenes(sampleStats('heavy')).scenes))).toBe(a)
  })

  it('gives longer visible copy more time after the last reveal', () => {
    const short = sampleStats('heavy')
    const long = structuredClone(short)
    short.archetype.evidence = ['Small change']
    long.archetype.evidence = ['A longer explanation of the work that happened across the whole year', 'A second detailed observation that needs time to read']
    const start = durationOf(short, 'archetype')
    const end = durationOf(long, 'archetype')
    expect(end).toBeGreaterThan(start)
    expect(end).toBeGreaterThanOrEqual(SCENE_LENGTH.archetype - READ_HOLD + readingTime(['You are', long.archetype.title, long.archetype.tagline, ...long.archetype.evidence]))
    expect(durationOf(long, 'archetype')).toBeCloseTo(end, 3)
  })

  it('reduces estimated reading time by one second without dropping below the minimum', () => {
    expect(readingTime(['one two three four five six seven eight nine'])).toBeCloseTo(2.2)
    expect(readingTime(['short'])).toBe(1.5)
  })

  it('ignores undisplayed repository rows and uses the selected aspect', () => {
    const stats = sampleStats('heavy')
    const more = structuredClone(stats)
    more.topRepos.push({ ...more.topRepos[0]!, fullName: 'extra/hidden-repository-with-many-extra-words' })
    expect(planScenes(more, 'main', 'square').scenes.find((s) => s.id === 'repos')!.end - planScenes(more, 'main', 'square').scenes.find((s) => s.id === 'repos')!.start)
      .toBeCloseTo(planScenes(stats, 'main', 'square').scenes.find((s) => s.id === 'repos')!.end - planScenes(stats, 'main', 'square').scenes.find((s) => s.id === 'repos')!.start, 3)
  })
})

describe('timeline plan with a Copilot export', () => {
  const stats = sampleStatsWithLocalCopilot()

  it('adds the export scenes right after the Copilot chapter', () => {
    const plan = planScenes(stats)
    const copilot = plan.ids.indexOf('copilot')
    expect(plan.ids.slice(copilot, copilot + 4)).toEqual(['copilot', 'copilotSurfaces', 'copilotModels', 'copilotRhythm'])
    expect(plan.ids).not.toContain('copilotOpen')
  })

  it('leaves the plan alone without an export, even when the Copilot cut is asked for', () => {
    const base = sampleStats('heavy')
    expect(planScenes(base, 'copilot').ids).toEqual(planScenes(base).ids)
    expect(planScenes(base).ids.some((id) => id.startsWith('copilot') && id !== 'copilot')).toBe(false)
  })

  it('the Copilot-only cut is a short, contiguous run that ends on the outro', () => {
    const plan = planScenes(stats, 'copilot')
    expect(plan.ids).toEqual(['copilotOpen', 'copilot', 'copilotSurfaces', 'copilotModels', 'copilotRhythm', 'outro'])
    expect(plan.duration).toBeGreaterThanOrEqual(15)
    plan.scenes.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(plan.scenes[i]!.end, 6))
    const cues = buildCues(stats, plan.scenes)
    plan.scenes.forEach((s) => expect(cues.some((c) => c.t >= s.start - 0.1 && c.t < s.end)).toBe(true))
    expect(cues.every((c) => c.t >= 0 && c.t <= plan.duration)).toBe(true)
  })

  it('drops a scene whose data is missing and re-flows', () => {
    const single = structuredClone(stats)
    single.localCopilot!.surfaces = single.localCopilot!.surfaces.filter((s) => s.id === 'cli')
    expect(hasScene(single, 'copilotSurfaces')).toBe(false)
    expect(planScenes(single, 'copilot').ids).not.toContain('copilotSurfaces')

    const noModels = structuredClone(stats)
    noModels.localCopilot!.models = []
    expect(hasScene(noModels, 'copilotModels')).toBe(false)

    const noHours = structuredClone(stats)
    noHours.localCopilot!.hours = noHours.localCopilot!.hours.map((row) => row.map(() => 0))
    expect(hasScene(noHours, 'copilotRhythm')).toBe(false)
  })
})


