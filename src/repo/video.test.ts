import { describe, expect, it } from 'vitest'
import type { VideoAspectId } from '../render/types.ts'
import { demoRepoStats } from './demo.ts'
import { creditName, creditNote, creditPeople, planRepoVideo, repoVideoCues, repoVideoMetrics, type RepoVideoKind } from './videoPlan.ts'
import { buildRepoVideoProject } from './video.ts'
import { exact, sampled, unavailable } from './stat.ts'
import type { RepoCopilot } from './types.ts'

const stats = demoRepoStats(2024, new Date('2025-01-02T00:00:00Z'))
const noCopilot: RepoCopilot = {
  commits: unavailable(0), agentCommits: unavailable(0), coAuthoredCommits: unavailable(0),
  agentPullRequests: unavailable(0), agentPullRequestsMerged: unavailable(0), reviewedPullRequests: unavailable(0),
}

describe('repository video cuts', () => {
  it('builds a recap ending in credits and a distinct gratitude cut without metric chapters', () => {
    const recap = planRepoVideo(stats, 'recap', 'vertical')
    const thanks = planRepoVideo(stats, 'thanks', 'vertical')
    expect(recap.scenes.map((s) => s.kind)).toEqual(expect.arrayContaining(['totals', 'rhythm', 'languages', 'credits']))
    expect(thanks.scenes.every((s) => ['intro', 'credits', 'outro'].includes(s.kind))).toBe(true)
    expect(thanks.duration).toBeLessThan(recap.duration)
    expect(recap.scenes.at(-2)?.kind).toBe('credits')
    expect(recap.scenes.at(-1)?.kind).toBe('outro')
  })

  it('pages every available name alphabetically in every format and cut, even beyond the on-page wall limit', () => {
    const people = Array.from({ length: 107 }, (_, i) => ({
      login: `developer-${String(106 - i).padStart(3, '0')}`, avatarUrl: null, url: 'https://github.com', commits: i, firstTime: false,
    }))
    const many = { ...stats, people: { ...stats.people, contributors: sampled(people), truncated: true } }
    for (const aspect of ['vertical', 'square', 'landscape'] satisfies VideoAspectId[]) {
      for (const kind of ['recap', 'thanks'] satisfies RepoVideoKind[]) {
        const { scenes, duration } = planRepoVideo(many, kind, aspect)
        const credited = scenes.flatMap((s) => s.kind === 'credits' ? s.people.map((p) => p.login) : [])
        expect(credited).toEqual(people.map((p) => p.login).sort())
        expect(scenes[0]!.start).toBe(0)
        expect(scenes.at(-1)!.end).toBe(duration)
        scenes.slice(1).forEach((scene, i) => expect(scene.start).toBe(scenes[i]!.end))
        const cues = repoVideoCues(scenes)
        expect(cues.every((c) => c.t >= 0 && c.t < duration)).toBe(true)
      }
    }
    expect(people[0]!.login).toBe('developer-106')
    expect(creditNote(many)).toContain('partial list')
  })

  it('omits unavailable metrics instead of turning them into zeros, but keeps known zero values', () => {
    const empty = {
      ...stats,
      totals: {
        ...stats.totals, commits: unavailable(0), pullRequestsMerged: unavailable(0),
        issuesClosed: unavailable(0), releases: unavailable(0), contributors: unavailable(0),
      },
      activity: { ...stats.activity, months: unavailable([]) },
      languages: unavailable([]),
      people: { ...stats.people, contributors: unavailable([]) },
      copilot: noCopilot,
    }
    expect(planRepoVideo(empty, 'recap', 'square').scenes.map((s) => s.kind)).toEqual(['intro', 'outro'])
    expect(creditNote(empty)).toContain('unavailable')
    expect(repoVideoMetrics({ ...empty, totals: { ...empty.totals, commits: exact(0) } })).toEqual([{ label: 'Commits', stat: exact(0) }])
  })

  it('gives GitHub Copilot a recap chapter and a named credit only when it helped', () => {
    const recap = planRepoVideo(stats, 'recap', 'landscape').scenes.map((s) => s.kind)
    expect(recap.indexOf('copilot')).toBe(recap.indexOf('languages') + 1)
    expect(planRepoVideo(stats, 'thanks', 'landscape').scenes.some((s) => s.kind === 'copilot')).toBe(false)
    const names = creditPeople(stats).map(creditName)
    expect(names).toContain('GitHub Copilot')
    expect(names.filter((n) => n !== 'GitHub Copilot').every((n) => n.startsWith('@'))).toBe(true)

    const quiet = {
      ...stats,
      copilot: noCopilot,
      people: { ...stats.people, contributors: { ...stats.people.contributors, value: stats.people.contributors.value.filter((c) => c.kind !== 'copilot') } },
    }
    expect(planRepoVideo(quiet, 'recap', 'landscape').scenes.some((s) => s.kind === 'copilot')).toBe(false)
    expect(creditPeople(quiet).map(creditName)).not.toContain('GitHub Copilot')
  })

  it('keeps all-time and weekly-estimated credits explicit rather than attributing them exactly to this year', () => {
    expect(creditNote({ ...stats, people: { ...stats.people, scope: 'all-time' } })).toContain('not limited to 2024')
    expect(creditNote(stats)).toContain('dates estimated from weeks')
  })

  it('uses the same scene plan for playable projects, with distinct seeds for the two cuts', () => {
    const main = buildRepoVideoProject(stats, { aspect: 'vertical', kind: 'recap' })
    const thanks = buildRepoVideoProject(stats, { aspect: 'landscape', kind: 'thanks' })
    expect(main.scenes).toEqual(planRepoVideo(stats, 'recap', 'vertical').scenes)
    expect(main.size).toEqual({ width: 1080, height: 1920 })
    expect(thanks.size).toEqual({ width: 1920, height: 1080 })
    expect(main.seed).not.toBe(thanks.seed)
  })

  it('gives a fuller credits page more reading time and keeps cues aligned', () => {
    const makePeople = (count: number) => Array.from({ length: count }, (_, i) => ({
      login: `developer-${i}`, avatarUrl: null, url: 'https://github.com', commits: i, firstTime: false,
    }))
    const withPeople = (count: number) => ({ ...stats, people: { ...stats.people, contributors: exact(makePeople(count)) } })
    const sparse = planRepoVideo(withPeople(1), 'thanks', 'landscape')
    const full = planRepoVideo(withPeople(12), 'thanks', 'landscape')
    const creditDuration = (plan: typeof full) => {
      const scene = plan.scenes.find((s) => s.kind === 'credits')!
      return scene.end - scene.start
    }
    expect(creditDuration(full)).toBeGreaterThan(creditDuration(sparse))
    expect(buildRepoVideoProject(withPeople(12), { aspect: 'landscape', kind: 'thanks' }).scenes).toEqual(full.scenes)
    expect(repoVideoCues(full.scenes).every((cue) => cue.t >= 0 && cue.t < full.duration)).toBe(true)
  })
})
