import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { CardOptionChips } from '../cards/CardOptionChips.tsx'
import { copyCardImage, downloadBlob } from '../cards/export.ts'
import { defaultCardTheme, selectableThemeIds, themes, type ThemeId } from '../render/index.ts'
import { copyPlainText, detectCaps } from '../share/flow.ts'
import { NetworkGlyph } from '../share/icons.tsx'
import { buildNetworkIntent, networks, type NetworkId } from '../share/intents.ts'
import type { WrappedStats } from '../stats/types.ts'
import '../share/SharePanel.css'
import '../cards/CardsGallery.css'
import { compareCardDims, compareFileName, compareCardSizeLabels, compareCardSizes, renderCompareCard, type CompareCardSize } from './cardRender.ts'
import { compareShareText } from './copy.ts'
import { compareDeepLink } from './url.ts'
import type { Verdict } from './verdict.ts'

export interface CompareShareProps {
  a: WrappedStats
  b: WrappedStats
  verdict: Verdict
  year: number
  demo: boolean
}

const NETWORKS: readonly NetworkId[] = ['x', 'linkedin', 'bluesky', 'threads']
const PREVIEW_WIDTH = 720
const themeOptions = selectableThemeIds.map((value) => ({ value, label: themes[value].label }))

export default function CompareShare({ a, b, verdict, year, demo }: CompareShareProps) {
  const [size, setSize] = useState<CompareCardSize>('landscape')
  const [theme, setTheme] = useState<ThemeId>(defaultCardTheme)
  const [status, setStatus] = useState('')
  const [settled, setSettled] = useState<{ request: object; status: 'ready' | 'failed' } | null>(null)
  const [alt, setAlt] = useState('')
  const [canCopyImage] = useState(() => detectCaps(null).clipboardImage)
  const host = useRef<HTMLDivElement>(null)
  const blobs = useRef(new Map<string, Promise<Blob>>())

  // A fresh object per preview input: the preview counts as loading until a draw settles for this exact request.
  const request = useMemo(() => ({ a, b, verdict, size, theme }), [a, b, verdict, size, theme])
  const previewState = settled?.request === request ? settled.status : 'loading'

  const loginA = a.profile.login || a.username
  const loginB = b.profile.login || b.username
  const link = useMemo(() => compareDeepLink(loginA, loginB, year, demo), [loginA, loginB, year, demo])
  const text = useMemo(() => compareShareText(verdict, year, link), [verdict, year, link])
  const dims = compareCardDims(size, verdict)
  const tall = size === 'all-stats'
  const fileName = compareFileName(a, b, size)
  const sizeOptions = useMemo(
    () =>
      compareCardSizes.map((value) => {
        const d = compareCardDims(value, verdict)
        return { value, label: compareCardSizeLabels[value], title: `${d.width} × ${d.height}` }
      }),
    [verdict],
  )

  const getBlob = useCallback(
    (s: CompareCardSize, t: ThemeId): Promise<Blob> => {
      const key = `${s}:${t}`
      let pending = blobs.current.get(key)
      if (!pending) {
        pending = renderCompareCard({ a, b, verdict, size: s, theme: t }).then((r) => r.blob())
        pending.catch(() => blobs.current.delete(key))
        blobs.current.set(key, pending)
      }
      return pending
    },
    [a, b, verdict],
  )

  useEffect(() => {
    blobs.current.clear()
  }, [a, b, verdict])

  // Live preview at reduced scale; the full-size PNG is warmed afterwards so a click needs no rendering.
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      // Render at display density so the preview stays crisp; the sheet is measured because the host is hidden while loading.
      const density = Math.min(3, window.devicePixelRatio || 1)
      const shown = host.current?.parentElement?.getBoundingClientRect().width ?? 0
      const pixels = Math.max(PREVIEW_WIDTH, Math.ceil(shown * density))
      const cardWidth = compareCardDims(size, verdict).width
      void renderCompareCard({ a, b, verdict, size, theme, scale: Math.min(2, pixels / cardWidth), dom: true })
        .then((r) => {
          if (cancelled || !host.current) return
          const canvas = r.canvas as HTMLCanvasElement
          canvas.className = 'wr-cmp-share__canvas'
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', r.alt)
          host.current.replaceChildren(canvas)
          setAlt(r.alt)
          setSettled({ request, status: 'ready' })
          window.setTimeout(() => {
            if (!cancelled) void getBlob(size, theme).catch(() => undefined)
          }, 60)
        })
        .catch(() => {
          if (!cancelled) setSettled({ request, status: 'failed' })
        })
    }, 30)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [a, b, verdict, size, theme, getBlob, request])


  const intentFor = (n: NetworkId) => buildNetworkIntent(n, { text, url: link })

  const onDownload = async () => {
    try {
      downloadBlob(await getBlob(size, theme), fileName)
      setStatus('Download started.')
    } catch {
      setStatus('Could not create the image.')
    }
  }

  const onCopyImage = async () => {
    try {
      const res = await copyCardImage(await getBlob(size, theme))
      setStatus(res.ok ? 'Image copied to your clipboard.' : (res.reason ?? 'Image copy is not supported here. Use Download PNG.'))
    } catch {
      setStatus('Could not create the image.')
    }
  }

  const onNetwork = (n: NetworkId) => {
    const info = networks[n]
    if (info.imagePaste) {
      void getBlob(size, theme)
        .then((blob) => copyCardImage(blob))
        .then((res) => setStatus(res.ok ? `Image copied. Paste it into your ${info.label} post (⌘/Ctrl+V).` : `Opened ${info.label}. Use Download PNG to attach your card.`))
        .catch(() => setStatus(`Opened ${info.label}. Use Download PNG to attach your card.`))
    } else {
      void copyPlainText(text).then((ok) => setStatus(ok ? `Opened ${info.label}. Your post text is copied if you want to add it.` : `Opened ${info.label}.`))
    }
  }

  return (
    <section className="wr-cmp-share" aria-labelledby="wr-cmp-share-title" data-testid="compare-share">
      <div className="wr-cmp-share__head">
        <p className="wr-eyebrow">Share the rivalry</p>
        <Heading as="h2" size="3" id="wr-cmp-share-title" className="wr-h2">
          Settle it on the timeline
        </Heading>
      </div>

      <div className="cg">
        <div className="cg-carousel">
          <div className="cg-card-head">
            <Heading as="h3" size="5" className="cg-card-title">Shareable card: {compareCardSizeLabels[size]}</Heading>
          </div>
          <div
            className="wr-cmp-share__frame"
            data-size={size}
            data-testid="compare-share-frame"
            {...(tall ? { tabIndex: 0, role: 'region', 'aria-label': 'All stats card preview. Scroll to see every row.' } : {})}
          >
            <div className="wr-cmp-share__sheet" style={{ aspectRatio: `${dims.width} / ${dims.height}` }}>
              {previewState === 'loading' && <span className="wr-cmp-share__skeleton" aria-hidden="true" />}
              {previewState === 'failed' && <p className="wr-cmp-share__failed">The preview could not be drawn here. Download PNG may still work.</p>}
              <div ref={host} className="wr-cmp-share__host" hidden={previewState !== 'ready'} />
            </div>
          </div>
          <div className="cg-controls" aria-label="Card options" role="group">
            <div className="cg-field cg-share" role="group" aria-labelledby="wr-cmp-share-nets">
              <span className="cg-field__label" id="wr-cmp-share-nets">Share</span>
              <ul className="cg-share__nets">
                {NETWORKS.map((n) => {
                  const href = intentFor(n).href
                  if (!href) return null
                  return (
                    <li key={n}>
                      <a className="cg-net" href={href} target="_blank" rel="noopener noreferrer" onClick={() => onNetwork(n)} data-testid={`compare-share-${n}`}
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
          <p className="sp-meta">
            {dims.width}×{dims.height} PNG{tall ? ' · every stat, scroll the preview to see it all' : ''}
            {alt ? <span className="wr-sr-only"> Alt text: {alt}</span> : null}
          </p>
          <div className="cg-actions">
            <Button type="button" variant="primary" size="medium" className="cg-btn cg-btn--primary" leadingVisual={<Icon name="arrow-down" size={18} />} onClick={() => void onDownload()}>
              Download PNG
            </Button>
            {canCopyImage && (
              <Button type="button" variant="secondary" size="medium" className="cg-btn" onClick={() => void onCopyImage()}>
                Copy image
              </Button>
            )}
          </div>
          <p className="sp-status" role="status" aria-live="polite" data-testid="compare-share-status">
            {status}
          </p>
        </div>
      </div>
    </section>
  )
}
