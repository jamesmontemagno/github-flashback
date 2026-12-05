import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { imageSizes } from '../render/index.ts'
import { trapDialogTabKeyDown } from '../app/dialogKeys.ts'
import { onRadioGroupKeyDown, radioTabIndex } from '../app/radioGroup.ts'
import type { ImageSizeId, ThemeId } from '../render/index.ts'
import { altFor, cards, copilotKinds, getCard, selectableThemeIds } from './registry.ts'
import type { CardKind } from './types.ts'
import { renderCard } from './render.ts'
import { buildZip, copyCardImage, copyText, downloadBlob, fileNameFor } from './export.ts'
import { usageBrand } from '../copilotCli/blend.ts'
import { CardShareBar } from '../share/CardShareBar.tsx'
import './CardsGallery.css'

const sizeIds = Object.keys(imageSizes) as ImageSizeId[]
const themeLabels: Record<string, string> = {
  dark: 'Dark',
  light: 'Light',
  spectrum: 'Spectrum',
  'mona-purple': 'Mona purple',
  'high-contrast': 'High contrast',
}
const swatch: Record<string, string> = {
  dark: 'linear-gradient(135deg,#0d1117,#1a7f37)',
  light: 'linear-gradient(135deg,#ffffff,#a7f3c0)',
  spectrum: 'linear-gradient(135deg,#6e40c9,#f778ba,#1f6feb)',
  'mona-purple': 'linear-gradient(135deg,#271052,#8957e5)',
  'high-contrast': 'linear-gradient(135deg,#000000 50%,#ffffff 50%)',
}

// Sequential render queue so previews never compete for the main thread.
let queue: Promise<unknown> = Promise.resolve()
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.catch(() => undefined)
  return run
}

interface TileProps {
  kind: CardKind
  size: ImageSizeId
  theme: ThemeId
  stats: WrappedStats
  onOpen: () => void
}

function Tile({ kind, size, theme, stats, onOpen }: TileProps) {
  const host = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)
  const def = getCard(kind)
  const dims = imageSizes[size]
  const alt = altFor(kind, stats)

  useEffect(() => {
    const el = host.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true)
        io.disconnect()
      }
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    void enqueue(async () => {
      if (cancelled) return
      const scale = Math.min(1, 560 / dims.width)
      const r = await renderCard({ kind, size, theme, stats, scale, dom: true })
      if (cancelled || !host.current) return
      const c = r.canvas as HTMLCanvasElement
      c.className = 'cg-canvas'
      c.setAttribute('role', 'img')
      c.setAttribute('aria-label', r.alt)
      host.current.querySelector('canvas')?.remove()
      host.current.prepend(c)
      setReady(true)
    }).catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [visible, kind, size, theme, stats, dims.width])

  return (
    <button
      ref={host}
      type="button"
      className={`cg-tile${ready ? ' is-ready' : ''}`}
      style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
      onClick={onOpen}
      aria-label={`Open ${def.title} card preview. ${alt}`}
    >
      {!ready && <span className="cg-skeleton" aria-hidden="true" />}
      <span className="cg-tile-title">{def.title}</span>
    </button>
  )
}

export default function CardsGallery({ stats }: { stats: WrappedStats }) {
  const [theme, setTheme] = useState<ThemeId>('dark')
  const [size, setSize] = useState<ImageSizeId>('landscape')
  const [open, setOpen] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const [zip, setZip] = useState<{ done: number; total: number } | null>(null)
  const available = useMemo(() => cards.filter((c) => c.available(stats)), [stats])
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const current = open === null ? null : available[open]

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open !== null && !d.open) d.showModal()
    if (open === null && d.open) d.close()
  }, [open])

  useEffect(() => {
    if (!current) return
    let cancelled = false
    void renderCard({ kind: current.kind, size, theme, stats, scale: Math.min(1, 1000 / imageSizes[size].width), dom: true }).then((r) => {
      if (cancelled || !stage.current) return
      const c = r.canvas as HTMLCanvasElement
      c.className = 'cg-big'
      c.setAttribute('role', 'img')
      c.setAttribute('aria-label', r.alt)
      stage.current.replaceChildren(c)
    })
    return () => {
      cancelled = true
    }
  }, [current, size, theme, stats])

  const step = useCallback((d: number) => setOpen((o) => (o === null ? o : (o + d + available.length) % available.length)), [available.length])

  const onKey = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    trapDialogTabKeyDown(e)
    if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'ArrowLeft') step(-1)
  }

  const download = async () => {
    if (!current) return
    const r = await renderCard({ kind: current.kind, size, theme, stats })
    downloadBlob(await r.blob(), fileNameFor({ year: stats.year, username: stats.username, kind: current.kind, size, theme: current.themeOverride ?? theme }))
    setStatus('Download started')
  }
  const shareBlobs = useRef(new Map<string, Promise<Blob>>())
  useEffect(() => shareBlobs.current.clear(), [stats])
  const blobForCurrent = () => {
    if (!current) return Promise.reject(new Error('No card open'))
    const key = `${current.kind}:${size}:${theme}`
    let p = shareBlobs.current.get(key)
    if (!p) {
      p = renderCard({ kind: current.kind, size, theme, stats }).then((r) => r.blob())
      p.catch(() => shareBlobs.current.delete(key))
      shareBlobs.current.set(key, p)
    }
    return p
  }
  const copyImage = async () => {
    if (!current) return
    const r = await renderCard({ kind: current.kind, size, theme, stats })
    const res = await copyCardImage(await r.blob())
    setStatus(res.ok ? 'Image copied to clipboard' : 'Copy is not supported here, try Download PNG')
  }
  const copyAlt = async () => {
    if (!current) return
    const ok = (await copyText(altFor(current.kind, stats))).ok
    setStatus(ok ? 'Alt text copied' : 'Could not copy alt text')
  }
  const downloadAll = async () => {
    setZip({ done: 0, total: 1 })
    try {
      const blob = await buildZip(stats, { sizes: [size], themes: [theme], kinds: available.filter((c) => !c.group).map((c) => c.kind) }, {
        onProgress: (done, total) => setZip({ done, total }),
      })
      downloadBlob(blob, `github-wrapped-${stats.year}-${stats.username}-${size}-${theme}.zip`)
      setStatus('ZIP download started')
    } catch {
      setStatus('Could not build the ZIP')
    } finally {
      setZip(null)
    }
  }
  const downloadCopilotSet = async () => {
    setZip({ done: 0, total: 1 })
    try {
      const blob = await buildZip(stats, { sizes: sizeIds, themes: ['dark'], kinds: copilotKinds }, { onProgress: (done, total) => setZip({ done, total }) })
      downloadBlob(blob, `github-wrapped-${stats.year}-${stats.username}-copilot.zip`)
      setStatus(`${usageBrand(stats.localCopilot)} set download started`)
    } catch {
      setStatus(`Could not build the ${usageBrand(stats.localCopilot)} set`)
    } finally {
      setZip(null)
    }
  }
  const hasCopilotSet = stats.localCopilot !== undefined && available.some((c) => c.group === 'copilot')

  const note = imageSizes[size]
  return (
    <section className="cg" data-testid="cards-gallery" aria-label="Shareable image cards">
      <div className="cg-controls">
        <div className="cg-group" role="radiogroup" aria-label="Theme" onKeyDown={onRadioGroupKeyDown}>
          {selectableThemeIds.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={theme === t} tabIndex={radioTabIndex(theme === t)} aria-label={themeLabels[t] ?? t} title={themeLabels[t] ?? t}
              className={`cg-swatch${theme === t ? ' is-on' : ''}`} style={{ background: swatch[t] }} onClick={() => setTheme(t)} />
          ))}
        </div>
        <div className="cg-group" role="radiogroup" aria-label="Size" onKeyDown={onRadioGroupKeyDown}>
          {sizeIds.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={size === s} tabIndex={radioTabIndex(size === s)} className={`cg-chip${size === s ? ' is-on' : ''}`} onClick={() => setSize(s)}>
              {imageSizes[s].label}
            </button>
          ))}
        </div>
        <button type="button" className="cg-primary" onClick={() => void downloadAll()} disabled={zip !== null}>
          {zip ? `Building ${zip.done}/${zip.total}…` : 'Download all (ZIP)'}
        </button>
      </div>
      <p className="cg-note">
        {note.width}×{note.height} · {note.note}.
        {available.some((c) => c.themeOverride === 'pearl') && ' Some cards always use their own Pearl theme.'}
      </p>
      {zip && <progress className="cg-progress" value={zip.done} max={Math.max(1, zip.total)} aria-label="ZIP progress" />}
      <div className={`cg-grid cg-grid-${size}`}>
        {available.map((c, i) => (c.group ? null : <Tile key={c.kind} kind={c.kind} size={size} theme={c.themeOverride ?? theme} stats={stats} onOpen={() => setOpen(i)} />))}
      </div>
      {hasCopilotSet && (
        <div className="cg-copilot" data-testid="copilot-cards">
          <div className="cg-copilot-head">
            <div>
              <h3 className="cg-copilot-title">From your {usageBrand(stats.localCopilot)} usage</h3>
              <p className="cg-copilot-sub">Cards built from the file you added. They stay on this device.</p>
            </div>
            <button type="button" className="cg-primary" onClick={() => void downloadCopilotSet()} disabled={zip !== null} data-testid="copilot-zip">
              Download {usageBrand(stats.localCopilot)} set (ZIP)
            </button>
          </div>
          <div className={`cg-grid cg-grid-${size}`}>
            {available.map((c, i) => (c.group ? <Tile key={c.kind} kind={c.kind} size={size} theme={c.themeOverride ?? theme} stats={stats} onOpen={() => setOpen(i)} /> : null))}
          </div>
        </div>
      )}
      {open === null && <p className="cg-status" role="status" aria-live="polite">{status}</p>}
      <dialog ref={dialog} className="cg-dialog" onClose={() => setOpen(null)} onKeyDown={onKey} aria-label={current ? `${current.title} card` : 'Card preview'}>
        {current && (
          <div className="cg-dialog-body">
            <div className="cg-dialog-head">
              <strong>{current.title}</strong>
              <span>{current.description}</span>
              <button type="button" className="cg-chip" onClick={() => setOpen(null)} aria-label="Close preview">Close</button>
            </div>
            <div className="cg-stage" ref={stage} />
            <CardShareBar
              stats={stats}
              blob={blobForCurrent}
              fileName={fileNameFor({ year: stats.year, username: stats.username, kind: current.kind, size, theme: current.themeOverride ?? theme })}
              onStatus={setStatus}
            />
            <div className="cg-actions">
              <button type="button" className="cg-chip" onClick={() => step(-1)} aria-label="Previous card">←</button>
              <button type="button" className="cg-chip" onClick={() => void download()}>Download PNG</button>
              <button type="button" className="cg-chip" onClick={() => void copyImage()}>Copy image</button>
              <button type="button" className="cg-chip" onClick={() => void copyAlt()}>Copy alt text</button>
              <button type="button" className="cg-chip" onClick={() => step(1)} aria-label="Next card">→</button>
            </div>
            <p className="cg-status" role="status" aria-live="polite" data-testid="card-dialog-status">{status}</p>
          </div>
        )}
      </dialog>
    </section>
  )
}
