/** QA harness: ?data=<edge dataset>&size=<size>&theme=<theme>&scale=0.4 -> 3x3 grid of all nine cards + text issue report. */
import { type ImageSizeId, type ThemeId, imageSizes } from '../src/render/index.ts'
import { cardKinds } from '../src/cards/registry.ts'
import { renderCard } from '../src/cards/render.ts'
import { type EdgeDatasetName, edgeDataset } from '../src/cards/edgeDatasets.ts'

interface Issue {
  card: string
  kind: string
  text: string
  detail: string
}
interface Box {
  text: string
  l: number
  r: number
  t: number
  b: number
  alpha: number
}

const q = new URLSearchParams(location.search)
const w = window as unknown as Record<string, unknown>
const root = document.getElementById('root') as HTMLElement
const status = document.getElementById('status') as HTMLElement

let boxes: Box[] = []
const BAD = /NaN|undefined|Infinity|\[object|\bnull\b/

type TextCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
function patch(proto: { fillText: unknown }): void {
  const orig = proto.fillText as (this: TextCtx, text: string, x: number, y: number, mw?: number) => void
  proto.fillText = function (this: TextCtx, text: string, x: number, y: number, mw?: number) {
    const m = this.measureText(text)
    const tf = this.getTransform()
    const align = this.textAlign
    const width = mw ? Math.min(m.width, mw) : m.width
    const left = align === 'center' ? x - width / 2 : align === 'right' || align === 'end' ? x - width : x
    boxes.push({
      text,
      l: left * tf.a + tf.e,
      r: (left + width) * tf.a + tf.e,
      t: (y - m.actualBoundingBoxAscent) * tf.d + tf.f,
      b: (y + m.actualBoundingBoxDescent) * tf.d + tf.f,
      alpha: this.globalAlpha,
    })
    return orig.call(this, text, x, y, mw)
  }
}
patch(CanvasRenderingContext2D.prototype)
if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') patch(OffscreenCanvasRenderingContext2D.prototype)

function analyse(card: string, width: number, height: number): Issue[] {
  const out: Issue[] = []
  const edge = Math.max(2, width * 0.004)
  for (const b of boxes) {
    if (BAD.test(b.text)) out.push({ card, kind: 'bad-text', text: b.text, detail: '' })
    if (b.r > width + edge || b.l < -edge) out.push({ card, kind: 'clipped-x', text: b.text, detail: `l=${b.l.toFixed(0)} r=${b.r.toFixed(0)} W=${width}` })
    if (b.b > height + edge || b.t < -edge) out.push({ card, kind: 'clipped-y', text: b.text, detail: `t=${b.t.toFixed(0)} b=${b.b.toFixed(0)} H=${height}` })
  }
  const vis = boxes.filter((b) => b.text.trim().length > 1 && b.alpha > 0.3 && b.r - b.l > 4)
  for (let i = 0; i < vis.length; i++) {
    for (let j = i + 1; j < vis.length; j++) {
      const a = vis[i] as Box
      const c = vis[j] as Box
      const ox = Math.min(a.r, c.r) - Math.max(a.l, c.l)
      const oy = Math.min(a.b, c.b) - Math.max(a.t, c.t)
      const minH = Math.min(a.b - a.t, c.b - c.t)
      if (ox > 6 && oy > minH * 0.35 && a.text !== c.text) out.push({ card, kind: 'overlap', text: `${a.text} <> ${c.text}`, detail: `ox=${ox.toFixed(0)} oy=${oy.toFixed(0)}` })
    }
  }
  return out
}

async function main(): Promise<void> {
  const data = (q.get('data') ?? 'heavy') as EdgeDatasetName
  const size = (q.get('size') ?? 'story') as ImageSizeId
  const theme = (q.get('theme') ?? 'dark') as ThemeId
  const scale = Number(q.get('scale') ?? 0.4)
  const stats = edgeDataset(data)
  const issues: Issue[] = []
  let totalTexts = 0
  for (const kind of cardKinds) {
    boxes = []
    const card = await renderCard({ kind, size, theme, stats, scale, dom: true })
    const c = card.canvas as HTMLCanvasElement
    issues.push(...analyse(`${data}/${size}/${theme}/${kind}`, c.width, c.height))
    totalTexts += boxes.length
    c.style.width = `${imageSizes[size].width * scale}px`
    c.style.height = `${imageSizes[size].height * scale}px`
    root.appendChild(c)
  }
  w.__qaIssues = issues
  w.__qaTexts = totalTexts
  status.textContent = `${data} ${size} ${theme}: ${issues.length} issues, ${totalTexts} texts`
  w.__qaReady = true
}

main().catch((err) => {
  status.textContent = `ERROR ${err instanceof Error ? err.stack : String(err)}`
  w.__qaError = String(err)
  w.__qaReady = true
})
