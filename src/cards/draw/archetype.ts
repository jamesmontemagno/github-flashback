import { type Layout, type Rect, type RenderEnv, drawTextBlock, fillRoundRect, splitRect } from '../../render/index.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { drawArchetypeArt } from './archetypeArt.ts'
import { type Frame, beginFrame, eyebrow } from './kit.ts'

function evidence(fr: Frame, items: string[], rect: Rect): void {
  const { env, theme, f } = fr
  const list = items.slice(0, 3)
  if (!list.length) return
  const rowH = rect.h / list.length
  const size = Math.min(f(30), rowH * 0.3)
  list.forEach((text, i) => {
    const y = rect.y + i * rowH
    fillRoundRect(env.ctx, { x: rect.x, y: y + rowH * 0.12, w: Math.max(4, f(6)), h: rowH * 0.76 }, 3, theme.accent)
    drawTextBlock(env, text, { x: rect.x + f(26), y: y + rowH * 0.08, w: rect.w - f(26), h: rowH * 0.84 }, { size, weight: 560 }, { lineHeight: 1.25, valign: 'middle', maxLines: 3, minSize: size * 0.7 })
  })
}

export function drawArchetype(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const a = stats.archetype
  const title = (x: number, y: number, w: number, size: number, h: number): number => {
    eyebrow(fr, `Your ${stats.year} archetype`, x, y + f(12), w)
    const t = drawTextBlock(env, a.title, { x, y: y + f(42), w, h }, { size, weight: 800 }, { lineHeight: 1.02, maxLines: 2, minSize: size * 0.5 })
    const ty = Math.max(t.rect.y + t.rect.h, y + f(42) + size) + f(14)
    drawTextBlock(env, a.tagline, { x, y: ty, w, h: f(130) }, { size: f(34), weight: 520, color: theme.textMuted }, { lineHeight: 1.3, maxLines: 3, minSize: f(20) })
    return ty + f(130)
  }
  if (fr.landscape) {
    const [l, r] = splitRect(body, [0.58, 0.42], f(30), 'x') as [Rect, Rect]
    const bottom = title(l.x, l.y, l.w, f(104), f(240))
    evidence(fr, a.evidence, { x: l.x, y: Math.max(bottom + f(6), l.y + l.h - f(190)), w: l.w, h: l.y + l.h - Math.max(bottom + f(6), l.y + l.h - f(190)) })
    drawArchetypeArt(fr, a.id, r, theme.accent)
    return
  }
  const artH = body.h * (L.orientation === 'square' ? 0.36 : 0.36)
  drawArchetypeArt(fr, a.id, { x: body.x, y: body.y, w: body.w, h: artH }, theme.accent)
  const top = body.y + artH + f(18)
  const bottom = title(body.x, top, body.w, f(L.orientation === 'square' ? 96 : 120), f(L.orientation === 'square' ? 200 : 260))
  evidence(fr, a.evidence, { x: body.x, y: bottom + f(10), w: body.w, h: body.y + body.h - bottom - f(10) })
}

export function archetypeAlt(stats: WrappedStats): string {
  const a = stats.archetype
  return `Archetype for @${stats.username} in ${stats.year}: ${a.title}. ${a.tagline} ${a.evidence.join('; ')}.`
}
