/**
 * Builds the "Save for offline" ZIP. Loaded on demand (dynamic import) when the visitor clicks the button, so
 * fflate and the page generator stay out of the main bundle.
 *
 * Contents: index.html (standalone page), wrapped.json (versioned stats), images/ (every share card), README.txt,
 * and video.mp4 only when a video was already rendered in this session. Nothing here fetches anything and nothing
 * outside the stats object is written, so a token can never end up in the file.
 */
import { zipSync, strToU8, type Zippable } from 'fflate'
import { brandConfig } from '../brand/brand.config.ts'
import { zipPlan, type CardFileSpec, type ZipDeps } from '../cards/export.ts'
import { altFor, getCard } from '../cards/registry.ts'
import { renderCard } from '../cards/render.ts'
import { withoutLocalCopilot } from '../copilotCli/blend.ts'
import { imageSizes, type ImageSizeId } from '../render/types.ts'
import type { WrappedStats } from '../stats/types.ts'
import { findRenderedVideo, offlineFileName } from './bundleInfo.ts'
import { formatSavedDate, includesPrivateWork } from './savedInfo.ts'
import { SAVED_JSON_NAME, makeEnvelope } from './validate.ts'
import { buildViewerHtml, type ViewerImage } from './viewerHtml.ts'

const THEME = 'dark' as const
const sizeOrder = Object.keys(imageSizes) as ImageSizeId[]

export { findRenderedVideo, offlineFileName }

export interface PackOptions {
  stats: WrappedStats
  /** Defaults to now. */
  savedAt?: Date
  siteUrl?: string
  trademarkNotice?: string
  /** Defaults to every size the share panel offers. */
  sizes?: ImageSizeId[]
  /** Defaults to the video found in the export store. */
  video?: { blob: Blob; fileName: string } | null
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
  deps?: ZipDeps
}

export interface PackResult {
  bytes: Uint8Array
  fileName: string
  /** Paths of every entry in the ZIP. */
  entries: string[]
  imageCount: number
  hasVideo: boolean
}

const defaultDeps = (stats: WrappedStats): ZipDeps => ({
  render: async (spec) => (await renderCard({ ...spec, stats })).blob(),
  yieldToUi: () => new Promise((resolve) => setTimeout(resolve, 0)),
})

const pad = (n: number): string => String(n).padStart(2, '0')

function readme(stats: WrappedStats, savedAt: Date, siteUrl: string, hasVideo: boolean, videoName: string): string {
  const video = hasVideo ? ` ${videoName} is the video you made.` : ''
  const privacy = includesPrivateWork(stats) ? ' This copy can include numbers from private repositories, so share it carefully.' : ' It holds every number shown on your Wrapped, so share it carefully.'
  return [
    `This is a saved copy of @${stats.username}'s ${stats.year} GitHub Wrapped, saved on ${formatSavedDate(savedAt)}.`,
    `Double-click index.html to read it in any browser, no internet needed. The images folder holds your share cards, wrapped.json holds all the numbers.${video}`,
    `To bring it back into the full interactive version, open GitHub Wrapped (${siteUrl}), go to About, choose "Open a saved Wrapped" and pick this ZIP.${privacy}`,
  ].join('\r\n\r\n') + '\r\n'
}

/** Renders every card, builds the page and returns the ZIP bytes. */
export async function packOffline(options: PackOptions): Promise<PackResult> {
  // A visitor's own Copilot export never goes into a saved copy.
  const stats = withoutLocalCopilot(options.stats)
  const savedAt = options.savedAt ?? new Date()
  const siteUrl = options.siteUrl ?? brandConfig.siteUrl
  const deps = options.deps ?? defaultDeps(stats)
  const sizes = options.sizes ?? sizeOrder
  const video = options.video === undefined ? findRenderedVideo(stats) : options.video

  const plan: { size: ImageSizeId; spec: CardFileSpec }[] = []
  for (const size of sizes) {
    for (const spec of zipPlan(stats, { sizes: [size], themes: [THEME] })) plan.push({ size, spec })
  }

  const total = plan.length + 1
  options.onProgress?.(0, total)
  const files: Zippable = {}
  const images: ViewerImage[] = []
  const counters = new Map<ImageSizeId, number>()
  for (let i = 0; i < plan.length; i++) {
    if (options.signal?.aborted) throw new DOMException('Saving cancelled', 'AbortError')
    const { size, spec } = plan[i] as { size: ImageSizeId; spec: CardFileSpec }
    const blob = await deps.render(spec)
    const index = (counters.get(size) ?? 0) + 1
    counters.set(size, index)
    const path = `images/${size}-${pad(index)}-${spec.kind}.png`
    // PNG is already compressed, so it is stored as is.
    files[path] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
    const def = getCard(spec.kind)
    images.push({ path, width: imageSizes[size].width, height: imageSizes[size].height, sizeLabel: imageSizes[size].label, title: def.title, alt: altFor(spec.kind, stats) })
    options.onProgress?.(i + 1, total)
    await deps.yieldToUi()
  }
  if (options.signal?.aborted) throw new DOMException('Saving cancelled', 'AbortError')

  let videoName = ''
  if (video) {
    videoName = /\.webm$/i.test(video.fileName) ? 'video.webm' : 'video.mp4'
    files[videoName] = [new Uint8Array(await video.blob.arrayBuffer()), { level: 0 }]
  }

  const html = buildViewerHtml({ stats, savedAt, siteUrl, trademarkNotice: options.trademarkNotice ?? brandConfig.trademarkNotice, images, video: videoName || null })
  files['index.html'] = [strToU8(html), { level: 6 }]
  files[SAVED_JSON_NAME] = [strToU8(JSON.stringify(makeEnvelope(stats, savedAt, siteUrl), null, 1)), { level: 6 }]
  files['README.txt'] = [strToU8(readme(stats, savedAt, siteUrl, videoName !== '', videoName)), { level: 6 }]

  const bytes = zipSync(files)
  options.onProgress?.(total, total)
  return { bytes, fileName: offlineFileName(stats), entries: Object.keys(files), imageCount: images.length, hasVideo: videoName !== '' }
}
