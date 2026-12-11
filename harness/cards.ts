/**
 * Cards harness.
 *   ?kind=summary|...|all   (default all)
 *   ?size=landscape|square|portrait|story|all
 *   ?theme=dark|light|spectrum|mona-purple|high-contrast|vhs|polaroid|sunset
 *   ?data=heavy|light|no-copilot|zero|huge|long|nopic|noname|partial
 *   ?scale=0.4
 *   ?test=blob   -> toBlob/avatar/zip checks, results in window.__testResult
 * Sets window.__cardsReady = true when finished.
 */
import { type ImageSizeId, type ThemeId, imageSizes } from '../src/render/index.ts'
import { cardKinds } from '../src/cards/registry.ts'
import { renderCard } from '../src/cards/render.ts'
import { clearCardAssets } from '../src/cards/assets.ts'
import { buildZip } from '../src/cards/export.ts'
import { sampleStats } from '../src/stats/sample.ts'
import type { CardKind } from '../src/cards/types.ts'
import type { WrappedStats } from '../src/stats/types.ts'

const q = new URLSearchParams(location.search)
const root = document.getElementById('root') as HTMLElement
const status = document.getElementById('status') as HTMLElement
const w = window as unknown as Record<string, unknown>

export function dataset(name: string): WrappedStats {
  const base = sampleStats(name === 'light' ? 'light' : name === 'no-copilot' ? 'no-copilot' : 'heavy')
  switch (name) {
    case 'zero': {
      const days = base.calendar.days.map((d) => ({ ...d, count: 0, level: 0 as const }))
      const none = { days: 0, start: null, end: null }
      const zero = { value: 0, provenance: 'exact' as const }
      return {
        ...base,
        calendar: { ...base.calendar, days, total: 0, activeDays: 0, busiestDay: null, busiestMonth: null, busiestWeekday: null, busiestWeek: null, longestStreak: none, currentStreak: none, quietestStretch: none, byMonth: Array(12).fill(0), byWeekday: Array(7).fill(0) },
        totals: { ...base.totals, contributions: zero, commits: zero, pullRequests: zero, pullRequestsMerged: zero, issuesOpened: zero, reviews: zero, commentedThreads: zero, starsEarned: zero },
        languages: [],
        topRepos: [],
        copilot: { ...base.copilot, detected: false, codingAgentPrs: zero, codingAgentPrsMerged: zero, reviewedByCopilot: zero, coAuthoredCommits: { ...zero, provenance: 'detected' as const }, premium: null },
      } as WrappedStats
    }
    case 'huge': {
      const big = (v: number) => ({ value: v, provenance: 'exact' as const })
      const t = base.totals
      return {
        ...base,
        calendar: { ...base.calendar, total: 123456, activeDays: 365, longestStreak: { ...base.calendar.longestStreak, days: 365 } },
        totals: { ...t, contributions: big(123456), commits: big(98765), pullRequests: big(12345), issuesOpened: big(23456), reviews: big(34567), commentedThreads: big(45678), starsEarned: big(987654) },
        topRepos: base.topRepos.map((r, i) => ({ ...r, activity: 99000 - i * 7000, stars: 123456 })),
      } as WrappedStats
    }
    case 'long':
      return {
        ...base,
        username: 'a-very-long-github-username-here',
        profile: { ...base.profile, login: 'a-very-long-github-username-here', name: 'Bartholomew Maximilian Featherstonehaugh-Smythe III' },
        languages: base.languages.map((l, i) => (i === 0 ? { ...l, name: 'Objective-C++ with Extremely Long Name' } : l)),
        topRepos: base.topRepos.map((r, i) => (i === 0 ? { ...r, fullName: 'some-extremely-long-organization-name/an-unreasonably-long-repository-name-that-keeps-going' } : r)),
      } as WrappedStats
    case 'nopic':
      return { ...base, profile: { ...base.profile, avatarUrl: 'https://invalid.example/none.png' } }
    case 'noname':
      return { ...base, profile: { ...base.profile, name: null } }
    case 'emoji':
      return { ...base, profile: { ...base.profile, name: '🐙 Octo 🚀 Cat' }, topRepos: base.topRepos.map((r, i) => (i === 0 ? { ...r, fullName: 'octo🐙/rocket-🚀-repo' } : r)) } as WrappedStats
    case 'partial':
      return { ...base, isPartialYear: true, through: `${base.year}-08-14` } as WrappedStats
    default:
      return base
  }
}

const sizes = (q.get('size') && q.get('size') !== 'all' ? [q.get('size')] : ['landscape', 'square', 'portrait', 'story']) as ImageSizeId[]
const kinds = (q.get('kind') && q.get('kind') !== 'all' ? [q.get('kind')] : cardKinds) as CardKind[]
const allThemes: ThemeId[] = ['dark', 'light', 'spectrum', 'mona-purple', 'high-contrast', 'vhs', 'polaroid', 'sunset']
const themes = (q.get('theme') === 'all' ? allThemes : [q.get('theme') ?? 'dark']) as ThemeId[]
const theme = themes[0] as ThemeId
const scale = Number(q.get('scale') ?? (kinds.length * sizes.length > 1 ? 0.4 : 1))

async function main(): Promise<void> {
  const stats = dataset(q.get('data') ?? 'heavy')
  if (q.get('test') === 'blob') {
    const res: Record<string, unknown> = {}
    const real = sampleStats('heavy')
    const r1 = await renderCard({ kind: 'trading', size: 'portrait', theme: 'dark', stats: real })
    const b1 = await r1.blob()
    res.avatarBlob = { size: b1.size, type: b1.type }
    clearCardAssets()
    const r2 = await renderCard({ kind: 'trading', size: 'square', theme: 'light', stats: dataset('nopic') })
    const b2 = await r2.blob()
    res.fallbackBlob = { size: b2.size }
    const t0 = performance.now()
    const zip = await buildZip(real, { sizes: ['landscape', 'story'], themes: ['dark', 'light'], kinds: ['summary', 'copilot', 'trading'] })
    res.zip = { size: zip.size, ms: Math.round(performance.now() - t0) }
    w.__zipBlob = zip
    const url = URL.createObjectURL(zip)
    const a = document.createElement('a')
    a.id = 'zip'
    a.href = url
    a.download = 'cards-test.zip'
    a.textContent = 'zip'
    document.body.appendChild(a)
    w.__testResult = res
    status.textContent = JSON.stringify(res)
    w.__cardsReady = true
    return
  }
  if (q.get('test') === 'weights') {
    const rows: string[] = []
    for (const size of sizes) {
      for (const th of themes) {
        for (const kind of kinds) {
          const b = await (await renderCard({ kind, size, theme: th, stats })).blob()
          rows.push(`${size}\t${th}\t${kind}\t${Math.round(b.size / 1024)}KB`)
        }
      }
    }
    w.__weights = rows
    status.textContent = rows.join('\n')
    w.__cardsReady = true
    return
  }
  for (const kind of kinds) {
    for (const size of sizes) {
     for (const theme of themes) {
      const card = await renderCard({ kind, size, theme, stats, scale, dom: true })
      const fig = document.createElement('figure')
      const cap = document.createElement('figcaption')
      cap.textContent = `${kind} · ${size} · ${theme} · ${imageSizes[size].width}x${imageSizes[size].height}`
      const canvas = card.canvas as HTMLCanvasElement
      canvas.style.width = `${imageSizes[size].width * scale}px`
      canvas.style.height = `${imageSizes[size].height * scale}px`
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', card.alt)
      canvas.dataset.kind = kind
      canvas.dataset.size = size
      fig.append(cap, canvas)
      root.appendChild(fig)
     }
    }
  }
  status.textContent = `${kinds.length * sizes.length} cards · ${theme} · ${q.get('data') ?? 'heavy'}`
  w.__cardsReady = true
}

main().catch((err) => {
  status.textContent = `ERROR ${err instanceof Error ? err.stack : String(err)}`
  w.__cardsError = String(err)
  w.__cardsReady = true
})
