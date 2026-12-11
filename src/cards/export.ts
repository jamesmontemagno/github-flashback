import { brandConfig } from '../brand/brand.config.ts'
import type { ImageSizeId, ThemeId } from '../render/index.ts'
import type { WrappedStats } from '../stats/types.ts'
import { cards, resolveThemeId } from './registry.ts'
import { renderCard } from './render.ts'
import type { CardKind } from './types.ts'

export interface CardFileSpec {
  year: number
  username: string
  kind: CardKind
  size: ImageSizeId
  theme: ThemeId
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'user'

/** `github-flashback-{year}-{username}-{kind}-{size}-{theme}.png` */
export function fileNameFor(spec: CardFileSpec): string {
  return `${brandConfig.fileSlug}-${spec.year}-${slug(spec.username)}-${spec.kind}-${spec.size}-${spec.theme}.png`
}

export interface ZipSelection {
  sizes: ImageSizeId[]
  themes: ThemeId[]
  kinds?: CardKind[]
}

/** The files a ZIP will contain: unavailable kinds are skipped and theme-locked cards (Copilot) appear once per size. */
export function zipPlan(stats: WrappedStats, sel: ZipSelection): CardFileSpec[] {
  const out: CardFileSpec[] = []
  const seen = new Set<string>()
  for (const def of cards) {
    if (sel.kinds && !sel.kinds.includes(def.kind)) continue
    if (!def.available(stats)) continue
    for (const size of sel.sizes) {
      for (const requested of sel.themes) {
        const theme = resolveThemeId(def, requested)
        const spec: CardFileSpec = { year: stats.year, username: stats.username, kind: def.kind, size, theme }
        const name = fileNameFor(spec)
        if (seen.has(name)) continue
        seen.add(name)
        out.push(spec)
      }
    }
  }
  return out
}

export interface ZipDeps {
  render(spec: CardFileSpec): Promise<Blob>
  /** Yields to the UI between cards. */
  yieldToUi(): Promise<void>
}

const defaultDeps = (stats: WrappedStats): ZipDeps => ({
  render: async (spec) => {
    return (await renderCard({ ...spec, stats })).blob()
  },
  yieldToUi: () => new Promise((resolve) => setTimeout(resolve, 0)),
})

/** Renders lazily in sequence and zips (PNG is already compressed, so level 0). fflate loads on demand. */
export async function buildZip(
  stats: WrappedStats,
  sel: ZipSelection,
  opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal; deps?: ZipDeps } = {},
): Promise<Blob> {
  const deps = opts.deps ?? defaultDeps(stats)
  const plan = zipPlan(stats, sel)
  const files: Record<string, Uint8Array> = {}
  opts.onProgress?.(0, plan.length)
  for (let i = 0; i < plan.length; i++) {
    if (opts.signal?.aborted) throw new DOMException('Zip cancelled', 'AbortError')
    const spec = plan[i] as CardFileSpec
    const blob = await deps.render(spec)
    files[fileNameFor(spec)] = new Uint8Array(await blob.arrayBuffer())
    opts.onProgress?.(i + 1, plan.length)
    await deps.yieldToUi()
  }
  const { zipSync } = await import('fflate')
  const data = zipSync(files, { level: 0 })
  return new Blob([data as BlobPart], { type: 'application/zip' })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export async function downloadCard(spec: CardFileSpec, stats: WrappedStats): Promise<void> {
  const rendered = await renderCard({ ...spec, stats })
  downloadBlob(await rendered.blob(), fileNameFor(spec))
}

export interface CopyResult {
  ok: boolean
  reason?: string
}

/** Copies a PNG to the clipboard; fails gracefully where ClipboardItem is unsupported. */
export async function copyCardImage(blob: Blob): Promise<CopyResult> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return { ok: false, reason: 'Image copy is not supported in this browser. Use Download instead.' }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return { ok: true }
  } catch (err) {
    return { ok: false, reason: err instanceof Error && err.name === 'NotAllowedError' ? 'Clipboard permission was denied.' : 'Could not copy the image. Use Download instead.' }
  }
}

export async function copyText(text: string): Promise<CopyResult> {
  try {
    await navigator.clipboard.writeText(text)
    return { ok: true }
  } catch {
    return { ok: false, reason: 'Could not copy the text.' }
  }
}
