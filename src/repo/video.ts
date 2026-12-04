import { brandConfig } from '../brand/brand.config.ts'
import { MONTH_NAMES, formatPercent } from '../app/fmt.ts'
import {
  type Ctx2D, type DrawEnv, type ImageSource, type Rect, type VideoAspectId,
  createSurface, drawAvatar, drawBackground, drawBars, drawBrandHeader, drawCard, drawConfetti,
  drawEyebrow, drawGlow, drawText, drawTextBlock, easeInOutCubic, easeOutCubic, fillRoundRect,
  loadAvatar, loadFonts, loadLogo, makeLayout, progress, surfaceEnv, themeForAccent, videoSizes, withAlpha, withState,
} from '../render/index.ts'
import { hashSeed } from '../util/rng.ts'
import { VIDEO_FPS, type VideoProject } from '../video/types.ts'
import { drawMascot, loadMascot } from '../render/mascot.ts'
import { isKnown, statText } from './copy.ts'
import {
  creditColumns, creditName, creditNote, creditPeople, planRepoVideo, repoVideoCues, repoVideoMetrics,
  type RepoVideoKind, type RepoVideoMetric, type RepoVideoScene,
} from './videoPlan.ts'
import type { RepoStats } from './types.ts'

const reveal = (t: number, at = 0, duration = 0.6): number => easeOutCubic(progress(t, at, at + duration))

export function buildRepoVideoProject(stats: RepoStats, { aspect, kind }: { aspect: VideoAspectId; kind: RepoVideoKind }): VideoProject {
  const { width, height } = videoSizes[aspect]
  const size = { width, height }
  const L = makeLayout(size)
  const { s, safe } = L
  const theme = themeForAccent(stats.personality.accent)
  const seed = hashSeed(`repo:${stats.repo.fullName}:${stats.year}:${kind}`)
  const { scenes, duration } = planRepoVideo(stats, kind, aspect)
  const cues = repoVideoCues(scenes)
  const metrics = repoVideoMetrics(stats)
  const credits = creditPeople(stats)
  const note = creditNote(stats)
  const period = stats.isPartialYear ? `${stats.year} through ${stats.through} (UTC)` : `${stats.year} activity`
  const body: Rect = { x: safe.x, y: safe.y + s(100), w: safe.w, h: safe.h - s(180) }
  let ownerAvatar: ImageSource | null = null
  let copilotImage: ImageSource | null = null
  const needsCopilot = scenes.some((scene) => scene.kind === 'copilot') || credits.some((p) => p.kind === 'copilot')
  const avatars = new Map<string, ImageSource | null>()
  let background: ReturnType<typeof createSurface> | undefined
  let loaded: Promise<void> | undefined

  function preload(): Promise<void> {
    loaded ??= Promise.all([
      loadFonts(), loadLogo(),
      loadAvatar(stats.repo.avatarUrl, { size: 240 }).then((img) => { ownerAvatar = img }),
      needsCopilot ? loadMascot('pearl').then((img) => { copilotImage = img }) : null,
      ...credits.filter((p) => p.kind !== 'copilot').map((p) => loadAvatar(p.avatarUrl, { size: 96 }).then((img) => { avatars.set(p.login, img) })),
    ]).then(() => undefined)
    return loaded
  }

  function footer(env: DrawEnv, text: string): void {
    drawTextBlock(env, `${stats.demo ? 'SAMPLE DATA | ' : ''}${text}`,
      { x: safe.x, y: safe.y + safe.h - s(48), w: safe.w, h: s(58) },
      { size: s(24), color: theme.textMuted, weight: 500, align: 'center' },
      { minSize: s(20), maxLines: 2, valign: 'middle' })
  }

  function title(env: DrawEnv, text: string, lt: number): void {
    drawText(env, text, body.x, body.y + s(42) + (1 - reveal(lt)) * s(20),
      { size: s(62), weight: 800, baseline: 'middle', alpha: reveal(lt) },
      { maxWidth: body.w, minSize: s(38) })
  }

  function intro(env: DrawEnv, lt: number): void {
    const mid = body.x + body.w / 2
    const top = body.y + Math.max(0, (body.h - s(700)) / 2)
    drawEyebrow(env, kind === 'thanks' ? 'For the people behind the project' : 'A year built together', mid, top + s(22),
      { align: 'center', size: s(26), maxWidth: body.w, alpha: reveal(lt) })
    drawAvatar(env, ownerAvatar, mid, top + s(132), s(74), { monogram: stats.repo.owner, alpha: reveal(lt, 0.1) })
    drawText(env, stats.repo.owner, mid, top + s(244),
      { size: s(34), weight: 600, color: theme.textMuted, align: 'center', alpha: reveal(lt, 0.2) },
      { maxWidth: body.w })
    drawTextBlock(env, stats.repo.name, { x: body.x, y: top + s(272), w: body.w, h: s(200) },
      { size: s(100), weight: 800, align: 'center', alpha: reveal(lt, 0.35) },
      { minSize: s(24), maxLines: 3, valign: 'middle', lineHeight: 1.08 })
    drawText(env, String(stats.year), mid, top + s(554),
      { size: s(138), weight: 800, color: theme.accent, align: 'center', baseline: 'middle', alpha: reveal(lt, 0.65) })
    drawText(env, kind === 'thanks' ? 'This one is for you.' : 'The code. The progress. The people.', mid, top + s(656),
      { size: s(36), weight: 500, align: 'center', alpha: reveal(lt, 0.9) },
      { maxWidth: body.w, minSize: s(28) })
    footer(env, kind === 'thanks' ? note : period)
  }

  function totals(env: DrawEnv, lt: number): void {
    title(env, 'Look what we built.', lt)
    const hero = metrics.find((m) => m.stat.value > 0) ?? metrics[0]
    if (!hero) return
    const heroBox = { x: body.x, y: body.y + s(108), w: body.w, h: body.h * 0.41 }
    drawCard(env, heroBox, { radius: s(28), border: withAlpha(theme.accent, 0.45), alpha: reveal(lt, 0.1) })
    drawText(env, statText({ ...hero.stat, value: Math.round(hero.stat.value * reveal(lt, 0.35, 1.5)) }),
      heroBox.x + heroBox.w / 2, heroBox.y + heroBox.h * 0.43,
      { size: s(176), weight: 800, align: 'center', baseline: 'middle', color: theme.accent, alpha: reveal(lt, 0.2) },
      { maxWidth: heroBox.w - s(48), minSize: s(82) })
    drawText(env, hero.label, heroBox.x + heroBox.w / 2, heroBox.y + heroBox.h * 0.79,
      { size: s(40), align: 'center', weight: 600, alpha: reveal(lt, 0.5) }, { maxWidth: heroBox.w - s(48) })
    const rest = metrics.filter((m) => m !== hero)
    const top = heroBox.y + heroBox.h + s(22)
    const cols = L.orientation === 'landscape' ? Math.min(4, rest.length) : Math.min(2, rest.length)
    const cells = L.grid(cols, Math.ceil(rest.length / Math.max(1, cols)), s(18),
      { x: body.x, y: top, w: body.w, h: Math.max(0, body.y + body.h - top) })
    rest.forEach((metric, i) => {
      const box = cells[i]
      if (!box) return
      withState(env.ctx, () => {
        env.ctx.globalAlpha *= reveal(lt, 0.6 + i * 0.12)
        drawCard(env, box, { radius: s(20) })
        drawText(env, statText(metric.stat), box.x + box.w / 2, box.y + box.h * 0.4,
          { size: s(68), weight: 750, align: 'center', baseline: 'middle' }, { maxWidth: box.w - s(24), minSize: s(36) })
        drawText(env, metric.label, box.x + box.w / 2, box.y + box.h * 0.76,
          { size: s(28), color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: box.w - s(20), minSize: s(22) })
      })
    })
    footer(env, `${period} | + at least | \u2248 estimated or sampled`)
  }

  function rhythm(env: DrawEnv, lt: number): void {
    const values = stats.activity.months.value
    const peak = values.indexOf(Math.max(...values))
    title(env, 'Every year has its moment.', lt)
    const mid = body.x + body.w / 2
    drawText(env, MONTH_NAMES[peak] ?? '', mid, body.y + body.h * 0.31,
      { size: s(116), weight: 800, color: theme.accent, align: 'center', alpha: reveal(lt, 0.2) },
      { maxWidth: body.w, minSize: s(60) })
    drawText(env, 'Your busiest month for commits.', mid, body.y + body.h * 0.4,
      { size: s(32), align: 'center', color: theme.textMuted, alpha: reveal(lt, 0.4) }, { maxWidth: body.w })
    drawBars(env, values.map((value, i) => ({ label: MONTH_NAMES[i]?.slice(0, 3) ?? '', value })),
      { x: body.x + s(8), y: body.y + body.h * 0.51, w: body.w - s(16), h: body.h * 0.47 },
      { orientation: 'vertical', progress: reveal(lt, 0.4, 1.4), highlight: peak, showValues: false, labelSize: s(26) })
    footer(env, stats.activity.months.provenance === 'exact' ? `${period} | Commits by month` : `${period} | Monthly timing estimated from weekly history`)
  }

  function languages(env: DrawEnv, lt: number): void {
    title(env, 'A little of this. A lot of that.', lt)
    const entries = stats.languages.value
    const top = body.y + s(120)
    const rowH = Math.min(s(115), (body.h - s(120)) / entries.length)
    entries.forEach((entry, i) => {
      const y = top + rowH * i
      const p = reveal(lt, 0.2 + i * 0.09, 0.9)
      drawText(env, entry.name, body.x, y + s(28), { size: s(34), weight: 650, alpha: p }, { maxWidth: body.w * 0.77 })
      drawText(env, formatPercent(entry.share, entry.share < 0.1 ? 1 : 0), body.x + body.w, y + s(28),
        { size: s(30), color: theme.textMuted, align: 'right', alpha: p })
      const bar = { x: body.x, y: y + s(48), w: body.w, h: s(16) }
      fillRoundRect(env.ctx, bar, s(8), withAlpha(theme.text, 0.08))
      fillRoundRect(env.ctx, { ...bar, w: body.w * entry.share * p }, s(8), theme.chart[i % theme.chart.length] ?? theme.accent)
    })
    footer(env, 'Current repository language mix; not historical usage')
  }

  function copilot(env: DrawEnv, lt: number): void {
    title(env, 'Built with GitHub Copilot.', lt)
    const c = stats.copilot
    const items: RepoVideoMetric[] = [
      { label: 'Commits with Copilot', stat: c.commits },
      { label: 'Agent PRs opened', stat: c.agentPullRequests },
      { label: 'Agent PRs merged', stat: c.agentPullRequestsMerged },
      { label: 'PRs reviewed by Copilot', stat: c.reviewedPullRequests },
    ].filter((m) => isKnown(m.stat) && m.stat.value > 0)
    const hero = items[0]
    const heroBox = { x: body.x, y: body.y + s(108), w: body.w, h: body.h * 0.46 }
    drawCard(env, heroBox, { radius: s(28), border: withAlpha(theme.accent, 0.45), alpha: reveal(lt, 0.1) })
    const wide = heroBox.w > heroBox.h * 1.5
    const headSize = wide ? Math.min(heroBox.h * 0.7, heroBox.w * 0.3) : Math.min(heroBox.h * 0.46, heroBox.w * 0.5)
    const headX = wide ? heroBox.x + heroBox.w * 0.2 : heroBox.x + heroBox.w / 2
    const headY = wide ? heroBox.y + heroBox.h / 2 : heroBox.y + heroBox.h * 0.3
    const bob = Math.sin(lt * 2.2) * s(6)
    drawMascot(env, 'pearl', headX, headY + bob, headSize * (0.85 + 0.15 * reveal(lt, 0.1, 0.8)), {
      image: copilotImage, t: lt, glow: 0.5, alpha: reveal(lt, 0.1),
    })
    if (hero) {
      const textX = wide ? heroBox.x + heroBox.w * 0.64 : heroBox.x + heroBox.w / 2
      const textW = wide ? heroBox.w * 0.6 : heroBox.w - s(48)
      drawText(env, statText({ ...hero.stat, value: Math.round(hero.stat.value * reveal(lt, 0.35, 1.5)) }),
        textX, heroBox.y + heroBox.h * (wide ? 0.43 : 0.68),
        { size: s(160), weight: 800, align: 'center', baseline: 'middle', color: theme.accent, alpha: reveal(lt, 0.2) },
        { maxWidth: textW, minSize: s(72) })
      drawText(env, hero.label, textX, heroBox.y + heroBox.h * (wide ? 0.76 : 0.87),
        { size: s(38), align: 'center', weight: 600, alpha: reveal(lt, 0.5) }, { maxWidth: textW, minSize: s(26) })
    }
    const rest = items.slice(1)
    const top = heroBox.y + heroBox.h + s(22)
    const cols = L.orientation === 'landscape' ? Math.min(3, rest.length) : Math.min(2, rest.length)
    const cells = L.grid(cols, Math.ceil(rest.length / Math.max(1, cols)), s(18),
      { x: body.x, y: top, w: body.w, h: Math.max(0, body.y + body.h - top) })
    rest.forEach((metric, i) => {
      const box = cells[i]
      if (!box) return
      withState(env.ctx, () => {
        env.ctx.globalAlpha *= reveal(lt, 0.6 + i * 0.12)
        drawCard(env, box, { radius: s(20) })
        drawText(env, statText(metric.stat), box.x + box.w / 2, box.y + box.h * 0.4,
          { size: s(68), weight: 750, align: 'center', baseline: 'middle' }, { maxWidth: box.w - s(24), minSize: s(36) })
        drawText(env, metric.label, box.x + box.w / 2, box.y + box.h * 0.76,
          { size: s(28), color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: box.w - s(20), minSize: s(20) })
      })
    })
    footer(env, `${period} | Coding agent, co-authored commits and code review`)
  }

  function people(env: DrawEnv, scene: Extract<RepoVideoScene, { kind: 'credits' }>, lt: number): void {
    title(env, 'Thank you, contributors.', lt)
    drawText(env, `Alphabetical, not ranked | ${scene.page + 1} / ${scene.pages}`, body.x, body.y + s(102),
      { size: s(26), color: theme.textMuted, alpha: reveal(lt, 0.1) }, { maxWidth: body.w })
    const cols = Math.min(creditColumns(aspect), scene.people.length)
    const rows = Math.ceil(scene.people.length / cols)
    const available = { x: body.x, y: body.y + s(150), w: body.w, h: body.h - s(150) }
    const gridH = Math.min(available.h, rows * s(132) + (rows - 1) * s(16))
    const cells = L.grid(cols, rows, s(16), { ...available, y: available.y + (available.h - gridH) / 2, h: gridH })
    scene.people.forEach((person, i) => {
      const box = cells[i]!
      const p = reveal(lt, 0.2 + i * 0.07, 0.5)
      withState(env.ctx, () => {
        env.ctx.globalAlpha *= p
        env.ctx.translate(0, (1 - p) * s(16))
        drawCard(env, box, { radius: s(18) })
        if (person.kind === 'copilot') {
          drawMascot(env, 'pearl', box.x + s(48), box.y + box.h / 2, s(70), { image: copilotImage, t: lt, glow: 0 })
        } else {
          drawAvatar(env, avatars.get(person.login) ?? null, box.x + s(48), box.y + box.h / 2, s(30), { monogram: person.login })
        }
        drawTextBlock(env, creditName(person), { x: box.x + s(94), y: box.y + s(12), w: box.w - s(112), h: box.h - s(24) },
          { size: s(aspect === 'vertical' ? 40 : 36), weight: 650 }, { minSize: s(20), maxLines: 3, valign: 'middle', lineHeight: 1.1 })
      })
    })
    footer(env, note)
  }

  function outro(env: DrawEnv, lt: number): void {
    const mid = body.x + body.w / 2
    drawConfetti(env, lt, seed, { kind: 'fall', count: 36, area: L.full, size: [s(5), s(13)], duration: 5 })
    drawTextBlock(env, stats.repo.fullName, { x: body.x, y: body.y + body.h * 0.08, w: body.w, h: body.h * 0.19 },
      { size: s(34), align: 'center', weight: 600, color: theme.textMuted, alpha: reveal(lt) },
      { minSize: s(20), maxLines: 4, valign: 'middle' })
    drawText(env, 'Built together.', mid, body.y + body.h * 0.42,
      { size: s(104), weight: 800, align: 'center', alpha: reveal(lt, 0.15) }, { maxWidth: body.w, minSize: s(58) })
    drawText(env, 'Thank you.', mid, body.y + body.h * 0.59,
      { size: s(140), weight: 800, align: 'center', color: theme.accent, alpha: reveal(lt, 0.45) }, { maxWidth: body.w, minSize: s(78) })
    drawTextBlock(env, 'Every idea. Every review. Every commit.', { x: body.x, y: body.y + body.h * 0.67, w: body.w, h: body.h * 0.15 },
      { size: s(36), align: 'center', weight: 500, alpha: reveal(lt, 0.7) }, { minSize: s(28), maxLines: 2, valign: 'middle' })
    drawText(env, brandConfig.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''), mid, body.y + body.h * 0.95,
      { size: s(28), color: theme.textMuted, align: 'center', alpha: reveal(lt, 0.9) }, { maxWidth: body.w })
    footer(env, note)
  }

  function paintScene(env: DrawEnv, scene: RepoVideoScene, lt: number): void {
    switch (scene.kind) {
      case 'intro': return intro(env, lt)
      case 'totals': return totals(env, lt)
      case 'rhythm': return rhythm(env, lt)
      case 'languages': return languages(env, lt)
      case 'copilot': return copilot(env, lt)
      case 'credits': return people(env, scene, lt)
      case 'outro': return outro(env, lt)
    }
  }

  function renderFrame(ctx: Ctx2D, t: number): void {
    const tt = Math.max(0, Math.min(duration, t))
    const env = { ctx, theme }
    withState(ctx, () => {
      ctx.globalAlpha = 1
      if (!background) {
        background = createSurface(width, height, { dpr: 1, opaque: true })
        drawBackground(surfaceEnv(background, theme), { glow: 0, grain: 0, dots: 0.14, vignette: 0.4, seed })
      }
      ctx.drawImage(background.canvas as CanvasImageSource, 0, 0, width, height)
      theme.glows.forEach((glow, i) => {
        drawGlow(env, (glow.x + Math.sin(tt * 0.2 + i) * 0.035) * width, (glow.y + Math.cos(tt * 0.17 + i) * 0.035) * height,
          glow.r * Math.min(width, height), glow.color, glow.alpha, 'cosine')
      })
      scenes.forEach((scene, i) => {
        const enter = i === 0 ? 1 : easeInOutCubic(progress(tt, scene.start - 0.25, scene.start + 0.25))
        const leave = i === scenes.length - 1 ? 1 : 1 - easeInOutCubic(progress(tt, scene.end - 0.25, scene.end + 0.25))
        const alpha = Math.min(enter, leave)
        if (alpha <= 0.001) return
        withState(ctx, () => {
          ctx.globalAlpha *= alpha
          paintScene(env, scene, tt - scene.start)
        })
      })
      drawBrandHeader(env, L, { label: kind === 'thanks' ? 'Contributor thanks' : `Repo Wrapped ${stats.year}` })
      fillRoundRect(ctx, { x: 0, y: 0, w: Math.max(s(6), width * tt / duration), h: s(6) }, 0, theme.accent)
    })
  }

  return { aspect, size, duration, fps: VIDEO_FPS, scenes, cues, seed, preload, renderFrame }
}
