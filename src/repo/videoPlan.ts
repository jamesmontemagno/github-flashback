import { formatInt, plural } from '../app/fmt.ts'
import type { VideoAspectId } from '../render/types.ts'
import { hashSeed } from '../util/rng.ts'
import type { MusicStyleId } from '../video/audio/styles.ts'
import { LATCH_AT, VIDEO_FPS, type AudioCue, type VideoScene } from '../video/types.ts'
import { byContributorCommits, COPILOT_NAME, hasCopilot } from './compute.ts'
import { isKnown, statText } from './copy.ts'
import { pulseHighlight, repoHighlight, shippingHighlight, standout, type RepoHighlight } from './highlights.ts'
import type { Contributor, RepoStat, RepoStats } from './types.ts'

export type RepoVideoKind = 'recap' | 'thanks'
interface RankedContributor extends Contributor { rank: number }
type SceneData =
  | { kind: 'intro' | 'copilot' }
  | { kind: 'totals' | 'rhythm' | 'languages'; fact: RepoHighlight }
  | { kind: 'spotlight'; fact: NonNullable<ReturnType<typeof standout>> }
  | { kind: 'credits'; people: RankedContributor[]; page: number; pages: number; slots: number }
  | { kind: 'outro'; people: Contributor[]; total: string | null }
export type RepoVideoScene = VideoScene & SceneData

export const creditColumns = (aspect: VideoAspectId): number => aspect === 'landscape' ? 3 : aspect === 'square' ? 2 : 1
const PAGE_SIZE: Record<VideoAspectId, number> = { vertical: 8, square: 8, landscape: 12 }
export const FINALE_CHORD_AT = 1.4

export const REPO_MUSIC_STYLES: Readonly<Record<RepoVideoKind, readonly MusicStyleId[]>> = {
  recap: ['city-drive', 'daily-driver', 'the-pioneer', 'polyglot', 'the-closer'],
  thanks: ['victory-lap', 'the-pioneer', 'weekend-warrior'],
}

/** Seeded, not random: preview, studio, and export must all hear the same song for a repo and year. */
export function repoMusicStyle({ repo, year }: Pick<RepoStats, 'repo' | 'year'>, kind: RepoVideoKind): MusicStyleId {
  const pick = (k: RepoVideoKind) => hashSeed(`repo-music:${repo.fullName.toLowerCase()}:${year}:${k}`)
  const thanks = REPO_MUSIC_STYLES.thanks[pick('thanks') % REPO_MUSIC_STYLES.thanks.length]!
  if (kind === 'thanks') return thanks
  // The pools share The Pioneer, so step past the thank-you pick to keep the two cuts sounding different.
  const pool = REPO_MUSIC_STYLES.recap
  const i = pick('recap') % pool.length
  return pool[i] === thanks ? pool[(i + 1) % pool.length]! : pool[i]!
}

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

const byCreditName = (a: Contributor, b: Contributor): number =>
  creditName(a).replace(/^@/, '').localeCompare(creditName(b).replace(/^@/, ''), 'en', { sensitivity: 'base' })

export function creditPeople(stats: RepoStats, compare = byCreditName): Contributor[] {
  return isKnown(stats.people.contributors)
    ? [...stats.people.contributors.value].sort(compare)
    : []
}

export function rankedCredits(stats: RepoStats): RankedContributor[] {
  const people = creditPeople(stats, byContributorCommits)
  let rank = 0
  return people.map((p, i) => {
    if (i === 0 || p.commits !== people[i - 1]!.commits) rank = i + 1
    return { ...p, rank }
  })
}

/** Prefer the report's qualified year total; a lifetime or incomplete roster is only a count of identified profiles. */
function contributorTotal(stats: RepoStats, identified: number): string | null {
  const total = stats.totals.contributors
  if (stats.people.scope === 'year' && isKnown(total)) return `${statText(total)} ${plural(total.value, 'contributor')} in total`
  if (!identified) return null
  return `${formatInt(identified)} identified ${stats.people.scope === 'all-time' ? 'all-time ' : ''}${plural(identified, 'contributor')}`
}

/** Keep the opening download bounded, but use as many real faces as the remaining budget permits. */
export function collectPortraits(named: Contributor[], rest: Contributor[]): Contributor[] {
  const withAvatar = (p: Contributor) => p.kind !== 'copilot' && !!p.avatarUrl
  const first = named.filter(withAvatar), candidates = rest.filter(withAvatar)
  const slots = Math.min(candidates.length, Math.max(0, 64 - first.length))
  return [...first, ...Array.from({ length: slots }, (_, i) => candidates[Math.floor(i * candidates.length / slots)]!)]
}

export function creditNote({ people, year }: RepoStats): string {
  if (!isKnown(people.contributors)) return 'Contributor names unavailable; thank you to everyone who helped'
  if (people.contributors.value.length === 0) return 'No named contributor profiles available in this report'
  if (people.scope === 'all-time') return `All-time contributor credits${people.truncated ? ' (partial list)' : ''}; not limited to ${year}`
  if (people.contributors.provenance === 'estimated') return `${year} contributor history; dates estimated from weeks${people.truncated ? ' (partial list)' : ''}`
  if (people.truncated || people.contributors.provenance === 'sampled') return `${year} identified contributors (partial list)`
  return `${year} contributors`
}

export function planRepoVideo(stats: RepoStats, kind: RepoVideoKind, aspect: VideoAspectId) {
  const scenes: RepoVideoScene[] = []
  let frame = 0
  const add = (data: SceneData, title: string, seconds: number) => {
    const start = frame / VIDEO_FPS
    frame += Math.round(seconds * VIDEO_FPS)
    const scene: RepoVideoScene = { ...data, id: data.kind === 'credits' ? `credits-${data.page}` : data.kind, title, start, end: frame / VIDEO_FPS }
    if ('fact' in scene) scene.alt = `${title}: ${scene.fact.value} ${scene.fact.label}. ${scene.fact.detail}`.trim()
    if (scene.kind === 'outro' && scene.total) scene.alt = `${scene.total}. ${title}.`
    scenes.push(scene)
  }
  add({ kind: 'intro' }, `${stats.repo.fullName} · ${stats.year} Flashback`, 3)
  if (kind === 'recap') {
    const ship = shippingHighlight(stats), pulse = pulseHighlight(stats), star = standout(stats), stack = repoHighlight(stats, 'stack')
    if (ship) add({ kind: 'totals', fact: ship }, 'The shipping ledger', 6)
    if (pulse) add({ kind: 'rhythm', fact: pulse }, 'The commit pulse', 5)
    if (star) add({ kind: 'spotlight', fact: star }, 'In the spotlight', 5)
    if (stack) add({ kind: 'languages', fact: stack }, 'The language mix', 4.5)
    if (hasCopilot(stats)) add({ kind: 'copilot' }, 'Built with Copilot', 4.5)
  }
  const people = rankedCredits(stats)
  const size = PAGE_SIZE[aspect]
  const pages = Math.min(2, Math.ceil(people.length / size))
  const named = Math.min(people.length, pages * size)
  // Split the named people evenly so both pages carry the same number of equally sized cards.
  const slots = pages ? Math.ceil(named / pages) : 0
  for (let page = 0; page < pages; page++) {
    const pagePeople = people.slice(page * slots, Math.min(named, (page + 1) * slots))
    add({ kind: 'credits', people: pagePeople, page, pages, slots }, `Contributors by commits · ${page + 1} of ${pages}`, 4 + 2 * pagePeople.length / size)
  }
  // Only the photo download budget is split. Everyone gets a spot in the finale, with initials as a fallback.
  const portraits = collectPortraits(people.slice(0, named), people.slice(named))
  const total = contributorTotal(stats, people.length)
  // Leave one video frame for the final AAC packet so even the muxed file stays within the cut's ceiling.
  add({ kind: 'outro', people, total }, 'Thank you to all contributors', people.length > named ? 5 - 1 / VIDEO_FPS : 3.5)
  return { scenes, duration: frame / VIDEO_FPS, portraits }
}

export function repoVideoCues(scenes: RepoVideoScene[]): AudioCue[] {
  const cues: AudioCue[] = []
  for (const scene of scenes) {
    if (scene.kind !== 'intro') cues.push({ t: scene.start - 0.08, kind: 'whoosh', duration: 0.46, intensity: 0.34 })
    if (scene.kind === 'intro') {
      cues.push({ t: scene.start + LATCH_AT, kind: 'shutter', intensity: 0.9 }, { t: scene.start + 1.76, kind: 'chime', intensity: 0.52 })
    } else if (scene.kind === 'credits') {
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
    if (scene.kind === 'outro') cues.push({ t: scene.start + FINALE_CHORD_AT, kind: 'finale', intensity: 0.9 })
  }
  return cues.sort((a, b) => a.t - b.t)
}
