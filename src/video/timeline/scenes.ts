import { appd } from '../../brand/colors.ts'
import { drawAvatar, drawText, drawTextBlock, easeOutCubic, progress, withAlpha } from '../../render/index.ts'
import type { DrawEnv, Layout, Rect, Theme, loadAvatar } from '../../render/index.ts'
import type { WrappedStats } from '../../stats/types.ts'
import type { SceneId, VideoKind } from './cues.ts'
import { sceneText } from './sceneText.ts'

export interface Assets {
  avatar: Awaited<ReturnType<typeof loadAvatar>>
}

export interface SceneCtx {
  env: DrawEnv
  L: Layout
  stats: WrappedStats
  lt: number
  dur: number
  seed: number
  assets: Assets
  baseTheme: Theme
  kind: VideoKind
}

const accents = [appd.pink, appd.blue, appd.purple, appd.green]

function rule({ env, L }: SceneCtx, x: number, y: number, width: number): void {
  env.ctx.fillStyle = env.theme.cardBorder
  env.ctx.fillRect(x, y, width, L.s(1))
}

function area(L: Layout): Rect {
  const top = L.s(112)
  return { x: L.safe.x, y: L.safe.y + top, w: L.safe.w, h: Math.max(0, L.safe.h - top - L.s(48)) }
}

function reveal(c: SceneCtx, at: number, paint: () => void): void {
  const p = easeOutCubic(progress(c.lt, at, at + 0.6))
  c.env.ctx.save()
  c.env.ctx.globalAlpha *= p
  c.env.ctx.translate(0, c.L.s(18) * (1 - p))
  paint()
  c.env.ctx.restore()
}

function text(c: SceneCtx, value: string, rect: Rect, size: number, muted = false, maxLines = 3): void {
  drawTextBlock(c.env, value, rect, {
    size: c.L.s(size),
    weight: muted ? 400 : 500,
    color: muted ? c.env.theme.textMuted : c.env.theme.text,
  }, { maxLines, lineHeight: 1.15, minSize: c.L.s(size * 0.7) })
}

function opener(c: SceneCtx, outro = false): void {
  const { L, stats, env } = c
  const b = area(L)
  const wide = L.orientation === 'landscape'
  const leftWidth = wide ? b.w * 0.58 : b.w
  const titleY = b.y + b.h * (wide ? 0.12 : 0.1)
  reveal(c, 0, () => {
    text(c, outro ? 'Your year on GitHub' : `@${stats.username}`, { x: b.x, y: titleY, w: leftWidth, h: L.s(56) }, 32, true, 1)
    text(c, String(stats.year), { x: b.x, y: titleY + L.s(80), w: leftWidth, h: L.s(200) }, wide ? 184 : 164, false, 1)
    text(c, 'Wrapped', { x: b.x, y: titleY + L.s(276), w: leftWidth, h: L.s(104) }, 80, false, 1)
  })
  reveal(c, 0.2, () => {
    const avatarSize = L.s(wide ? 100 : 60)
    const avatarX = wide ? b.x + b.w * 0.8 : b.x + avatarSize
    const avatarY = wide ? titleY + L.s(180) : titleY + L.s(440)
    drawAvatar(env, c.assets.avatar, avatarX, avatarY, avatarSize, { monogram: stats.username, ring: false })
    if (outro) text(c, `@${stats.username}`, { x: b.x, y: b.y + b.h - L.s(120), w: leftWidth, h: L.s(52) }, 32, true, 1)
    else if (stats.isPartialYear) {
      text(c, `January 1 – ${stats.through}`, { x: b.x, y: b.y + b.h - L.s(90), w: b.w, h: L.s(44) }, 26, true, 1)
    }
  })
  reveal(c, 0.4, () => {
    const y = b.y + b.h - L.s(24)
    accents.forEach((color, i) => {
      env.ctx.fillStyle = color
      env.ctx.fillRect(b.x + i * L.s(36), y, L.s(24), L.s(5))
    })
    rule(c, b.x + L.s(160), y + L.s(2), b.w - L.s(160))
  })
}

function fact(c: SceneCtx, value: string, rect: Rect, index: number): void {
  reveal(c, 0.3 + index * 0.1, () => {
    rule(c, rect.x, rect.y, rect.w)
    const number = /^(≈?[\d,]+(?:\.\d+)?%?)(?:\s+)(.+)$/.exec(value)
    if (number) {
      text(c, number[1], { x: rect.x, y: rect.y + c.L.s(20), w: rect.w, h: rect.h * 0.5 }, 58, false, 1)
      text(c, number[2], { x: rect.x, y: rect.y + rect.h * 0.56, w: rect.w, h: rect.h * 0.4 }, 24, true)
    } else {
      text(c, value, { x: rect.x, y: rect.y + c.L.s(20), w: rect.w, h: rect.h - c.L.s(32) }, 28, true, 4)
    }
  })
}

function chapter(c: SceneCtx, id: SceneId): void {
  const lines = sceneText(c.stats, id, c.kind, c.L.orientation === 'portrait' ? 'vertical' : c.L.orientation).filter(Boolean)
  if (!lines.length) return
  const { L, env } = c
  const b = area(L)
  const wide = L.orientation === 'landscape'
  const heading = lines[0]
  const hero = lines[1] ?? ''
  reveal(c, 0, () => {
    env.ctx.fillStyle = accents[Object.keys(SCENE_DRAW).indexOf(id) % accents.length]
    env.ctx.fillRect(b.x, b.y, L.s(32), L.s(5))
    text(c, heading, { x: b.x, y: b.y + L.s(32), w: b.w, h: L.s(92) }, 48, false, 2)
  })
  const contentY = b.y + L.s(152)
  const contentH = b.h - L.s(152)
  const heroWidth = wide ? b.w * 0.43 : b.w
  const heroHeight = wide ? contentH : contentH * 0.3
  reveal(c, 0.15, () => {
    text(c, hero, { x: b.x, y: contentY, w: heroWidth, h: heroHeight }, wide ? 96 : 72, false, 3)
  })
  const facts = lines.slice(2)
  const factsRect = wide
    ? { x: b.x + b.w * 0.5, y: contentY, w: b.w * 0.5, h: contentH }
    : { x: b.x, y: contentY + heroHeight + L.s(24), w: b.w, h: contentH - heroHeight - L.s(24) }
  const columns = facts.length > 3 ? 2 : 1
  const rows = Math.max(1, Math.ceil(facts.length / columns))
  const cells = L.grid(columns, rows, L.s(28), factsRect)
  facts.forEach((value, i) => {
    if (cells[i]) fact(c, value, cells[i], i)
  })
  rule(c, b.x, L.safe.y + L.safe.h - L.s(12), b.w)
  drawText(env, `@${c.stats.username}`, b.x, L.safe.y + L.safe.h + L.s(22), {
    size: L.s(22), weight: 400, color: withAlpha(env.theme.textMuted, 0.85),
  }, { maxWidth: b.w })
}

export const SCENE_DRAW: Record<SceneId, (context: SceneCtx) => void> = {
  intro: (c) => opener(c),
  totals: (c) => chapter(c, 'totals'),
  busiest: (c) => chapter(c, 'busiest'),
  rhythm: (c) => chapter(c, 'rhythm'),
  languages: (c) => chapter(c, 'languages'),
  repos: (c) => chapter(c, 'repos'),
  streak: (c) => chapter(c, 'streak'),
  years: (c) => chapter(c, 'years'),
  prs: (c) => chapter(c, 'prs'),
  boost: (c) => chapter(c, 'boost'),
  copilot: (c) => chapter(c, 'copilot'),
  archetype: (c) => chapter(c, 'archetype'),
  outro: (c) => opener(c, true),
  copilotOpen: (c) => chapter(c, 'copilotOpen'),
  copilotSurfaces: (c) => chapter(c, 'copilotSurfaces'),
  copilotModels: (c) => chapter(c, 'copilotModels'),
  copilotRhythm: (c) => chapter(c, 'copilotRhythm'),
}
