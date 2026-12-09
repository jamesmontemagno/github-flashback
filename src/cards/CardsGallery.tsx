import { Button, CarouselPagination, FormControl, Heading, Select } from '@primer/react-brand/esm'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { imageSizes } from '../render/index.ts'
import type { ImageSizeId, ThemeId } from '../render/index.ts'
import { altFor, cards, copilotKinds, selectableThemeIds } from './registry.ts'
import { renderCard } from './render.ts'
import { buildZip, copyCardImage, copyText, downloadBlob, fileNameFor } from './export.ts'
import { usageBrand } from '../copilotCli/blend.ts'
import { CardShareBar } from '../share/CardShareBar.tsx'
import './CardsGallery.css'

const sizeIds = Object.keys(imageSizes) as ImageSizeId[]
const themeLabels: Partial<Record<ThemeId, string>> = {
  dark: 'Dark',
  light: 'Light',
  'high-contrast': 'High contrast',
}

export default function CardsGallery({ stats }: { stats: WrappedStats }) {
  const settingsId = useId()
  const [theme, setTheme] = useState<ThemeId>('dark')
  const [size, setSize] = useState<ImageSizeId>('landscape')
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState('')
  const [zip, setZip] = useState<{ done: number; total: number } | null>(null)
  const available = useMemo(() => cards.filter((card) => card.available(stats)), [stats])
  const current = available[index] ?? available[0] ?? null
  const stage = useRef<HTMLDivElement>(null)
  const shareBlobs = useRef(new Map<string, Promise<Blob>>())

  useEffect(() => {
    if (index >= available.length) setIndex(0)
  }, [available.length, index])

  useEffect(() => {
    const host = stage.current
    if (!host) return
    host.replaceChildren()
    if (!current) return
    let cancelled = false
    void renderCard({
      kind: current.kind,
      size,
      theme,
      stats,
      scale: Math.min(3, Math.max(1, window.devicePixelRatio || 1)),
      dom: true,
    }).then((rendered) => {
      if (cancelled) return
      const canvas = rendered.canvas as HTMLCanvasElement
      canvas.className = 'cg-canvas'
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', rendered.alt)
      host.replaceChildren(canvas)
    }).catch(() => {
      if (!cancelled) setStatus('Could not render this card preview.')
    })
    return () => {
      cancelled = true
    }
  }, [current, size, theme, stats])

  useEffect(() => {
    shareBlobs.current.clear()
  }, [stats])

  const download = async () => {
    if (!current) return
    try {
      const rendered = await renderCard({ kind: current.kind, size, theme, stats })
      downloadBlob(await rendered.blob(), fileNameFor({
        year: stats.year,
        username: stats.username,
        kind: current.kind,
        size,
        theme: current.themeOverride ?? theme,
      }))
      setStatus('Download started.')
    } catch {
      setStatus('Could not download this card.')
    }
  }

  const blobForCurrent = () => {
    if (!current) return Promise.reject(new Error('No card selected'))
    const key = `${current.kind}:${size}:${theme}`
    let blob = shareBlobs.current.get(key)
    if (!blob) {
      blob = renderCard({ kind: current.kind, size, theme, stats }).then((rendered) => rendered.blob())
      blob.catch(() => shareBlobs.current.delete(key))
      shareBlobs.current.set(key, blob)
    }
    return blob
  }

  const copyImage = async () => {
    if (!current) return
    try {
      const rendered = await renderCard({ kind: current.kind, size, theme, stats })
      const result = await copyCardImage(await rendered.blob())
      setStatus(result.ok ? 'Image copied to clipboard.' : 'Image copy is not supported here. Try Download PNG.')
    } catch {
      setStatus('Could not copy this image.')
    }
  }

  const copyAlt = async () => {
    if (!current) return
    const result = await copyText(altFor(current.kind, stats))
    setStatus(result.ok ? 'Alt text copied.' : 'Could not copy the alt text.')
  }

  const downloadAll = async () => {
    setZip({ done: 0, total: 1 })
    try {
      const blob = await buildZip(stats, {
        sizes: [size],
        themes: [theme],
        kinds: available.map((card) => card.kind),
      }, {
        onProgress: (done, total) => setZip({ done, total }),
      })
      downloadBlob(blob, `github-wrapped-${stats.year}-${stats.username}-${size}-${theme}.zip`)
      setStatus('ZIP download started.')
    } catch {
      setStatus('Could not build the ZIP.')
    } finally {
      setZip(null)
    }
  }

  const downloadCopilotSet = async () => {
    setZip({ done: 0, total: 1 })
    try {
      const blob = await buildZip(stats, { sizes: sizeIds, themes: ['dark'], kinds: copilotKinds }, {
        onProgress: (done, total) => setZip({ done, total }),
      })
      downloadBlob(blob, `github-wrapped-${stats.year}-${stats.username}-copilot.zip`)
      setStatus(`${usageBrand(stats.localCopilot)} set download started.`)
    } catch {
      setStatus(`Could not build the ${usageBrand(stats.localCopilot)} set.`)
    } finally {
      setZip(null)
    }
  }

  const hasCopilotSet = stats.localCopilot !== undefined && available.some((card) => card.group === 'copilot')
  const fileName = current
    ? fileNameFor({ year: stats.year, username: stats.username, kind: current.kind, size, theme: current.themeOverride ?? theme })
    : ''

  return (
    <section className="cg" data-testid="cards-gallery" aria-label="Shareable image cards">
      <div className="cg-controls">
        <Button variant="primary" size="medium" onClick={() => void download()} disabled={!current || zip !== null}>
          Download PNG
        </Button>
      </div>
      {zip && <progress className="cg-progress" value={zip.done} max={Math.max(1, zip.total)} aria-label="ZIP download progress" />}

      {current ? (
        <div className="cg-carousel" role="group" aria-roledescription="carousel" aria-label="Shareable cards">
          <div className="cg-card-head">
            <Heading as="h3" size="5" className="cg-card-title">{current.title}</Heading>
          </div>
          <div className="cg-slide" role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${available.length}`}>
            <div className="cg-stage" ref={stage} />
          </div>
          <p className="wr-sr-only" role="status" aria-live="polite" aria-atomic="true">
            Card {index + 1} of {available.length}: {current.title}
          </p>
          <CarouselPagination
            className="cg-pagination"
            aria-label="Shareable cards"
            itemCount={available.length}
            activeIndex={index}
            loop
            labels={{ previous: 'Previous card', next: 'Next card', item: 'Card {current} of {total}' }}
            onChange={(next) => {
              setIndex(next)
              setStatus('')
            }}
          />
          <CardShareBar stats={stats} blob={blobForCurrent} fileName={fileName} onStatus={setStatus} />
          <details className="cg-more">
            <summary>More options</summary>
            <div className="cg-more-body">
              <div className="cg-options">
                <FormControl id={`${settingsId}-theme`} fullWidth>
                  <FormControl.Label>Theme</FormControl.Label>
                  <Select size="medium" fullWidth value={theme} onChange={(event) => setTheme(event.target.value as ThemeId)}>
                    {selectableThemeIds.map((id) => <Select.Option key={id} value={id}>{themeLabels[id] ?? id}</Select.Option>)}
                  </Select>
                </FormControl>
                <FormControl id={`${settingsId}-size`} fullWidth>
                  <FormControl.Label>Image size</FormControl.Label>
                  <Select size="medium" fullWidth value={size} onChange={(event) => setSize(event.target.value as ImageSizeId)}>
                    {sizeIds.map((id) => <Select.Option key={id} value={id}>{imageSizes[id].label}</Select.Option>)}
                  </Select>
                </FormControl>
              </div>
              <div className="cg-more-actions">
                <Button variant="secondary" size="medium" onClick={() => void downloadAll()} disabled={zip !== null}>
                  {zip ? `Building ${zip.done}/${zip.total}…` : 'Download all cards (ZIP)'}
                </Button>
                <Button variant="secondary" size="medium" onClick={() => void copyImage()}>Copy image</Button>
                <Button variant="secondary" size="medium" onClick={() => void copyAlt()}>Copy alt text</Button>
                {hasCopilotSet && (
                  <Button variant="secondary" size="medium" onClick={() => void downloadCopilotSet()} disabled={zip !== null} data-testid="copilot-zip">
                    Download {usageBrand(stats.localCopilot)} set (all sizes)
                  </Button>
                )}
              </div>
            </div>
          </details>
        </div>
      ) : <p>No shareable cards are available.</p>}
      {status && <p className="cg-status" role="status" aria-live="polite">{status}</p>}
    </section>
  )
}
