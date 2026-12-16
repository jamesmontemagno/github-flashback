import { formatInt, plural } from '../app/fmt.ts'
import { flashback as ink, sunsetInks } from '../brand/colors.ts'
import {
  band,
  drawAvatar,
  drawConfetti,
  drawText,
  drawTextBlock,
  easeOutBack,
  easeOutCubic,
  gridRects,
  insetRect,
  loadAvatar,
  loadFonts,
  loadLogo,
  measureText,
  progress,
  videoSizes,
  withAlpha,
  withState,
  type ImageSource,
  type Rect,
  type VideoAspectId,
} from '../render/index.ts'
import { drawMascot, loadCopilotHead } from '../render/mascot.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { forest, signPrint } from '../render/instant.ts'
import { VIDEO_FPS, type VideoProject } from '../video/types.ts'
import { createAlbum, line, photoPair, printStripes, tilt, type AlbumFrame } from './album.ts'
import { isKnown, statText } from './copy.ts'
import { creditName } from './credits.ts'
import { drawFeatureArt, portrait } from './posters.ts'
import { drawStarHistory } from './drawStarHistory.ts'
import {
  FINALE_CHORD_AT,
  creditColumns,
  creditNote,
  planRepoVideo,
  repoCopilotMetrics,
  repoMusicStyle,
  repoVideoCues,
  repoVideoMetrics,
  type RepoVideoKind,
  type RepoVideoScene,
} from './videoPlan.ts'
import type { RepoStats } from './types.ts'

/** Small crews share one big row. Larger ones frame the title, with evenly filled, staggered rows. */
function crowdLayout(count: number, area: Rect, seed: number) {
  const oneRow = count <= 6
  const banks = oneRow ? [band(area, 0, 0.39)] : [band(area, 0, 0.23), band(area, 0.77, 0.23)]
  const title = !count ? band(area, 0.08, 0.82) : oneRow ? band(area, 0.42, 0.57) : band(area, 0.25, 0.5)
  const rows = oneRow ? 1 : Math.max(1, Math.round(Math.sqrt((count * banks[0].h) / (banks.length * area.w))))
  const lanes = rows * banks.length
  const rng = mulberry32(seed)
  const spots = Array.from({ length: count }, (_, i) => {
    const lane = i % lanes
    const bank = banks[lane % banks.length]
    const row = Math.floor(lane / banks.length)
    const col = Math.floor(i / lanes)
    const cols = Math.ceil((count - lane) / lanes)
    const shift = rows === 1 ? 0 : row % 2 ? 0.2 : -0.2
    const h = bank.h / rows
    const w = Math.min(bank.w / (cols + 2 * Math.abs(shift)), h * 1.45)
    const u = (col + 0.5) / cols
    const scale = count === 1 ? 0.43 : 0.3 + 0.06 * ((col + lane + 1) % 3) + rng() * 0.01
    return {
      x: bank.x + bank.w / 2 + (col - (cols - 1) / 2 + shift) * w,
      y: bank.y + (row + 0.5) * h,
      w,
      h,
      radius: Math.min(w, h) * scale,
      color: sunsetInks[(col + lane * 3) % sunsetInks.length],
      delay: Math.abs(u - 0.5) * 1.5 + rng() * 0.16,
      phase: (lane % 2 ? -1 : 1) * u * Math.PI * 2 + row * 1.3 + rng() * 0.5,
    }
  })
  return { banks, title, spots }
}

export function buildRepoVideoProject(stats: RepoStats, { aspect, kind }: { aspect: VideoAspectId; kind: RepoVideoKind }): VideoProject {
  const { width, height } = videoSizes[aspect],
    size = { width, height }
  const seed = hashSeed(`repo:${stats.repo.fullName}:${stats.year}:${kind}`)
  const { scenes, duration, portraits, people } = planRepoVideo(stats, kind, aspect)
  const metrics = repoVideoMetrics(stats),
    hero = metrics.find((m) => m.stat.value > 0) ?? metrics[0]
  const copilot = repoCopilotMetrics(stats)
  const period = stats.isPartialYear ? `Through ${stats.through} UTC` : String(stats.year)
  const note = creditNote(stats)
  const label = `${stats.demo ? 'SAMPLE  /  ' : ''}${period}  /  ${stats.repo.fullName}`
  const activity = stats.activity
  const weekly = isKnown(activity.weekly) ? activity.weekly.value.map((week) => week.commits) : []
  const album = createAlbum(size, aspect, stats.year, label, scenes, weekly)
  const newcomers = people.filter((p) => p.firstTime)
  let owner: ImageSource | null = null
  const avatars = new Map<string, ImageSource | null>()
  let crowd: ReturnType<typeof crowdLayout> | undefined
  let loaded: Promise<void> | undefined

  function preload() {
    loaded ??= Promise.all([
      loadFonts(),
      loadLogo(),
      loadCopilotHead(),
      loadAvatar(stats.repo.avatarUrl, { size: 384 }).then((v) => {
        owner = v
      }),
      ...portraits.map((p) =>
        loadAvatar(p.avatarUrl, { size: 160 }).then((img) => {
          avatars.set(p.login, img)
        }),
      ),
    ]).then(album.preload)
    return loaded
  }

  function creditPage({ env, body, lt }: AlbumFrame, scene: Extract<RepoVideoScene, { kind: 'credits' }>) {
    const { ctx } = env
    const header = band(body, 0, 0.13)
    signPrint(env, scene.heading, { ...header, w: header.w - 350 }, 61, ink.paper)
    printStripes(ctx, { ...header, w: header.w - 150 })
    drawText(env, `${scene.page + 1} / ${scene.pages}`, body.x + body.w, header.y + header.h * 0.66,
      { family: 'mono', size: 36, align: 'right', color: ink.gold, weight: 790 })
    const rows = Math.ceil(scene.slots / creditColumns(aspect))
    const cols = Math.ceil(scene.slots / rows)
    const space = band(body, 0.16, 0.74)
    const h = Math.min(space.h, rows * 207)
    const cells = gridRects({ ...space, y: space.y + (space.h - h) / 2, h }, cols, rows, 16)
    scene.people.forEach((person, i) => {
      const at = 0.2 + i * 0.07
      const land = easeOutBack(progress(lt, at, at + 0.48), 1.1)
      if (!land) return
      const box = cells[i]
      if (Math.floor(i / cols) === rows - 1) box.x += (cells.length - scene.people.length) * (box.w + 16) / 2
      const side = Math.min(box.h - 20, box.w * 0.26, 152)
      const r = side / 2
      const x = box.x + 10 + r, y = box.y + box.h / 2
      withState(ctx, () => {
        const angle = i % 2 ? 1 : -1
        ctx.translate(angle * (1 - land) * 95, 40 * (1 - land))
        tilt(ctx, box, angle * (0.009 + 0.11 * (1 - land)), 0.65 + land * 0.35)
        ctx.fillStyle = withAlpha(forest, 0.5)
        ctx.fillRect(box.x + 5, box.y + 7, box.w, box.h)
        ctx.fillStyle = ink.paper
        ctx.fillRect(box.x, box.y, box.w, box.h)
        ctx.fillStyle = forest
        ctx.fillRect(x - r, y - r, side, side)
        const develop = easeOutCubic(progress(lt, at, at + 0.63))
        portrait(env, person, avatars.get(person.login) ?? null, x, y, r * 0.91)
        ctx.fillStyle = withAlpha(ink.cream, 1 - develop)
        ctx.fillRect(x - r, y - r, side, side)
        const left = box.x + side + 27, w = box.x + box.w - left - 15
        const name = creditName(person)
        const lines = Math.min(3, Math.ceil(measureText(env, name, { size: 22, weight: 770 }) / w))
        const nameBox = person.rank === undefined ? band(box, 0.05, 0.9) : band(box, 0.03, 0.6)
        drawTextBlock(env, name, { ...nameBox, x: left, w },
          { size: Math.min(42, box.h * 0.32), weight: 770, color: ink.ink },
          { minSize: 12, maxLines: lines, lineHeight: 1.04, valign: 'middle' })
        if (person.rank !== undefined) {
          drawText(env, `#${person.rank} · ${formatInt(person.commits)} ${plural(person.commits, 'commit')}`,
            left, box.y + box.h * 0.78, { size: Math.min(28, box.h * 0.245), weight: 700, baseline: 'middle',
              family: 'mono', color: i % 2 ? ink.deepOrange : ink.deepCyan }, { maxWidth: w })
        }
      })
    })
    line(env, note, band(body, 0.925, 0.075), 27, ink.cream, 550)
  }

  function finale(frame: AlbumFrame, scene: Extract<RepoVideoScene, { kind: 'outro' }>) {
    const { env, body: b, lt } = frame
    const { banks, title, spots } = (crowd ??= crowdLayout(scene.people.length, band(b, 0.01, 0.89), seed))
    const { ctx } = env
    const cheer = Math.max(0, lt - FINALE_CHORD_AT)
    withState(ctx, () => {
      if (!spots.length) return
      banks.forEach((bank, i) => {
        drawConfetti(env, lt, seed + i, {
          kind: 'twinkle', area: insetRect(bank, 16), colors: sunsetInks, shapes: ['spark'], count: 16, size: [9, 22], duration: 1.9,
        })
      })
      scene.people.forEach((person, i) => {
        const spot = spots[i]
        const pop = easeOutBack(progress(lt, spot.delay, spot.delay + 0.6), 2)
        const wave = Math.cos(cheer * 3.6 - spot.phase)
        const r = spot.radius * (0.24 + 0.76 * pop) * (0.96 + 0.08 * wave)
        // Let each portrait dance only in its own spare space, even at the peak of the bounce.
        const x = spot.x + Math.min(spot.w / 2 - r, spot.w * 0.08) * Math.sin(cheer * 2.3 + spot.phase)
        const y = spot.y - Math.min(spot.h / 2 - r, spot.h * 0.24) * wave
        const paper = { x: x - r * 0.8, y: y - r * 0.87, w: r * 1.6, h: r * 1.74 }
        withState(ctx, () => {
          tilt(ctx, paper, 0.13 * Math.sin(spot.phase + cheer * 1.38))
          ctx.fillStyle = ink.paper
          ctx.fillRect(paper.x, paper.y, paper.w, paper.h)
          ctx.fillStyle = forest
          ctx.fillRect(x - r * 0.71, y - r * 0.78, r * 1.42, r * 1.42)
          ctx.fillStyle = spot.color
          ctx.fillRect(x - r * 0.35, y + r * 0.69, r * 0.7, r * 0.1)
          portrait(env, person, avatars.get(person.login) ?? null, x, y - r * 0.07, r * 0.676)
        })
      })
    })
    const message = insetRect(title, { left: title.w * 0.04, right: title.w * 0.04 })
    frame.print(message, -0.013, scene.total ?? 'Built together.', (photo) => {
      ctx.fillStyle = withAlpha(forest, 0.58)
      ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
      const area = insetRect(photo, { left: 18, right: 18 })
      const pulse = 1 + Math.sin(Math.PI * progress(cheer, 0, 0.7)) * 0.06
      line(env, 'THANK YOU', band(area, 0.01, 0.39), 165 * pulse, ink.gold, 880)
      line(env, 'to all contributors', band(area, 0.41, 0.2), 65, ink.paper, 750)
      drawTextBlock(env, stats.repo.fullName, band(area, 0.64, 0.31),
        { size: Math.min(48, title.h * 0.15), weight: 640, color: ink.paper, align: 'center', alpha: easeOutCubic(progress(lt, 0.55, 1.2)) },
        { minSize: 15, maxLines: 4, lineHeight: 1.04, valign: 'middle' })
    })
    line(env, note, band(b, 0.92, 0.08), 27, ink.cream, 550)
  }

  function paint(frame: AlbumFrame) {
    const sc = scenes[frame.index]
    const { env, body, lt } = frame
    switch (sc.kind) {
      case 'intro': {
        const sub =
          kind === 'thanks'
            ? 'For everyone who contributed.'
            : hero
              ? `${statText(hero.stat)} ${hero.label === 'PRs merged' ? hero.label : hero.label.toLowerCase()}`
              : 'A year built together.'
        const caption = kind === 'thanks' ? `The ${stats.year} crew` : `${stats.year} Flashback`
        return frame.print(insetRect(body, 30), -0.022, caption, (photo) => {
          const { ctx } = env
          const title = insetRect(photo, { left: 35, right: 35 })
          const shade = ctx.createLinearGradient(0, photo.y, 0, photo.y + photo.h)
          shade.addColorStop(0, withAlpha(forest, 0.75))
          shade.addColorStop(0.44, withAlpha(forest, 0.72))
          shade.addColorStop(0.59, withAlpha(forest, 0))
          shade.addColorStop(0.86, withAlpha(forest, 0.12))
          shade.addColorStop(1, withAlpha(forest, 0.9))
          ctx.fillStyle = shade
          ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
          const r = Math.min(49, title.h * 0.067)
          drawAvatar(env, owner, title.x + r, title.y + r * 1.55, r, { monogram: stats.repo.owner, ringColor: ink.cream })
          drawText(env, stats.repo.owner, title.x + 2 * r + 16, title.y + r * 1.55,
            { size: 39, weight: 650, baseline: 'middle' }, { maxWidth: title.w - 2 * r - 26, minSize: 15 })
          const lines = Math.min(4, Math.ceil(measureText(env, stats.repo.name, { size: 57, weight: 860 }) / title.w))
          drawTextBlock(env, stats.repo.name, band(title, 0.195, 0.29),
            { size: Math.min(162, title.h * 0.215), weight: 860, align: 'center' },
            { minSize: 17, maxLines: lines, lineHeight: 1.04, valign: 'middle' })
          line(env, sub, band(title, 0.81, 0.17), 62, ink.paper, 720)
        })
      }
      case 'credits':
        return creditPage(frame, sc)
      case 'outro':
        return finale(frame, sc)
      case 'stars':
        return frame.print(insetRect(body, 30), -0.015, sc.title, (photo) => {
          env.ctx.fillStyle = withAlpha(forest, 0.86)
          env.ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
          drawStarHistory(env, insetRect(photo, Math.min(photo.w, photo.h) * 0.045), stats.starHistory, stats.year, easeOutCubic(progress(lt, 0.65, 2.4)))
        })
      case 'copilot': {
        const [first, ...more] = copilot
        if (!first) return
        return photoPair(frame, sc.title, 'GitHub Copilot', statText(first.stat), first.label, (art, p) => {
          const { ctx } = env
          ctx.fillStyle = withAlpha(ink.plum, 0.45)
          ctx.fillRect(art.x, art.y, art.w, art.h)
          const mark = band(art, 0, more.length ? 0.44 : 1)
          drawMascot(env, 'pearl', art.x + art.w / 2, mark.y + mark.h / 2, mark.h * p, { t: lt, glow: 0.45 })
          more.forEach(({ stat, label }, i) => {
            const row = band(art, 0.45 + 0.55 * i / more.length, 0.55 / more.length)
            const size = Math.min(31, row.h * 0.58)
            const y = row.y + row.h / 2
            drawText(env, label, row.x, y, { size, weight: 580, baseline: 'middle' }, { maxWidth: row.w * 0.67 })
            drawText(env, statText(stat), row.x + row.w, y, { size, color: ink.lilac, weight: 800, align: 'right', baseline: 'middle' }, { maxWidth: row.w * 0.3 })
          })
        })
      }
      default: {
        const design = sc.kind === 'spotlight' ? sc.fact.art : sc.kind === 'totals' ? 'ship' : sc.kind === 'rhythm' ? 'pulse' : 'stack'
        const color = { ship: ink.gold, pulse: ink.cyan, stack: ink.lilac, spotlight: ink.pink, crew: ink.pink, pace: ink.coral }[design]
        return photoPair(frame, sc.title, sc.fact.detail, sc.fact.value, sc.fact.label, (art, p) => {
          const picture = design === 'crew' && !newcomers.length ? 'spotlight' : design
          drawFeatureArt(env, stats, picture, art, color, p, newcomers, avatars)
        })
      }
    }
  }
  return {
    aspect,
    size,
    duration,
    fps: VIDEO_FPS,
    scenes,
    cues: repoVideoCues(scenes),
    seed,
    musicStyle: repoMusicStyle(stats, kind),
    preload,
    renderFrame: (ctx, t) => album.render(ctx, t, paint),
  }
}
