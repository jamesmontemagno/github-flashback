/**
 * Phase 2 media harness (years + boost cards and video scenes).
 *   ?view=cards|scenes                          (default cards)
 * cards:
 *   ?kind=years,boost  ?size=all|landscape,...  ?theme=dark,light|all  ?data=heavy|boost|boost-long|…  ?scale=0.5
 * scenes:
 *   ?scene=years,boost  ?aspect=vertical,square,landscape  ?times=0.6,1.5,peak,end  ?data=heavy|boost|…  ?scale=0.4
 *   `times` are seconds into the scene; `peak` is the reduced-motion slide moment (0.8 of the scene), `end` the last frame.
 * `data` is any edge dataset name (src/cards/edgeDatasets.ts) or a sample variant (heavy, light, no-copilot, boost).
 * Sets window.__mediaReady = true when finished.
 */
import { type ImageSizeId, type ThemeId, imageSizes } from '../src/render/index.ts'
import type { VideoAspectId } from '../src/render/types.ts'
import { cardKinds, getCard } from '../src/cards/registry.ts'
import { renderCard } from '../src/cards/render.ts'
import { edgeDataset, edgeDatasetNames } from '../src/cards/edgeDatasets.ts'
import { sampleStats } from '../src/stats/sample.ts'
import type { CardKind } from '../src/cards/types.ts'
import type { WrappedStats } from '../src/stats/types.ts'
import { buildVideoProject } from '../src/video/timeline/index.ts'

const q = new URLSearchParams(location.search)
const root = document.getElementById('root') as HTMLElement
const status = document.getElementById('status') as HTMLElement
const w = window as unknown as Record<string, unknown>

const list = (key: string, fallback: string[]): string[] => {
  const v = q.get(key)
  return v && v !== 'all' ? v.split(',').filter(Boolean) : fallback
}

function dataset(name: string): WrappedStats {
  if ((edgeDatasetNames as readonly string[]).includes(name)) return edgeDataset(name as (typeof edgeDatasetNames)[number])
  if (name === 'long-name') {
    const s = structuredClone(edgeDataset('boost-long')) as WrappedStats
    s.profile.name = 'Bartholomew Maximilian Featherstonehaugh-Smythe III'
    s.username = 'a-very-long-github-username-here'
    s.languages[0]!.name = 'Objective-C++ with Extremely Long Name'
    return s
  }
  return sampleStats(name as 'heavy' | 'light' | 'no-copilot' | 'boost')
}

function figure(caption: string, canvas: HTMLCanvasElement, cssW: number, cssH: number): void {
  const fig = document.createElement('figure')
  const cap = document.createElement('figcaption')
  cap.textContent = caption
  canvas.style.width = `${cssW}px`
  canvas.style.height = `${cssH}px`
  fig.append(cap, canvas)
  root.appendChild(fig)
}

async function cards(): Promise<string> {
  const stats = dataset(q.get('data') ?? 'heavy')
  const kinds = list('kind', ['years', 'boost']) as CardKind[]
  const sizes = list('size', ['landscape', 'square', 'portrait', 'story']) as ImageSizeId[]
  const themes = list('theme', ['dark']) as ThemeId[]
  const scale = Number(q.get('scale') ?? 0.5)
  let n = 0
  for (const kind of kinds.filter((k) => cardKinds.includes(k))) {
    const available = getCard(kind).available?.(stats) ?? true
    for (const size of sizes) {
      for (const theme of themes) {
        const card = await renderCard({ kind, size, theme, stats, scale, dom: true })
        const canvas = card.canvas as HTMLCanvasElement
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', card.alt)
        figure(`${kind} · ${size} · ${theme} · ${available ? 'available' : 'UNAVAILABLE'}`, canvas, imageSizes[size].width * scale, imageSizes[size].height * scale)
        n++
      }
    }
  }
  return `${n} cards · ${q.get('data') ?? 'heavy'}`
}

async function scenes(): Promise<string> {
  const stats = dataset(q.get('data') ?? 'heavy')
  const ids = list('scene', ['years', 'boost'])
  const aspects = list('aspect', ['vertical', 'square', 'landscape']) as VideoAspectId[]
  const times = list('times', ['0.6', '1.5', 'peak'])
  const scale = Number(q.get('scale') ?? 0.4)
  const lines: string[] = []
  for (const aspect of aspects) {
    const project = buildVideoProject(stats, { aspect })
    await project.preload()
    lines.push(`${aspect}: ${project.duration.toFixed(2)}s · ${project.scenes.map((s) => s.id).join(' ')}`)
    for (const id of ids) {
      const sc = project.scenes.find((s) => s.id === id)
      if (!sc) {
        lines.push(`  ${id}: (not in this video)`)
        continue
      }
      for (const token of times) {
        const dur = sc.end - sc.start
        const dt = token === 'peak' ? dur * 0.8 : token === 'end' ? dur - 0.05 : Number(token)
        const canvas = document.createElement('canvas')
        canvas.width = project.size.width
        canvas.height = project.size.height
        project.renderFrame(canvas.getContext('2d')!, sc.start + dt)
        canvas.dataset.scene = id
        canvas.dataset.aspect = aspect
        canvas.dataset.t = token
        figure(`${id} · ${aspect} · +${dt.toFixed(2)}s (abs ${(sc.start + dt).toFixed(2)}s)`, canvas, project.size.width * scale, project.size.height * scale)
      }
    }
  }
  return lines.join('\n')
}

async function main(): Promise<void> {
  status.textContent = q.get('view') === 'scenes' ? await scenes() : await cards()
  w.__mediaReady = true
}

main().catch((err) => {
  status.textContent = `ERROR ${err instanceof Error ? err.stack : String(err)}`
  w.__mediaError = String(err)
  w.__mediaReady = true
})
