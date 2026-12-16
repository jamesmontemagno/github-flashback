import { Button, CarouselPagination, Heading } from '@primer/react-brand/esm'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { imageSizes } from '../render/types.ts'
import { defaultCardTheme, themes } from '../render/themes.ts'
import { CardOptionChips } from '../cards/CardOptionChips.tsx'
import { downloadBlob } from '../cards/export.ts'
import { NetworkGlyph } from '../share/icons.tsx'
import { buildNetworkIntent, networks } from '../share/intents.ts'
import type { NetworkId } from '../share/intents.ts'
import { copyImage, copyPlainText } from '../share/flow.ts'
import '../share/SharePanel.css'
import '../cards/CardsGallery.css'
import { renderRepoCard, repoCardSizeLabels, repoCardSizes, repoCardThemes, type RepoCardSize, type RepoCardTheme } from './card.ts'
import { repoFileName, repoLink, repoZipFileName } from './copy.ts'
import { repoDesignCopy, repoDesigns, repoHighlight, type RepoDesign } from './highlights.ts'
import type { RepoStats } from './types.ts'

const NETWORKS: NetworkId[] = ['x', 'linkedin', 'bluesky', 'threads']
const themeOptions = repoCardThemes.map((value) => ({ value, label: themes[value].label }))
const sizeOptions = repoCardSizes.map((value) => ({
  value,
  label: repoCardSizeLabels[value],
  title: `${imageSizes[value].width} × ${imageSizes[value].height}`,
}))
export default function RepoShare({ stats }: { stats: RepoStats }) {
  const [size, setSize] = useState<RepoCardSize>('landscape')
  const [theme, setTheme] = useState<RepoCardTheme>(defaultCardTheme)
  const [picked, setPicked] = useState<RepoDesign>('yearbook')
  const available = useMemo(() => repoDesigns.filter(({ id }) => id === 'yearbook' || (
    id === 'stars' ? stats.starHistory?.year || stats.starHistory?.lifetime : repoHighlight(stats, id)
  )), [stats])
  const index = Math.max(0, available.findIndex((d) => d.id === picked))
  const { id: design, name } = available[index]!
  const [status, setStatus] = useState('')
  const [zip, setZip] = useState<{ done: number; total: number } | null>(null)
  const [preview, setPreview] = useState<{ key: object; state: 'ready' | 'failed' } | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const blobs = useRef(new WeakMap<RepoStats, Map<string, Promise<Blob>>>())

  const link = useMemo(() => repoLink(stats), [stats])
  const copy = useMemo(() => repoDesignCopy(stats, design), [stats, design])
  const text = `${copy.text} ${link}`, alt = copy.alt
  const dims = imageSizes[size]
  // Keep the last image hidden until the render for this selection finishes.
  const previewKey = useMemo(() => ({ stats, size, design, theme }), [stats, size, design, theme])
  const previewState = preview?.key === previewKey ? preview.state : 'loading'

  const getBlob = useCallback(
    (s: RepoCardSize, d: RepoDesign = design): Promise<Blob> => {
      const key = `${d}:${s}:${theme}`
      let report = blobs.current.get(stats)
      if (!report) {
        report = new Map()
        blobs.current.set(stats, report)
      }
      let p = report.get(key)
      if (!p) {
        p = renderRepoCard({ stats, size: s, design: d, theme }).then((r) => r.blob())
        p.catch(() => report.delete(key))
        report.set(key, p)
      }
      return p
    },
    [stats, design, theme],
  )

  // Match the display density for the preview; warm the standard-size PNG separately.
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      const density = Math.min(3, window.devicePixelRatio || 1)
      const pixels = Math.max(720, Math.ceil((host.current?.getBoundingClientRect().width ?? 0) * density))
      void renderRepoCard({ stats, size, design, theme, scale: pixels / imageSizes[size].width, dom: true })
        .then((r) => {
          if (cancelled || !host.current) return
          const canvas = r.canvas as HTMLCanvasElement
          canvas.className = 'cg-canvas'
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', r.alt)
          host.current.replaceChildren(canvas)
          setPreview({ key: previewKey, state: 'ready' })
          window.setTimeout(() => {
            if (!cancelled) void getBlob(size).catch(() => undefined)
          }, 50)
        })
        .catch(() => {
          if (!cancelled) setPreview({ key: previewKey, state: 'failed' })
        })
    }, 30)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [stats, size, design, theme, getBlob, previewKey])

  const fileName = repoFileName(stats, size, design, theme)
  const intentFor = (n: NetworkId) => buildNetworkIntent(n, { text, url: link })

  const onDownloadAll = async () => {
    setZip({ done: 0, total: available.length })
    setStatus('')
    try {
      const files: Record<string, Uint8Array> = {}
      for (const [i, card] of available.entries()) {
        const blob = await getBlob(size, card.id)
        files[repoFileName(stats, size, card.id, theme)] = new Uint8Array(await blob.arrayBuffer())
        setZip({ done: i + 1, total: available.length })
        await new Promise((resolve) => window.setTimeout(resolve, 0))
      }
      const { zipSync } = await import('fflate')
      const data = zipSync(files, { level: 0 })
      downloadBlob(new Blob([data as BlobPart], { type: 'application/zip' }), repoZipFileName(stats, size, theme))
      setStatus('ZIP download started.')
    } catch {
      setStatus('Could not download all cards. Try Download PNG instead.')
    } finally {
      setZip(null)
    }
  }

  const onNetwork = (n: NetworkId) => {
    const info = networks[n]
    if (info.imagePaste) {
      void copyImage(getBlob(size)).then((ok) =>
        setStatus(ok ? `Image copied. Paste it into your ${info.label} post (⌘/Ctrl+V).` : `Opened ${info.label}. Use Download PNG to attach your card.`),
      )
    } else {
      void copyPlainText(text).then((ok) => setStatus(ok ? `Opened ${info.label}. Your post text is copied if you want to add it.` : `Opened ${info.label}.`))
    }
  }

  const onCopyImage = async () => {
    const ok = await copyImage(getBlob(size))
    setStatus(ok ? 'Image copied to your clipboard.' : 'Image copy is not supported here. Use Download PNG.')
  }
  const onDownload = async () => {
    try {
      downloadBlob(await getBlob(size), fileName)
      setStatus('Download started.')
    } catch {
      setStatus('Could not create the image.')
    }
  }

  return (
    <div className="cg rp-share" data-testid="repo-share">
      <div className="cg-carousel" role="group" aria-roledescription="carousel" aria-label="Shareable repository cards">
        <div className="cg-card-head">
          <Heading as="h3" size="5" className="cg-card-title">Shareable card: {name}</Heading>
        </div>
        <div className="cg-slide rp-share__slide" role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${available.length}`}>
          {previewState === 'loading' && <span className="sp-skeleton" aria-hidden="true" />}
          <div ref={host} className="cg-stage" style={{ visibility: previewState === 'ready' ? 'visible' : 'hidden' }} />
          {previewState === 'failed' && <p className="sp-help rp-share__failed">The card preview isn’t available in this browser. Your numbers above are still shareable.</p>}
        </div>
        <p className="wr-sr-only" role="status" aria-live="polite" aria-atomic="true">
          Card {index + 1} of {available.length}: {name}
        </p>
        <CarouselPagination
          className="cg-pagination"
          aria-label="Shareable repository cards"
          itemCount={available.length}
          activeIndex={index}
          loop
          labels={{ previous: 'Previous card', next: 'Next card', item: 'Card {current} of {total}' }}
          onChange={(next) => {
            setPicked(available[next]!.id)
            setStatus('')
          }}
        />
        <div className="cg-controls" aria-label="Card options" role="group">
          <div className="cg-field cg-share" role="group" aria-label="Share">
            <span className="cg-field__label">Share</span>
            <ul className="cg-share__nets">
              {NETWORKS.map((n) => {
                const intent = intentFor(n)
                return (
                  <li key={n}>
                    <a className="cg-net" href={intent.href ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => onNetwork(n)}
                      aria-label={`Share on ${networks[n].label} (opens in a new tab)`} title={networks[n].label}>
                      <NetworkGlyph id={n} size={18} />
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
          <CardOptionChips legend="Theme" value={theme} options={themeOptions} onChange={setTheme} />
          <CardOptionChips legend="Size" value={size} options={sizeOptions} onChange={setSize} />
        </div>
        <p className="sp-meta">{dims.width}×{dims.height} PNG</p>
        <p className="wr-sr-only">{alt}</p>
        <div className="cg-actions">
          <Button type="button" variant="primary" size="medium" className="cg-btn cg-btn--primary" aria-label="Download PNG of the card" leadingVisual={<Icon name="arrow-down" size={18} />} onClick={() => void onDownload()} disabled={zip !== null}>
            Download PNG
          </Button>
          <Button type="button" variant="secondary" size="medium" className="cg-btn" aria-label="Copy image of the card" onClick={() => void onCopyImage()} disabled={zip !== null}>
            Copy image
          </Button>
          <Button type="button" variant="secondary" size="medium" className="cg-btn" onClick={() => void onDownloadAll()} disabled={zip !== null} aria-busy={zip !== null || undefined}>
            {zip ? `Building ${zip.done}/${zip.total}…` : 'Download all'}
          </Button>
        </div>
        {zip && <progress className="cg-progress" value={zip.done} max={zip.total} aria-label="ZIP download progress" />}
        <p className="sp-status" role="status" aria-live="polite" data-testid="repo-share-status">{status}</p>
      </div>
    </div>
  )
}
