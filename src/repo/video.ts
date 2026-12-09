import { formatInt, plural } from '../app/fmt.ts'
import { accents } from '../brand/colors.ts'
import {
  createSurface, drawAvatar, drawBackground, drawBrandHeader, drawCard, drawConfetti,
  drawContributionBurst, drawEyebrow, drawText, drawTextBlock, easeOutCubic, fillRoundRect,
  loadAvatar, loadFonts, loadLogo, makeLayout, progress, surfaceEnv, themes, videoSizes, withAlpha, withState,
  type Ctx2D, type DrawEnv, type ImageSource, type Rect, type VideoAspectId,
} from '../render/index.ts'
import { drawMascot, loadMascot } from '../render/mascot.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { VIDEO_FPS, type VideoProject } from '../video/types.ts'
import { statText } from './copy.ts'
import { drawFeature, portrait } from './posters.ts'
import {
  collectPortraits, creditColumns, creditName, creditNote, planRepoVideo, repoCopilotMetrics, repoVideoCues, repoVideoMetrics,
  type RepoVideoKind, type RepoVideoScene,
} from './videoPlan.ts'
import type { Contributor, RepoStats } from './types.ts'

const reveal = (t: number, at = 0, length = 0.5) => easeOutCubic(progress(t, at, at + length))

/** Fill two staggered banks without putting a face behind the headline. Each bank is centered independently. */
function bubblePositions(n: number, area: Rect, seed: number) {
  const bankH = area.h * 0.29
  const rng = mulberry32(seed)
  return Array.from({ length: n }, (_, i) => {
    const bottom = i % 2, count = bottom ? Math.floor(n / 2) : Math.ceil(n / 2)
    const cols = Math.min(count, Math.max(1, Math.round(Math.sqrt(count * area.w / bankH))))
    const rows = Math.ceil(count / cols), j = Math.floor(i / 2), row = Math.floor(j / cols)
    const pitch = Math.min(area.w / (cols + 0.5), bankH / rows, area.h * 0.18)
    const rowCount = Math.min(cols, count - row * cols)
    return {
      x: area.x + area.w / 2 + (j % cols - (rowCount - 1) / 2 + (row % 2 ? 0.20 : -0.20) + (rng() - 0.5) * 0.10) * pitch,
      y: area.y + (bottom ? area.h - bankH / 2 : bankH / 2) + (row - (rows - 1) / 2 + (rng() - 0.5) * 0.12) * pitch,
      r: pitch * (0.37 + 0.09 * rng()),
      delay: rng() * 1.65,
    }
  })
}

export function buildRepoVideoProject(stats: RepoStats, { aspect, kind }: { aspect: VideoAspectId; kind: RepoVideoKind }): VideoProject {
  const { width, height } = videoSizes[aspect], size = { width, height }
  const layout = makeLayout(size), { safe, s } = layout, theme = themes.dark
  const seed = hashSeed(`repo:${stats.repo.fullName}:${stats.year}:${kind}`)
  const { scenes, duration } = planRepoVideo(stats, kind, aspect)
  const metrics = repoVideoMetrics(stats), hero = metrics.find((m) => m.stat.value > 0) ?? metrics[0]
  const copilot = repoCopilotMetrics(stats)
  const period = stats.isPartialYear ? `Through ${stats.through} UTC` : `${stats.year} in review`
  const note = creditNote(stats)
  const body = { x: safe.x, y: safe.y + s(93), w: safe.w, h: safe.h - s(180) }
  const named = scenes.flatMap((scene) => scene.kind === 'credits' ? scene.people : [])
  const last = scenes.at(-1), rest = last?.kind === 'outro' ? last.people : []
  const spots = bubblePositions(rest.length, body, seed)
  let owner: ImageSource | null = null, pearl: ImageSource | null = null
  const avatars = new Map<string, ImageSource | null>()
  let background: ReturnType<typeof createSurface> | undefined, loaded: Promise<void> | undefined

  function preload() {
    loaded ??= Promise.all([
      loadFonts(), loadLogo(), loadAvatar(stats.repo.avatarUrl, { size: 384 }).then((v) => { owner = v }),
      copilot.length || [...named, ...rest].some((p) => p.kind === 'copilot') ? loadMascot('pearl').then((v) => { pearl = v }) : null,
      ...collectPortraits(named, rest).map((p) =>
        loadAvatar(p.avatarUrl, { size: 160 }).then((img) => { avatars.set(p.login, img) })),
    ]).then(() => undefined)
    return loaded
  }

  function footer(env: DrawEnv, text: string) {
    drawTextBlock(env, `${stats.demo ? 'SAMPLE DATA  /  ' : ''}${text}`,
      { x: safe.x, y: safe.y + safe.h - s(56), w: safe.w, h: s(66) },
      { size: s(26), color: theme.textMuted, weight: 550 }, { minSize: s(22), maxLines: 2, valign: 'middle' })
  }

  function face(env: DrawEnv, p: Contributor, x: number, y: number, r: number) {
    portrait(env, p, p.kind === 'copilot' ? pearl : avatars.get(p.login) ?? null, x, y, r)
  }

  function intro(env: DrawEnv, t: number) {
    const wide = aspect === 'landscape', textW = body.w * (wide ? 0.66 : 1)
    const orbR = wide ? Math.min(body.w * 0.115, body.h * 0.23) : Math.min(body.h * 0.087, s(92))
    const x = wide ? body.x + body.w * 0.82 : body.x + body.w - orbR * 1.65
    const y = body.y + body.h * (wide ? 0.46 : 0.13)
    withState(env.ctx, () => {
      drawContributionBurst(env, x, y, orbR * 1.68, { seed, rings: 3, progress: reveal(t, 0, 0.8), colors: [theme.accentSoft, accents.blue.soft, accents.pink.main] })
    })
    drawAvatar(env, owner, x, y, orbR, { monogram: stats.repo.owner })
    const thanks = kind === 'thanks'
    drawEyebrow(env, `${stats.repo.owner}  /  ${thanks ? 'Contributor thanks' : 'Repo recap'}`, body.x, body.y + body.h * (wide ? 0.12 : 0.16),
      { color: theme.accentSoft, size: s(30), maxWidth: wide ? textW : textW * 0.62 })
    drawTextBlock(env, stats.repo.name, { x: body.x, y: body.y + body.h * 0.23, w: textW, h: body.h * 0.26 },
      { size: s(154), weight: 850 }, { minSize: s(36), maxLines: 2, lineHeight: 1.02, valign: 'middle' })
    drawText(env, `${stats.year} Unwrapped`, body.x, body.y + body.h * 0.59,
      { size: s(140), weight: 800, baseline: 'middle', color: theme.accentSoft }, { maxWidth: textW })
    const kicker = thanks ? 'For everyone who contributed.' : hero ? `${statText(hero.stat)} ${hero.label.toUpperCase()}` : 'A year built together.'
    drawText(env, kicker, body.x, body.y + body.h * 0.83,
      { size: s(54), weight: 650, baseline: 'middle', alpha: reveal(t, 0.4) }, { maxWidth: textW })
    footer(env, thanks ? note : period)
  }

  function creditPage(env: DrawEnv, scene: Extract<RepoVideoScene, { kind: 'credits' }>, t: number) {
    drawEyebrow(env, `The credits   /   ${String(scene.page + 1).padStart(2, '0')} of ${String(scene.pages).padStart(2, '0')}`,
      body.x, body.y + s(19), { size: s(28), color: accents.pink.main })
    drawText(env, 'Contributors by commits', body.x, body.y + s(98), { size: s(76), weight: 800, baseline: 'middle' }, { maxWidth: body.w })
    const cols = Math.min(creditColumns(aspect), scene.slots), rows = Math.ceil(scene.slots / cols)
    const available = { x: body.x, y: body.y + s(164), w: body.w, h: body.h - s(164) }
    const gridH = Math.min(available.h, rows * s(144) + (rows - 1) * s(14))
    const cells = layout.grid(cols, rows, s(14), { ...available, y: available.y + (available.h - gridH) / 2, h: gridH })
    scene.people.forEach((person, i) => {
      const box = cells[i]!, r = Math.min(box.h * 0.35, s(42))
      withState(env.ctx, () => {
        const p = reveal(t, i * 0.036, 0.32)
        env.ctx.globalAlpha *= p
        env.ctx.translate(0, (1 - p) * s(18))
        drawCard(env, box, { radius: Math.min(box.h / 2, s(28)), sheen: false, border: withAlpha(accents.pink.soft, 0.24) })
        face(env, person, box.x + s(16) + r, box.y + box.h / 2, r)
        const left = s(30) + 2 * r, w = box.w - left - s(13)
        drawTextBlock(env, creditName(person), { x: box.x + left, y: box.y + box.h * 0.06, w, h: box.h * 0.55 },
          { size: s(38), weight: 700 }, { minSize: s(19), maxLines: 2, lineHeight: 1.05, valign: 'middle' })
        drawText(env, `#${person.rank}  ·  ${formatInt(person.commits)} ${plural(person.commits, 'commit')}`, box.x + left, box.y + box.h * 0.77,
          { size: Math.min(s(28), box.h * 0.28), weight: 620, baseline: 'middle', color: accents.pink.soft }, { maxWidth: w })
      })
    })
    footer(env, `${note}  /  Ranked by recorded commits`)
  }

  function finale(env: DrawEnv, scene: Extract<RepoVideoScene, { kind: 'outro' }>, t: number) {
    const mid = body.x + body.w / 2
    drawConfetti(env, t, seed, { kind: 'fall', count: 28, area: layout.full, size: [s(5), s(12)], duration: 5 })
    rest.forEach((person, i) => {
      const b = spots[i]!, p = reveal(t, b.delay, 0.43)
      if (p > 0.01) face(env, person, b.x, b.y + (1 - p) * b.r * 0.38, b.r * (p + 0.10 * Math.sin(Math.PI * p)))
    })
    drawText(env, 'THANK YOU', mid, body.y + body.h * 0.33,
      { size: s(112), weight: 850, color: accents.pink.main, align: 'center', baseline: 'middle' }, { maxWidth: body.w })
    drawText(env, 'to all contributors', mid, body.y + body.h * 0.44,
      { size: s(88), weight: 800, color: theme.text, align: 'center', baseline: 'middle' }, { maxWidth: body.w, minSize: s(34) })
    drawText(env, scene.total ?? 'Built together.', mid, body.y + body.h * 0.52,
      { size: s(50), weight: 650, color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: body.w, minSize: s(24) })
    drawTextBlock(env, stats.repo.fullName, { x: body.x, y: body.y + body.h * 0.58, w: body.w, h: body.h * 0.12 },
      { size: s(64), weight: 700, color: accents.pink.main, align: 'center' }, { minSize: s(20), maxLines: 4, lineHeight: 1.06, valign: 'middle' })
    footer(env, note)
  }

  function paintScene(env: DrawEnv, sc: RepoVideoScene, t: number) {
    switch (sc.kind) {
      case 'intro': return intro(env, t)
      case 'credits': return creditPage(env, sc, t)
      case 'outro': return finale(env, sc, t)
      case 'copilot': {
        drawEyebrow(env, 'The AI teammate', body.x, body.y + body.h * 0.12, { color: accents.purple.soft, size: s(29) })
        drawMascot(env, 'pearl', body.x + body.w * 0.80, body.y + body.h * 0.40, Math.min(body.w * 0.36, body.h * 0.55), { image: pearl, t, glow: 0.2 })
        const first = copilot[0]
        if (first) {
          drawText(env, statText(first.stat), body.x, body.y + body.h * 0.45,
            { size: s(175), weight: 850, color: accents.purple.soft, baseline: 'middle' }, { maxWidth: body.w * 0.57 })
          drawText(env, first.label, body.x, body.y + body.h * 0.66, { size: s(62), weight: 750 }, { maxWidth: body.w })
        }
        drawTextBlock(env, copilot.slice(1).map((m) => `${statText(m.stat)} ${m.label}`).join('  ·  '),
          { x: body.x, y: body.y + body.h * 0.73, w: body.w, h: body.h * 0.22 }, { size: s(38), color: theme.textMuted }, { maxLines: 2 })
        break
      }
      default: {
        const design = sc.kind === 'totals' ? 'ship' : sc.kind === 'rhythm' ? 'pulse' : sc.kind === 'languages' ? 'stack' : 'spotlight'
        drawFeature(env, stats, design, sc.fact, body, reveal(t, 0, 0.85))
        break
      }
    }
    footer(env, `${stats.repo.fullName}  /  ${period}`)
  }

  function renderFrame(ctx: Ctx2D, t: number) {
    const tt = Math.max(0, Math.min(t, duration))
    const scene = scenes.find((sc) => tt < sc.end) ?? scenes[scenes.length - 1]!
    const local = tt - scene.start
    const env = { ctx, theme }
    withState(ctx, () => {
      if (!background) {
        background = createSurface(width, height, { opaque: true })
        drawBackground(surfaceEnv(background, theme), { dots: 0.17, grain: 0, seed })
      }
      ctx.drawImage(background.canvas as CanvasImageSource, 0, 0, width, height)
      drawBrandHeader(env, layout, { label: `Repo Unwrapped  /  ${stats.year}` })
      withState(ctx, () => {
        // Fade through the stock, never through the next headline.
        ctx.globalAlpha *= Math.min(scene.start ? reveal(local, 0, 0.14) : 1, scene.end < duration ? Math.min(1, (scene.end - tt) / 0.12) : 1)
        paintScene(env, scene, local)
      })
      fillRoundRect(ctx, { x: 0, y: 0, w: Math.max(2, width * tt / duration), h: s(5) }, 0, theme.accentSoft)
    })
  }
  return { aspect, size, duration, fps: VIDEO_FPS, scenes, cues: repoVideoCues(scenes), seed, preload, renderFrame }
}
