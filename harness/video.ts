/** Harness for the video timeline: Playwright drives `window.__video`. */
import { edgeDataset } from '../src/cards/edgeDatasets.ts'
import { sampleStats } from '../src/stats/sample.ts'
import type { WrappedStats } from '../src/stats/types.ts'
import { buildVideoProject } from '../src/video/timeline/index.ts'
import type { VideoProject } from '../src/video/types.ts'
import type { VideoAspectId } from '../src/render/types.ts'

type Kind = 'heavy' | 'light' | 'no-copilot' | 'zero' | 'zero-legacy' | 'huge' | 'long'

function statsFor(kind: Kind): WrappedStats {
  if (kind === 'heavy' || kind === 'light' || kind === 'no-copilot') return sampleStats(kind)
  if (kind === 'zero') return edgeDataset('zero')
  const s = structuredClone(sampleStats('heavy')) as WrappedStats
  if (kind === 'zero-legacy') {
    s.calendar.days = s.calendar.days.map((d) => ({ ...d, count: 0, level: 0 as const }))
    s.calendar.total = 0
    s.calendar.activeDays = 0
    s.calendar.busiestDay = null
    s.calendar.busiestMonth = null
    s.calendar.busiestWeekday = null
    s.calendar.byMonth = s.calendar.byMonth.map(() => 0)
    s.calendar.byWeekday = s.calendar.byWeekday.map(() => 0)
    s.calendar.longestStreak = { days: 0, start: null, end: null }
    s.calendar.currentStreak = { days: 0, start: null, end: null }
    s.timing.hourly = s.timing.hourly.map(() => 0)
    s.timing.sampleSize = 0
    s.timing.chronotype = 'unknown'
    for (const k of ['contributions', 'commits', 'pullRequests', 'pullRequestsMerged', 'issuesOpened', 'issuesClosed', 'reviews', 'commentedThreads'] as const) s.totals[k].value = 0
    s.languages = []
    s.topRepos = []
    s.collaborators = []
    s.prs.fastestMerge = null
    s.prs.longestLived = null
    s.prs.hottestThread = null
    s.commitText.topWord = null
    s.commitText.emoji = []
    s.totals.mergeRate.value = null
    s.copilot.detected = false
    s.profile.avatarUrl = ''
  } else if (kind === 'huge') {
    s.totals.contributions.value = 1234567
    s.totals.commits.value = 987654
    s.totals.pullRequests.value = 123456
    s.totals.reviews.value = 222222
    s.calendar.longestStreak.days = 365
    if (s.calendar.busiestDay) s.calendar.busiestDay.count = 99999
    s.profile.avatarUrl = ''
  } else {
    s.username = 'a-very-long-username-that-keeps-going-and-going'
    s.archetype.title = 'The Extraordinarily Persistent Midnight Refactoring Wizard 🧙‍♂️'
    s.topRepos[0].fullName = 'some-really-long-organization-name/an-extremely-long-repository-name-for-testing'
    s.languages[0].name = 'Objective-C++ with extras and more'
  }
  return s
}

let project: VideoProject | null = null
const canvas = document.getElementById('c') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

async function setup(kind: Kind, aspect: VideoAspectId): Promise<{ duration: number; scenes: VideoProject['scenes'] }> {
  project = buildVideoProject(statsFor(kind), { aspect })
  canvas.width = project.size.width
  canvas.height = project.size.height
  await project.preload()
  return { duration: project.duration, scenes: project.scenes }
}

function renderAt(t: number): void {
  project!.renderFrame(ctx, t)
}

function hashAt(t: number): string {
  renderAt(t)
  const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let h = 2166136261
  for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619)
  return String(h >>> 0)
}

function perf(frames: number): { avgMs: number; maxMs: number } {
  let total = 0
  let max = 0
  for (let i = 0; i < frames; i++) {
    const t = (i / frames) * project!.duration
    const a = performance.now()
    project!.renderFrame(ctx, t)
    ctx.getImageData(0, 0, 1, 1)
    const d = performance.now() - a
    total += d
    max = Math.max(max, d)
  }
  return { avgMs: total / frames, maxMs: max }
}

/** Contact sheet of frames at `times`, scaled to `cell` px on the long side. */
function sheet(times: number[], cols: number, cell: number): string {
  const w = project!.size.width
  const h = project!.size.height
  const k = cell / Math.max(w, h)
  const cw = Math.round(w * k)
  const ch = Math.round(h * k)
  const rows = Math.ceil(times.length / cols)
  const out = document.createElement('canvas')
  out.width = cols * cw + (cols + 1) * 6
  out.height = rows * ch + (rows + 1) * 6
  const o = out.getContext('2d')!
  o.fillStyle = '#000'
  o.fillRect(0, 0, out.width, out.height)
  times.forEach((t, i) => {
    renderAt(t)
    o.drawImage(canvas, 6 + (i % cols) * (cw + 6), 6 + Math.floor(i / cols) * (ch + 6), cw, ch)
  })
  return out.toDataURL('image/png')
}

function frame(t: number): string {
  renderAt(t)
  return canvas.toDataURL('image/png')
}

;(window as unknown as Record<string, unknown>).__video = { setup, renderAt, hashAt, perf, sheet, frame }
document.getElementById('status')!.textContent = 'ready'
;(window as unknown as Record<string, unknown>).__videoReady = true
