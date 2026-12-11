import { formatInt, plural } from '../app/fmt.ts'
import { drive, flashback as ink, sunsetInks } from '../brand/colors.ts'
import {
  drawText,
  drawTextBlock,
  easeOutCubic,
  fillRoundRect,
  loadAvatar,
  loadFonts,
  loadLogo,
  progress,
  splitRect,
  videoSizes,
  withAlpha,
  type ImageSource,
  type Rect,
  type VideoAspectId,
} from '../render/index.ts'
import { drawMascot } from '../render/mascot.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { speedType } from '../render/sunset.ts'
import { band, createDrive, dials, enter, line, titleShot, trackTitle, type DriveFrame } from '../video/drive.ts'
import { VIDEO_FPS, type VideoProject } from '../video/types.ts'
import { statText } from './copy.ts'
import { drawFeatureArt, portrait } from './posters.ts'
import {
  collectPortraits,
  creditColumns,
  creditName,
  creditNote,
  planRepoVideo,
  repoCopilotMetrics,
  repoVideoCues,
  repoVideoMetrics,
  type RepoVideoKind,
  type RepoVideoScene,
} from './videoPlan.ts'
import type { RepoStats } from './types.ts'

/** Fill two staggered banks without putting a face behind the headline. Each bank is centered independently. */
function bubblePositions(n: number, area: Rect, seed: number) {
  const bankH = area.h * 0.22
  const rng = mulberry32(seed)
  return Array.from({ length: n }, (_, i) => {
    const bottom = i % 2,
      count = bottom ? Math.floor(n / 2) : Math.ceil(n / 2)
    const cols = Math.min(count, Math.max(1, Math.round(Math.sqrt((count * area.w) / bankH))))
    const rows = Math.ceil(count / cols),
      j = Math.floor(i / 2),
      row = Math.floor(j / cols)
    const pitch = Math.min(area.w / (cols + 0.5), bankH / rows, area.h * 0.18)
    const rowCount = Math.min(cols, count - row * cols)
    return {
      x: area.x + area.w / 2 + ((j % cols) - (rowCount - 1) / 2 + (row % 2 ? 0.2 : -0.2) + (rng() - 0.5) * 0.1) * pitch,
      y: area.y + (bottom ? area.h - bankH / 2 : bankH / 2) + (row - (rows - 1) / 2 + (rng() - 0.5) * 0.12) * pitch,
      r: pitch * (0.37 + 0.09 * rng()),
      delay: rng() * 1.65,
    }
  })
}

export function buildRepoVideoProject(stats: RepoStats, { aspect, kind }: { aspect: VideoAspectId; kind: RepoVideoKind }): VideoProject {
  const { width, height } = videoSizes[aspect],
    size = { width, height }
  const seed = hashSeed(`repo:${stats.repo.fullName}:${stats.year}:${kind}`)
  const { scenes, duration } = planRepoVideo(stats, kind, aspect)
  const metrics = repoVideoMetrics(stats),
    hero = metrics.find((m) => m.stat.value > 0) ?? metrics[0]
  const copilot = repoCopilotMetrics(stats)
  const period = stats.isPartialYear ? `Through ${stats.through} UTC` : String(stats.year)
  const note = creditNote(stats)
  const label = `${stats.demo ? 'SAMPLE  /  ' : ''}${period}  /  ${stats.repo.fullName}`
  const render = createDrive({ size, seed, scenes, year: stats.year, label, cassette: stats.repo.fullName, urban: true })
  const named = scenes.flatMap((scene) => (scene.kind === 'credits' ? scene.people : []))
  const last = scenes.at(-1),
    rest = last?.kind === 'outro' ? last.people : []
  let owner: ImageSource | null = null
  const avatars = new Map<string, ImageSource | null>()
  let spots: ReturnType<typeof bubblePositions> | undefined
  let loaded: Promise<void> | undefined

  function preload() {
    loaded ??= Promise.all([
      loadFonts(),
      loadLogo(),
      loadAvatar(stats.repo.avatarUrl, { size: 384 }).then((v) => {
        owner = v
      }),
      ...collectPortraits(named, rest).map((p) =>
        loadAvatar(p.avatarUrl, { size: 160 }).then((img) => {
          avatars.set(p.login, img)
        }),
      ),
    ]).then(() => undefined)
    return loaded
  }

  function creditPage(frame: DriveFrame, scene: Extract<RepoVideoScene, { kind: 'credits' }>) {
    const { env, L } = frame
    const b = trackTitle(frame, scene.title, ink.cyan)
    const cols = Math.min(creditColumns(aspect), scene.slots),
      rows = Math.ceil(scene.slots / cols)
    const gridH = Math.min(b.h * 0.85, rows * 151)
    const cells = L.grid(cols, rows, 9, { ...b, y: b.y + (b.h * 0.85 - gridH) / 2, h: gridH })
    scene.people.forEach((person, i) =>
      enter(
        frame,
        0.2 + i * 0.07,
        () => {
          const box = cells[i],
            r = Math.min(box.h * 0.365, 45)
          const color = sunsetInks[i % 6]
          fillRoundRect(env.ctx, box, 8, withAlpha(drive.shadow, 0.76))
          env.ctx.fillStyle = color
          env.ctx.fillRect(box.x, box.y, 5, box.h)
          portrait(env, person, avatars.get(person.login) ?? null, box.x + 19 + r, box.y + box.h / 2, r)
          const left = 34 + 2 * r,
            w = box.w - left - 12
          drawTextBlock(
            env,
            creditName(person),
            { x: box.x + left, y: box.y + box.h * 0.02, w, h: box.h * 0.59 },
            { size: Math.min(38, box.h * 0.47), weight: 730 },
            { minSize: 15, maxLines: 2, lineHeight: 1.04, valign: 'middle' },
          )
          drawText(
            env,
            `#${person.rank}  ·  ${formatInt(person.commits)} ${plural(person.commits, 'commit')}`,
            box.x + left,
            box.y + box.h * 0.78,
            { size: Math.min(28, box.h * 0.3), weight: 650, baseline: 'middle', color },
            { maxWidth: w },
          )
        },
        0.34,
      ),
    )
    line(frame, note, band(b, 0.89, 0.1), 27, drive.haze, 530)
  }

  function finale(frame: DriveFrame, scene: Extract<RepoVideoScene, { kind: 'outro' }>) {
    const { env, body: b } = frame
    const crowd = band(b, 0, 0.9)
    const positions = (spots ??= bubblePositions(rest.length, crowd, seed))
    rest.forEach((person, i) => {
      const { x, y, r, delay } = positions[i]
      const p = easeOutCubic(progress(frame.lt, delay, delay + 0.43))
      if (p > 0.01)
        portrait(env, person, avatars.get(person.login) ?? null, x, y + (1 - p) * r * 0.38, r * (p + 0.1 * Math.sin(Math.PI * p)))
    })
    const title = rest.length ? band(crowd, 0.23, 0.54) : band(crowd, 0.08, 0.82)
    speedType(env, 'THANK YOU', band(title, 0, 0.31), Math.min(156, title.h * 0.34))
    line(frame, 'to all contributors', band(title, 0.33, 0.19), 70, ink.paper, 770)
    enter(frame, 0.53, () => line(frame, scene.total ?? 'Built together.', band(title, 0.55, 0.16), 46, ink.pink))
    enter(frame, 0.91, () =>
      drawTextBlock(
        env,
        stats.repo.fullName,
        band(title, 0.72, 0.28),
        { size: 48, weight: 690, color: ink.cyan },
        { minSize: 16, maxLines: 4, lineHeight: 1.03, valign: 'middle' },
      ),
    )
    line(frame, note, band(b, 0.92, 0.08), 27, drive.haze, 530)
  }

  function paint(frame: DriveFrame) {
    const sc = scenes[frame.index]
    const { env, lt } = frame
    switch (sc.kind) {
      case 'intro': {
        const sub =
          kind === 'thanks'
            ? 'For everyone who contributed.'
            : hero
              ? `${statText(hero.stat)} ${hero.label === 'PRs merged' ? hero.label : hero.label.toLowerCase()}`
              : 'A year built together.'
        return titleShot(frame, { year: stats.year, title: stats.repo.name, avatar: owner, name: stats.repo.owner, sub, repo: true })
      }
      case 'credits':
        return creditPage(frame, sc)
      case 'outro':
        return finale(frame, sc)
      case 'copilot': {
        const b = trackTitle(frame, 'Built with Copilot', ink.lilac)
        const [lead, mark] = splitRect(band(b, 0.06, 0.52), [2, 1], 20, 'x')
        drawMascot(env, 'pearl', mark.x + mark.w / 2, mark.y + mark.h / 2, Math.min(mark.w, mark.h), { t: lt, glow: 0.16 })
        const [first, ...more] = copilot
        if (first) {
          speedType(env, statText(first.stat), band(lead, 0, 0.66), Math.min(206, lead.h * 0.72), ink.paper)
          line(frame, first.label, band(lead, 0.71, 0.24), 53, ink.lilac, 720)
        }
        if (more.length)
          dials(
            frame,
            more.map((m) => ({ value: statText(m.stat), label: m.label })),
            band(b, 0.65, 0.29),
            more.length,
            0.85,
          )
        return
      }
      default: {
        const design = sc.kind === 'totals' ? 'ship' : sc.kind === 'rhythm' ? 'pulse' : sc.kind === 'languages' ? 'stack' : 'spotlight'
        const color = { ship: ink.gold, pulse: ink.cyan, stack: ink.lilac, spotlight: ink.pink }[design]
        const b = trackTitle(frame, sc.title, color)
        const wide = b.w / b.h > 2.1
        const [type, art] = splitRect(b, [1, 0.92], 18, wide ? 'x' : 'y')
        speedType(env, sc.fact.value, band(type, 0, 0.48), Math.min(type.h * 0.56, 204), ink.paper)
        line(frame, sc.fact.label, band(type, 0.51, 0.24), 58, color, 780)
        enter(frame, 0.69, () => line(frame, sc.fact.detail, band(type, 0.78, 0.2), 35))
        enter(frame, 0.34, (p) => drawFeatureArt(env, stats, design, art, color, p), 1.51)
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
    musicStyle: 'daily-driver',
    preload,
    renderFrame: (ctx, t) => render(ctx, t, paint),
  }
}
