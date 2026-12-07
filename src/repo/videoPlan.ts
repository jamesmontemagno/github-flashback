import type { VideoAspectId } from '../render/types.ts'
import type { AudioCue, VideoScene } from '../video/types.ts'
import { readableDuration } from '../video/readingTime.ts'
import { COPILOT_NAME, hasCopilot } from './compute.ts'
import { isKnown } from './copy.ts'
import type { Contributor, RepoStat, RepoStats } from './types.ts'

export type RepoVideoKind = 'recap' | 'thanks'
type SceneData =
  | { kind: 'intro' | 'totals' | 'rhythm' | 'languages' | 'copilot' | 'outro' }
  | { kind: 'credits'; people: Contributor[]; page: number; pages: number }
export type RepoVideoScene = VideoScene & SceneData

export const creditColumns = (aspect: VideoAspectId): number => aspect === 'landscape' ? 3 : aspect === 'square' ? 2 : 1
const PAGE_SIZE: Record<VideoAspectId, number> = { vertical: 8, square: 8, landscape: 12 }

export interface RepoVideoMetric {
  label: string
  stat: RepoStat<number>
}

export function repoVideoMetrics(stats: RepoStats): RepoVideoMetric[] {
  const t = stats.totals
  return [
    { label: 'Commits', stat: t.commits },
    { label: 'PRs merged', stat: t.pullRequestsMerged },
    { label: 'Issues closed', stat: t.issuesClosed },
    { label: 'Releases', stat: t.releases },
    { label: 'Contributors', stat: t.contributors },
  ].filter((m) => isKnown(m.stat))
}

export function repoCopilotMetrics(stats: RepoStats): RepoVideoMetric[] {
  const c = stats.copilot
  return [
    { label: 'Commits with Copilot', stat: c.commits },
    { label: 'Agent PRs opened', stat: c.agentPullRequests },
    { label: 'Agent PRs merged', stat: c.agentPullRequestsMerged },
    { label: 'PRs reviewed by Copilot', stat: c.reviewedPullRequests },
  ].filter((m) => isKnown(m.stat) && m.stat.value > 0)
}

/** How a contributor is named in the credits: `@login`, or "GitHub Copilot". */
export const creditName = (person: Contributor): string => (person.kind === 'copilot' ? COPILOT_NAME : `@${person.login}`)

export function creditPeople(stats: RepoStats): Contributor[] {
  const key = (person: Contributor): string => creditName(person).replace(/^@/, '')
  return isKnown(stats.people.contributors)
    ? [...stats.people.contributors.value].sort((a, b) => key(a).localeCompare(key(b), 'en', { sensitivity: 'base' }))
    : []
}

export function creditNote(stats: RepoStats): string {
  const { people, year } = stats
  if (!isKnown(people.contributors)) return 'Contributor names unavailable; thank you to everyone who helped'
  if (people.contributors.value.length === 0) return 'No named contributor profiles available in this report'
  if (people.scope === 'all-time') return `All-time contributor credits${people.truncated ? ' (partial list)' : ''}; not limited to ${year}`
  if (people.contributors.provenance === 'estimated') return `${year} contributor history; dates estimated from weeks${people.truncated ? ' (partial list)' : ''}`
  if (people.truncated || people.contributors.provenance === 'sampled') return `${year} identified contributors (partial list)`
  return `${year} contributors`
}

export function planRepoVideo(stats: RepoStats, kind: RepoVideoKind, aspect: VideoAspectId) {
  const scenes: RepoVideoScene[] = []
  let at = 0
  const period = stats.isPartialYear ? `${stats.year} through ${stats.through} UTC` : `${stats.year} activity`
  const note = creditNote(stats)
  const add = (data: SceneData, title: string, seconds: number, revealEnd: number, text: string[]) => {
    const end = Math.round((at + readableDuration(seconds, revealEnd, text)) * 1000) / 1000
    scenes.push({ ...data, id: data.kind === 'credits' ? `credits-${data.page}` : data.kind, title, start: at, end })
    at = end
  }
  add({ kind: 'intro' }, kind === 'thanks' ? 'For the contributors' : 'The repository year', 4.2, 1.5, [kind === 'thanks' ? 'For the people behind the project' : 'A year built together', stats.repo.owner, stats.repo.name, String(stats.year), kind === 'thanks' ? 'This one is for you' : 'The code. The progress. The people.', kind === 'thanks' ? note : period])
  if (kind === 'recap') {
    if (repoVideoMetrics(stats).length > 0) add({ kind: 'totals' }, 'What we built', 6.6, 2, ['Look what we built', ...repoVideoMetrics(stats).map((m) => `${m.stat.value} ${m.label}`), `${period} at least estimated or sampled`])
    if (isKnown(stats.activity.months) && stats.activity.months.value.some((n) => n > 0)) add({ kind: 'rhythm' }, 'The busiest month', 5.8, 1.8, ['Every year has its moment', 'Your busiest month for commits', `${period} ${stats.activity.months.provenance === 'exact' ? 'Commits by month' : 'Monthly timing estimated from weekly history'}`])
    if (isKnown(stats.languages) && stats.languages.value.length > 0) add({ kind: 'languages' }, 'The language mix', 5.8, 1.1 + (stats.languages.value.length - 1) * 0.09, ['A little of this. A lot of that.', ...stats.languages.value.map((l) => `${l.name} ${Math.round(l.share * 100)} percent`), 'Current repository language mix; not historical usage'])
    if (hasCopilot(stats)) add({ kind: 'copilot' }, 'Built with Copilot', 5.8, 2, ['Built with GitHub Copilot', ...repoCopilotMetrics(stats).map((m) => `${m.stat.value} ${m.label}`), `${period} Coding agent, co-authored commits and code review`])
  }
  const people = creditPeople(stats)
  const size = PAGE_SIZE[aspect]
  const pages = Math.ceil(people.length / size)
  for (let page = 0; page < pages; page++) {
    const pagePeople = people.slice(page * size, (page + 1) * size)
    add({ kind: 'credits', people: pagePeople, page, pages }, `Contributor thanks ${page + 1} of ${pages}`, 6, 0.7 + (pagePeople.length - 1) * 0.07, ['Thank you, contributors', `Alphabetical not ranked ${page + 1} of ${pages}`, ...pagePeople.map(creditName), note])
  }
  add({ kind: 'outro' }, 'Built together', 4.4, 1.5, [stats.repo.fullName, 'Built together. Thank you. Every idea. Every review. Every commit.', note])
  return { scenes, duration: at }
}

export function repoVideoCues(scenes: RepoVideoScene[]): AudioCue[] {
  const cues: AudioCue[] = []
  for (const scene of scenes) {
    cues.push({ t: Math.max(0, scene.start - 0.1), kind: 'whoosh', intensity: 0.5 })
    if (scene.kind === 'credits') {
      scene.people.forEach((_, i) => cues.push({ t: scene.start + 0.2 + i * 0.07, kind: 'pop', intensity: 0.35 }))
    } else if (scene.kind === 'totals') {
      for (let i = 0; i < 8; i++) cues.push({ t: scene.start + 0.4 + i * 0.18, kind: 'tick', intensity: 0.35 + i * 0.05 })
      cues.push({ t: scene.start + 2, kind: 'hit', intensity: 0.8 })
    } else if (scene.kind === 'copilot') {
      cues.push({ t: scene.start + 0.5, kind: 'chime', intensity: 0.6 })
      cues.push({ t: scene.start + 1.3, kind: 'hit', intensity: 0.7 })
    } else {
      cues.push({ t: scene.start + 0.7, kind: 'chime', intensity: 0.65 })
    }
    if (scene.kind === 'outro') cues.push({ t: scene.start + 1.4, kind: 'finale', intensity: 0.9 })
  }
  return cues.sort((a, b) => a.t - b.t)
}
