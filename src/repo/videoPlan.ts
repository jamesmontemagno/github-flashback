import type { VideoAspectId } from '../render/types.ts'
import type { AudioCue, VideoScene } from '../video/types.ts'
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
  const add = (data: SceneData, title: string, seconds: number) => {
    const end = Math.round((at + seconds) * 1000) / 1000
    scenes.push({ ...data, id: data.kind === 'credits' ? `credits-${data.page}` : data.kind, title, start: at, end })
    at = end
  }
  add({ kind: 'intro' }, kind === 'thanks' ? 'For the contributors' : 'The repository year', 4.2)
  if (kind === 'recap') {
    if (repoVideoMetrics(stats).length > 0) add({ kind: 'totals' }, 'What we built', 6.6)
    if (isKnown(stats.activity.months) && stats.activity.months.value.some((n) => n > 0)) add({ kind: 'rhythm' }, 'The busiest month', 5.8)
    if (isKnown(stats.languages) && stats.languages.value.length > 0) add({ kind: 'languages' }, 'The language mix', 5.8)
    if (hasCopilot(stats)) add({ kind: 'copilot' }, 'Built with Copilot', 5.8)
  }
  const people = creditPeople(stats)
  const size = PAGE_SIZE[aspect]
  const pages = Math.ceil(people.length / size)
  for (let page = 0; page < pages; page++) {
    add({ kind: 'credits', people: people.slice(page * size, (page + 1) * size), page, pages }, `Contributor thanks ${page + 1} of ${pages}`, 6)
  }
  add({ kind: 'outro' }, 'Built together', 4.4)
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
