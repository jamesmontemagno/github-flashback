import { CarouselPagination, Heading } from '@primer/react-brand/esm'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { imageSizes } from '../render/index.ts'
import type { ImageSizeId, ThemeId } from '../render/index.ts'
import { cards, copilotKinds, selectableThemeIds } from './registry.ts'
import { renderCard } from './render.ts'
import { buildZip, copyCardImage, downloadBlob, fileNameFor } from './export.ts'
import { usageBrand } from '../copilotCli/blend.ts'
import { CardShareBar } from '../share/CardShareBar.tsx'
import { Icon } from '../app/components/icons.tsx'
import './CardsGallery.css'

const sizeIds = Object.keys(imageSizes) as ImageSizeId[]
const themeLabels: Partial<Record<ThemeId, string>> = {
  dark: 'Dark',
  light: 'Light',
  'high-contrast': 'High contrast',
}

function Choice<T extends string>(props: {
  legend: string
  name: string
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="cg-field">
      <legend className="cg-field__label">{props.legend}</legend>
      <div className="cg-seg">
        {props.options.map((option) => (
          <label key={option.value} className="cg-chip" title={option.title}>
            <input
              type="radio"
              name={props.name}
              value={option.value}
              checked={props.value === option.value}
              onChange={() => props.onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function CardsGallery({ stats }: { stats: WrappedStats }) {
  const uid = useId()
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
      downloadBlob(blob, `github-unwrapped-${stats.year}-${stats.username}-${size}-${theme}.zip`)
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
      downloadBlob(blob, `github-unwrapped-${stats.year}-${stats.username}-copilot.zip`)
      setStatus(`${usageBrand(stats.localCopilot)} set download started.`)
    } catch {
      setStatus(`Could not build the ${usageBrand(stats.localCopilot)} set.`)
    } finally {
      setZip(null)
    }
  }

  const hasCopilotSet = stats.localCopilot !== undefined && available.some((card) => card.group === 'copilot')

  return (
    <section className="cg" data-testid="cards-gallery" aria-label="Shareable image cards">
      {current ? (
        <div className="cg-carousel" role="group" aria-roledescription="carousel" aria-label="Shareable cards">
          <div className="cg-card-head">
            <Heading as="h3" size="5" className="cg-card-title">Shareable card: {current.title}</Heading>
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
          <div className="cg-controls" aria-label="Card options" role="group">
            <CardShareBar stats={stats} blob={blobForCurrent} onStatus={setStatus} />
            <Choice
              legend="Theme"
              name={`${uid}-theme`}
              value={theme}
              options={selectableThemeIds.map((id) => ({ value: id, label: themeLabels[id] ?? id }))}
              onChange={setTheme}
            />
            <Choice
              legend="Size"
              name={`${uid}-size`}
              value={size}
              options={sizeIds.map((id) => ({
                value: id,
                label: imageSizes[id].label,
                title: `${imageSizes[id].width} × ${imageSizes[id].height} · ${imageSizes[id].note}`,
              }))}
              onChange={setSize}
            />
          </div>
          <div className="cg-actions">
            <button type="button" className="cg-btn cg-btn--primary" onClick={() => void download()} disabled={zip !== null}>
              <Icon name="arrow-down" size={18} />
              Download PNG
            </button>
            <button type="button" className="cg-btn" onClick={() => void copyImage()}>
              Copy image
            </button>
            <button type="button" className="cg-btn" onClick={() => void downloadAll()} disabled={zip !== null}>
              {zip ? `Building ${zip.done}/${zip.total}…` : 'Download all cards (ZIP)'}
            </button>
            {hasCopilotSet && (
              <button
                type="button"
                className="cg-btn"
                onClick={() => void downloadCopilotSet()}
                disabled={zip !== null}
                data-testid="copilot-zip"
              >
                {usageBrand(stats.localCopilot)} set (all sizes)
              </button>
            )}
          </div>
          {zip && <progress className="cg-progress" value={zip.done} max={Math.max(1, zip.total)} aria-label="ZIP download progress" />}
        </div>
      ) : <p>No shareable cards are available.</p>}
      {status && <p className="cg-status" role="status" aria-live="polite">{status}</p>}
    </section>
  )
}
