import { beforeAll, describe, expect, it, vi } from 'vitest'
import { type ImageSizeId, type ThemeId, defaultCardTheme, imageSizes, makeLayout, themes } from '../render/index.ts'
import type { RenderEnv } from '../render/index.ts'
import { renderRepoCard, repoCardSizes } from '../repo/card.ts'
import { demoRepoStats } from '../repo/demo.ts'
import { atLeast, exact } from '../repo/stat.ts'
import { cardKinds, getCard, resolveTheme } from './registry.ts'
import { type EdgeDatasetName, edgeDataset, edgeDatasetNames } from './edgeDatasets.ts'

interface Text {
  text: string
  left: number
  right: number
  size: number
}

/** A recording 2D context: deterministic text metrics (0.56em per char), everything else is a no-op. */
function recordingCtx(): { ctx: CanvasRenderingContext2D; texts: Text[] } {
  const texts: Text[] = []
  const state: Record<string, unknown> = { font: '10px sans-serif', textAlign: 'left', globalAlpha: 1 }
  const sizeOf = (): number => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 10)
  const width = (t: string): number => [...t].length * sizeOf() * 0.56
  const gradient = { addColorStop: () => undefined }
  const methods: Record<string, (...a: unknown[]) => unknown> = {
    measureText: (t) => ({ width: width(String(t)), actualBoundingBoxAscent: sizeOf() * 0.75, actualBoundingBoxDescent: sizeOf() * 0.2 }),
    fillText: (t, x, _y, maxWidth) => {
      const w = typeof maxWidth === 'number' ? Math.min(width(String(t)), maxWidth) : width(String(t))
      const align = String(state.textAlign)
      const left = align === 'center' ? (x as number) - w / 2 : align === 'right' || align === 'end' ? (x as number) - w : (x as number)
      texts.push({ text: String(t), left, right: left + w, size: sizeOf() })
    },
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => null,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray((w as number) * (h as number) * 4), width: w, height: h }),
  }
  const ctx = new Proxy(state, {
    get: (target, prop: string) => (prop in methods ? methods[prop] : prop in target ? target[prop] : () => undefined),
    set: (target, prop: string, value) => {
      target[prop] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts }
}

const sizes = Object.keys(imageSizes) as ImageSizeId[]
const BAD = /NaN|undefined|Infinity|\[object|\bnull\b/

beforeAll(() => {
  // Background layers allocate scratch canvases/Path2D; give them a throwaway recorder.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => recordingCtx().ctx) as never)
  if (typeof Path2D === 'undefined') {
    vi.stubGlobal(
      'Path2D',
      class {
        moveTo(): void {}
        arc(): void {}
        rect(): void {}
        roundRect(): void {}
        lineTo(): void {}
        closePath(): void {}
      },
    )
  }
})

function renderTexts(kind: (typeof cardKinds)[number], size: ImageSizeId, data: EdgeDatasetName, theme: ThemeId = defaultCardTheme): { texts: Text[]; width: number } {
  const def = getCard(kind)
  const stats = edgeDataset(data)
  const { ctx, texts } = recordingCtx()
  const { width, height } = imageSizes[size]
  const env: RenderEnv = { ctx, size: { width, height }, theme: resolveTheme(def, theme, stats), dpr: 1 }
  def.draw(env, stats, makeLayout(env.size))
  return { texts, width }
}

describe('card text stays inside the canvas and never prints NaN/undefined', () => {
  for (const data of edgeDatasetNames) {
    it.each([defaultCardTheme, 'dark', 'vhs', 'polaroid'] as const)(`${data}, %s: all ${cardKinds.length} cards x 4 sizes`, (theme) => {
      const problems: string[] = []
      for (const kind of cardKinds) {
        for (const size of sizes) {
          const { texts, width } = renderTexts(kind, size, data, theme)
          expect(texts.length).toBeGreaterThan(3)
          if (!texts.some((t) => t.text === 'GitHubFlashback.com')) problems.push(`${data}/${kind}/${size}: missing or truncated site address`)
          for (const t of texts) {
            const where = `${data}/${kind}/${size} "${t.text}"`
            if (BAD.test(t.text)) problems.push(`${where}: bad text`)
            if (!Number.isFinite(t.left) || !Number.isFinite(t.right)) problems.push(`${where}: non-finite position`)
            else if (t.left < -1 || t.right > width + 1) problems.push(`${where}: ${t.left.toFixed(0)}..${t.right.toFixed(0)} outside 0..${width}`)
          }
        }
      }
      expect(problems).toEqual([])
    })
  }
})

describe('languages card', () => {
  it('draws each language as its share of a full turn and includes it in the key', () => {
    const stats = edgeDataset('heavy')
    const def = getCard('languages')
    const { ctx, texts } = recordingCtx()
    const env: RenderEnv = { ctx, size: imageSizes.landscape, theme: themes.dark, dpr: 1 }
    let sweep = 0
    const sweeps = new Map<string, number>()
    ctx.arc = (_x, _y, _r, start, end) => { sweep = end - start }
    ctx.stroke = () => { if (typeof ctx.strokeStyle === 'string') sweeps.set(ctx.strokeStyle, sweep) }
    def.draw(env, stats, makeLayout(env.size))

    for (const language of stats.languages) {
      expect(sweeps.get(language.color)).toBeCloseTo(language.share * 2 * Math.PI)
      expect(texts.some((t) => t.text === language.name)).toBe(true)
    }
  })

  describe('Repo Crew card', () => {
    it.each(repoCardSizes)('fits every identified profile without inventing faces for a partial total (%s)', async (size) => {
      const stats = demoRepoStats(2024)
      const people = Array.from({ length: 92 }, (_, i) => ({ login: `q-${i}`, url: '', avatarUrl: null, commits: 1, firstTime: false }))
      stats.people = { ...stats.people, contributors: exact(people), truncated: true }
      stats.totals.contributors = atLeast(130)
      const { ctx, texts } = recordingCtx()
      const faces: { x: number; y: number; r: number }[] = []
      // Record filled portrait circles, not the clipping path of the striped sun.
      let circle: (typeof faces)[number] | undefined
      ctx.beginPath = () => { circle = undefined }
      ctx.arc = (x, y, r) => { circle = { x, y, r } }
      ctx.fill = () => { if (circle) faces.push(circle) }
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValueOnce(ctx)

      const { alt, width, height } = await renderRepoCard({ stats, size, design: 'crew', dom: true })
      expect(alt).toMatch(/130\+ contributors.*Partial contributor list.*92 identified profiles/)
      expect(texts.map((t) => t.text)).toContain('GitHubFlashback.com')
      expect(texts.filter((t) => t.text === 'Q')).toHaveLength(people.length)
      expect(faces).toHaveLength(people.length)
      expect(faces.every(({ x, y, r }) => r >= 16 && x - r >= 0 && x + r <= width && y - r >= 0 && y + r <= height)).toBe(true)
      expect(faces.every((a, i) => faces.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r))).toBe(true)
    })
  })

  it('combines overflow from a saved mix with Other without losing its share', () => {
    const stats = edgeDataset('heavy')
    stats.languages = Array.from({ length: 10 }, (_, i) => ({
      name: i === 9 ? 'Other' : `Lang ${i + 1}`, share: 0.1, color: '#808080', repoCount: 1,
    }))
    const alt = getCard('languages').alt(stats)
    expect(alt).toContain('Lang 6 10%, and Other 40%')
    expect(alt).not.toContain('Lang 7')
  })
})

describe('years and boost cards', () => {
  it('clamp a very long pull request title to ellipsized lines inside the canvas', () => {
    expect(renderTexts('boost', 'landscape', 'boost-long').texts.some((t) => t.text.endsWith('…'))).toBe(true)
    for (const size of sizes) {
      const { texts, width } = renderTexts('boost', size, 'boost-long')
      expect(texts.every((t) => t.right <= width + 1)).toBe(true)
    }
  })

  it('boost prints only the fields that exist', () => {
    const joined = (data: EdgeDatasetName): string => sizes.flatMap((s) => renderTexts('boost', s, data).texts.map((t) => t.text)).join('|')
    const sparse = joined('boost-sparse')
    expect(sparse).toContain('12')
    expect(sparse).toContain('−40')
    expect(sparse).not.toMatch(/reactions|Biggest pull request|discussions/i)
    expect(sparse).not.toMatch(/Changes requested/)
    expect(joined('boost')).toMatch(/Biggest pull request/i)
  })

  it('years draws a designed state when there is no history and labels the selected year', () => {
    const year = edgeDataset('heavy').year
    for (const size of sizes) {
      expect(renderTexts('years', size, 'years-none').texts.map((t) => t.text).join('|')).toMatch(/Just getting started/)
      const labels = renderTexts('years', size, 'heavy').texts.map((t) => t.text)
      expect(labels.includes(String(year)) || labels.includes(`’${String(year).slice(-2)}`)).toBe(true)
    }
  })
})

describe('theme coverage', () => {
  it.each(['vhs', 'polaroid'] as const)('prints the actual cutoff and qualified totals on the %s cover', (theme) => {
    const stats = edgeDataset('partial-year')
    stats.totals.contributions = { value: 123, provenance: 'estimated' }
    stats.totals.reviews = { value: 0, provenance: 'unavailable' }
    for (const size of sizes) {
      const { ctx, texts } = recordingCtx()
      const env = { ctx, size: imageSizes[size], theme: themes[theme], dpr: 1 }
      getCard('summary').draw(env, stats, makeLayout(env.size))
      const labels = texts.map((item) => item.text)
      expect(labels).toContain('≈123')
      expect(labels).toContain('n/a')
      expect(labels.join(' ')).toMatch(/Through Mar 9/)
      expect(labels.join(' ')).not.toMatch(/DEC 31/)
    }
  })

  it('repos without star count or language render no "0" star badge', () => {
    for (const size of sizes) {
      const { texts } = renderTexts('repos', size, 'unknown-repos')
      expect(texts.filter((t) => t.text.trim() === '0' || /^★/.test(t.text))).toEqual([])
    }
  })

  it('copilot always resolves to pearl and others honour the requested theme', () => {
    const stats = edgeDataset('heavy')
    expect(resolveTheme(getCard('copilot'), 'light', stats).id).toBe('pearl')
    expect(resolveTheme(getCard('summary'), 'light', stats)).toBe(themes.light)
  })
})
