import { renderCard } from '../src/cards/render.ts'
import type { CardKind } from '../src/cards/types.ts'
import type { ImageSizeId, ThemeId } from '../src/render/index.ts'
import { sampleStats } from '../src/stats/sample.ts'

declare global {
  interface Window {
    __goldenReady?: boolean
    __renderPng?: (kind: CardKind, size: ImageSizeId, theme: ThemeId) => Promise<string>
  }
}

const stats = sampleStats('heavy')

window.__renderPng = async (kind, size, theme) => {
  const blob = await (await renderCard({ kind, size, theme, stats })).blob()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
window.__goldenReady = true
document.getElementById('status')!.textContent = 'ready'
