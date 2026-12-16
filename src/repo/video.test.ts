import { describe, expect, it } from 'vitest'
import type { VideoAspectId } from '../render/types.ts'
import { demoRepoStats } from './demo.ts'
import { contributorCredits, creditName } from './credits.ts'
import { collectPortraits, creditNote, planRepoVideo, REPO_MUSIC_STYLES, repoMusicStyle, repoVideoCues, repoVideoMetrics, type RepoVideoKind } from './videoPlan.ts'
import { buildRepoVideoProject } from './video.ts'
import { atLeast, exact, sampled, unavailable } from './stat.ts'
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
    for (const cut of [recap, thanks]) expect(cut.scenes[0]).toMatchObject({ kind: 'intro', title: 'octocat/Hello-World · 2024 Flashback' })
    expect(recap.scenes.map((s) => s.kind)).toEqual(expect.arrayContaining(['totals', 'rhythm', 'languages', 'stars', 'credits']))
    expect(recap.scenes.find((s) => s.kind === 'stars')?.alt).toMatch(/2024 stars gained: [\d,]+ through .*Stars since creation: [\d,]+ through/)
    expect(thanks.scenes.every((s) => ['intro', 'credits', 'outro'].includes(s.kind))).toBe(true)
    expect(recap.scenes.find((s) => s.kind === 'spotlight')).toMatchObject({ fact: { label: 'first-time contributors', art: 'crew' } })
    expect(thanks.duration).toBeLessThan(recap.duration)
    expect(recap.scenes.at(-2)?.kind).toBe('credits')
    expect(recap.scenes.at(-1)?.kind).toBe('outro')
  })

  it('labels a missing lifetime series and skips the scene when neither range is available', () => {
    const partial = { ...stats, starHistory: { year: stats.starHistory!.year, lifetime: null } }
    expect(planRepoVideo(partial, 'recap', 'landscape').scenes.find((s) => s.kind === 'stars')?.alt)
      .toContain('Stars since creation: history unavailable.')
    const missing = { ...stats, starHistory: { year: null, lifetime: null } }
    expect(planRepoVideo(missing, 'recap', 'landscape').scenes.some((s) => s.kind === 'stars')).toBe(false)
  })

  it('matches the spotlight photo to the available fact without attributing unknown newcomers', () => {
    const totals = { ...stats.totals, newContributors: unavailable(0), starsGained: atLeast(120) }
    const spotlight = () => planRepoVideo({ ...stats, totals }, 'recap', 'square').scenes.find((s) => s.kind === 'spotlight')
    expect(spotlight()).toMatchObject({ fact: { art: 'spotlight', value: '120+' }, alt: expect.stringContaining('120+ stars gained') })
    totals.starsGained = unavailable(0)
    expect(spotlight()).toMatchObject({ fact: { art: 'pace', label: 'median time to merge' } })
  })

  it('shows every identified profile once in the finale, including everyone from the ranked pages', () => {
    for (const aspect of ['vertical', 'square', 'landscape'] satisfies VideoAspectId[]) {
      const capacity = aspect === 'landscape' ? 24 : 16
      for (const count of [0, 1, capacity, capacity + 1, 490]) {
        const people = Array.from({ length: count }, (_, i) => ({
          login: `contributor-with-a-long-public-login-${String(i).padStart(3, '0')}`, avatarUrl: null, url: '', commits: i + 1, firstTime: false,
        }))
        const many = { ...stats, totals: { ...stats.totals, contributors: exact(count) }, people: { ...stats.people, contributors: exact(people) } }
        for (const kind of ['recap', 'thanks'] satisfies RepoVideoKind[]) {
          const { scenes, duration } = planRepoVideo(many, kind, aspect)
          const pages = scenes.filter((s) => s.kind === 'credits')
          expect(pages.length).toBeLessThanOrEqual(2)
          const named = pages.flatMap((s) => s.people)
          expect(named.length).toBe(Math.min(capacity, count))
          const end = scenes.at(-1)
          expect(end?.kind).toBe('outro')
          const bubbles = end?.kind === 'outro' ? end.people : []
          expect(bubbles.map((p) => p.login)).toEqual(people.map((p) => p.login).reverse())
          expect(bubbles.slice(0, named.length)).toEqual(named)
          expect(end).toMatchObject({ total: `${count} contributor${count === 1 ? '' : 's'} in total` })
          expect(duration).toBeLessThanOrEqual(kind === 'thanks' ? 20 : 45)
          expect(scenes[0]!.start).toBe(0)
          expect(end!.end).toBe(duration)
          scenes.slice(1).forEach((scene, i) => expect(scene.start).toBe(scenes[i]!.end))
          expect(repoVideoCues(scenes).every((c) => c.t >= 0 && c.t < duration)).toBe(true)
        }
      }
    }
  })

  it('splits named credits evenly across both pages and always ends by thanking all contributors', () => {
    for (const [aspect, count, split] of [['vertical', 10, [5, 5]], ['vertical', 16, [8, 8]], ['square', 13, [7, 6]], ['landscape', 14, [7, 7]], ['landscape', 30, [12, 12]]] as const) {
      const people = Array.from({ length: count }, (_, i) => ({ login: `p-${i}`, avatarUrl: null, url: '', commits: 100 - i, firstTime: false }))
      const many = { ...stats, people: { ...stats.people, contributors: exact(people) } }
      const { scenes } = planRepoVideo(many, 'thanks', aspect)
      const pages = scenes.filter((s) => s.kind === 'credits')
      expect(pages.map((s) => s.people.length)).toEqual(split)
      expect(pages.every((s) => s.slots === split[0])).toBe(true)
      expect(scenes.at(-1)).toMatchObject({ kind: 'outro', title: 'Thank you to all contributors' })
    }
  })

  it('shares ranks across a page boundary when the commit counts are exact', () => {
    const people = Array.from({ length: 18 }, (_, i) => ({
      login: `member-${String(i).padStart(2, '0')}`, avatarUrl: null, url: '', commits: i === 8 ? 13 : 20 - i, firstTime: false,
    })).reverse()
    const report = { ...stats, people: { ...stats.people, contributors: exact(people) } }
    const { scenes } = planRepoVideo(report, 'thanks', 'vertical')
    const [first, second] = scenes.filter((s) => s.kind === 'credits')
    expect(first!.heading).toBe('Contributors by commits')
    expect(first!.people.at(-1)).toMatchObject({ login: 'member-07', rank: 8 })
    expect(second!.people.slice(0, 2)).toMatchObject([{ login: 'member-08', rank: 8 }, { login: 'member-09', rank: 10 }])
  })

  it('shuffles unranked credits once per report across both cuts and the Crew card', () => {
    const people = ['zora', 'alex', 'bob', 'claire', 'dev', 'eve', 'felix', 'george']
      .map((login, i) => ({ login, avatarUrl: null, url: '', commits: 10 - i, firstTime: false }))
    const partial = { ...stats, totals: { ...stats.totals, contributors: atLeast(30) }, people: { ...stats.people, contributors: sampled(people), truncated: false } }
    const credits = contributorCredits(partial)
    expect(credits.map((p) => p.login).sort()).toEqual(people.map((p) => p.login).sort())
    expect(credits.map((p) => p.login)).not.toEqual(people.map((p) => p.login).sort())
    expect(credits).not.toEqual(people)
    expect(contributorCredits({ ...partial, generatedAt: '2025-01-03T00:00:00Z' })).not.toEqual(credits)
    expect(contributorCredits(partial, 'crew')).toEqual(credits)
    for (const kind of ['recap', 'thanks'] as const) {
      const { scenes } = planRepoVideo(partial, kind, 'vertical')
      const page = scenes.find((s) => s.kind === 'credits')!
      expect(page.title).toBe('Contributors · 1 of 1')
      expect(page.people).toEqual(credits)
      expect(page.people.every((p) => p.rank === undefined)).toBe(true)
      expect(scenes.at(-1)).toMatchObject({
        total: '30+ contributors in total',
        alt: '30+ contributors in total. Thank you to all contributors.',
        people: page.people,
      })
    }
    expect(creditNote(partial)).toContain('partial list')
    expect(people[0]!.login).toBe('zora')
  })

  it('features frequent contributors more often without reserving named spots or repeating anyone', () => {
    const crew = Array.from({ length: 100 }, (_, i) => ({
      login: `dev-${i}`, avatarUrl: null, url: '', commits: i === 0 ? 100 : 1, firstTime: false,
    }))
    const people = { ...stats.people, contributors: sampled(crew), truncated: true }
    const featured = new Map<string, number>()
    for (let i = 0; i < 200; i++) {
      const generatedAt = new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString()
      const cut = planRepoVideo({ ...stats, people, generatedAt }, 'thanks', 'vertical')
      const named = cut.scenes.flatMap((s) => s.kind === 'credits' ? s.people : [])
      expect(new Set(named.map((p) => p.login)).size).toBe(16)
      for (const { login } of named) featured.set(login, (featured.get(login) ?? 0) + 1)
    }
    expect(featured.size).toBe(crew.length)
    expect(featured.get('dev-0')).toBeGreaterThan(100)
    expect(featured.get('dev-0')).toBeLessThan(200)
    expect(featured.get('dev-0')).toBeGreaterThan(Math.max(...crew.slice(1).map((p) => featured.get(p.login)!)))
  })

  it('does not rank an exact roster when the commit total is only a lower bound', () => {
    const people = { ...stats.people, contributors: exact(stats.people.contributors.value.filter((p) => !p.kind)) }
    const totals = { ...stats.totals, commits: atLeast(500) }
    const credits = contributorCredits({ ...stats, people, totals })
    expect(credits).toHaveLength(people.contributors.value.length)
    expect(credits.every((p) => p.rank === undefined)).toBe(true)
  })

  it('omits unavailable metrics instead of turning them into zeros, but keeps known zero values', () => {
    const empty = {
      ...stats,
      totals: {
        ...stats.totals, commits: unavailable(0), pullRequestsMerged: unavailable(0),
        issuesClosed: unavailable(0), releases: unavailable(0), contributors: unavailable(0),
        newContributors: unavailable(0), starsGained: unavailable(0),
      },
      activity: { ...stats.activity, months: unavailable([]), busiestMonth: unavailable(null), busiestWeek: unavailable(null), streak: unavailable(null) },
      speed: { ...stats.speed, medianMergeHours: unavailable(null), mergedWithinDay: unavailable(null), medianIssueCloseHours: unavailable(null) },
      languages: unavailable([]),
      people: { ...stats.people, contributors: unavailable([]) },
      copilot: noCopilot,
      starHistory: { year: null, lifetime: null },
    }
    expect(planRepoVideo(empty, 'recap', 'square').scenes.map((s) => s.kind)).toEqual(['intro', 'outro'])
    expect(planRepoVideo(empty, 'thanks', 'square').scenes.at(-1)).toMatchObject({ total: null, people: [] })
    expect(creditNote(empty)).toContain('unavailable')
    expect(repoVideoMetrics({ ...empty, totals: { ...empty.totals, commits: exact(0) } })).toEqual([{ label: 'Commits', stat: exact(0) }])
  })

  it('loads named portraits first and spreads the remaining image budget across the closing crowd', () => {
    const people = Array.from({ length: 490 }, (_, i) => ({
      login: `person-${i}`, avatarUrl: `https://avatars.githubusercontent.com/u/${i}`, url: '', firstTime: false, commits: 490 - i,
    }))
    const many = { ...stats, people: { ...stats.people, contributors: exact(people) } }
    const { portraits: chosen, scenes } = planRepoVideo(many, 'recap', 'landscape')
    const named = scenes.flatMap((s) => s.kind === 'credits' ? s.people : [])
    expect(chosen.slice(0, named.length)).toEqual(named)
    expect(chosen).toHaveLength(64)
    expect(new Set(chosen.map((p) => p.login)).size).toBe(chosen.length)
    expect(chosen.at(-1)?.login).toMatch(/^person-4/)
    expect(collectPortraits([], [{ ...people[0]!, avatarUrl: null }])).toEqual([])
  })

  it('gives GitHub Copilot a recap chapter and a named credit only when it helped', () => {
    const recap = planRepoVideo(stats, 'recap', 'landscape').scenes.map((s) => s.kind)
    expect(recap.indexOf('copilot')).toBe(recap.indexOf('languages') + 1)
    expect(planRepoVideo(stats, 'thanks', 'landscape').scenes.some((s) => s.kind === 'copilot')).toBe(false)
    const names = contributorCredits(stats).map(creditName)
    expect(names).toContain('GitHub Copilot')
    expect(names.filter((n) => n !== 'GitHub Copilot').every((n) => n.startsWith('@'))).toBe(true)
    const finale = planRepoVideo(stats, 'thanks', 'landscape').scenes.at(-1)
    expect(finale?.kind === 'outro' && finale.people.map(creditName)).toEqual(names)

    const quiet = {
      ...stats,
      copilot: noCopilot,
      people: { ...stats.people, contributors: { ...stats.people.contributors, value: stats.people.contributors.value.filter((c) => c.kind !== 'copilot') } },
    }
    expect(planRepoVideo(quiet, 'recap', 'landscape').scenes.some((s) => s.kind === 'copilot')).toBe(false)
    expect(contributorCredits(quiet).map(creditName)).not.toContain('GitHub Copilot')
  })

  it('omits legacy all-time names from yearly videos and keeps weekly estimates explicit', () => {
    const lifetime = { ...stats, people: { ...stats.people, scope: 'all-time' as const } }
    const { scenes } = planRepoVideo(lifetime, 'thanks', 'vertical')
    expect(scenes.map((scene) => scene.kind)).toEqual(['intro', 'outro'])
    expect(scenes.at(-1)).toMatchObject({ total: null, people: [] })
    expect(creditNote(lifetime)).toContain('all-time names are left out')
    expect(creditNote(stats)).toContain('dates estimated from weeks')
  })

  it('uses the same scene plan for playable projects, with distinct seeds for the two cuts', () => {
    const main = buildRepoVideoProject(stats, { aspect: 'vertical', kind: 'recap' })
    const thanks = buildRepoVideoProject(stats, { aspect: 'landscape', kind: 'thanks' })
    expect(main.scenes).toEqual(planRepoVideo(stats, 'recap', 'vertical').scenes)
    expect(main.size).toEqual({ width: 1080, height: 1920 })
    expect(thanks.size).toEqual({ width: 1920, height: 1080 })
    expect(main.seed).not.toBe(thanks.seed)
    expect(main.musicStyle).toBe(repoMusicStyle(stats, 'recap'))
    expect(thanks.musicStyle).toBe(repoMusicStyle(stats, 'thanks'))
  })

  it('picks each cut a steady song from its own pool, varying across repositories', () => {
    const named = (fullName: string) => ({ repo: { ...stats.repo, fullName }, year: 2024 })
    const repos = Array.from({ length: 40 }, (_, i) => named(`owner/repo-${i}`))
    for (const kind of ['recap', 'thanks'] as const) {
      const styles = repos.map((r) => repoMusicStyle(r, kind))
      expect(new Set(styles)).toEqual(new Set(REPO_MUSIC_STYLES[kind]))
      expect(repos.map((r) => repoMusicStyle(r, kind))).toEqual(styles)
    }
    for (const r of repos) expect(repoMusicStyle(r, 'recap')).not.toBe(repoMusicStyle(r, 'thanks'))
    expect(repoMusicStyle(named('Owner/Repo'), 'recap')).toBe(repoMusicStyle(named('owner/repo'), 'recap'))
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
