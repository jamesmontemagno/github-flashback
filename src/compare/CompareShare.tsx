import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { onRadioGroupKeyDown, radioTabIndex } from '../app/radioGroup.ts'
import { copyCardImage, downloadBlob } from '../cards/export.ts'
import { selectableThemeIds, themes, type ThemeId } from '../render/index.ts'
import { copyPlainText, detectCaps, runPrimaryShare } from '../share/flow.ts'
import { buildNetworkIntent, networks, type NetworkId } from '../share/intents.ts'
import type { WrappedStats } from '../stats/types.ts'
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

const POST_NETWORKS: readonly NetworkId[] = ['x', 'linkedin']
const PREVIEW_WIDTH = 720

export default function CompareShare({ a, b, verdict, year, demo }: CompareShareProps) {
  const [size, setSize] = useState<CompareCardSize>('landscape')
  const [theme, setTheme] = useState<ThemeId>('dark')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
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
  const title = `${verdict.names.a} vs ${verdict.names.b} · GitHub Unwrapped ${year}`
  const dims = compareCardDims(size, verdict)
  const tall = size === 'all-stats'
  const fileName = compareFileName(a, b, size)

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
      void renderCompareCard({ a, b, verdict, size, theme, scale: Math.min(1, PREVIEW_WIDTH / compareCardDims(size, verdict).width), dom: true })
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

  useEffect(() => {
    if (!copiedLink) return
    const t = window.setTimeout(() => setCopiedLink(false), 2200)
    return () => window.clearTimeout(t)
  }, [copiedLink])

  const intent = (n: NetworkId) => buildNetworkIntent(n, { text, url: link })

  const onPrimary = async () => {
    setBusy(true)
    setStatus('')
    try {
      const x = intent('x')
      const res = await runPrimaryShare({
        blob: getBlob(size, theme),
        fileName,
        text,
        url: link,
        title,
        composeLabel: 'X',
        compose: () => {
          if (x.href) window.open(x.href, '_blank', 'noopener,noreferrer')
        },
      })
      setStatus(res.message)
    } catch {
      setStatus('Could not prepare the image. Try Download PNG instead.')
    } finally {
      setBusy(false)
    }
  }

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

  const onCopyLink = async () => {
    const ok = await copyPlainText(link)
    setCopiedLink(ok)
    setStatus(ok ? 'Link copied.' : 'Could not copy. Select the link and copy it manually.')
  }

  const onNetwork = (n: NetworkId) => {
    const info = networks[n]
    if (info.imagePaste) {
      void getBlob(size, theme)
        .then((blob) => copyCardImage(blob))
        .then((res) => setStatus(res.ok ? `Image copied. Paste it into your ${info.label} post (⌘/Ctrl+V).` : `Opened ${info.label}. Use Download PNG to attach your card.`))
        .catch(() => setStatus(`Opened ${info.label}. Use Download PNG to attach your card.`))
    } else {
      void copyPlainText(link).then((ok) => setStatus(ok ? `Opened ${info.label}. The link is copied if you want to add it.` : `Opened ${info.label}.`))
    }
  }

  return (
    <section className="wr-cmp-share" aria-labelledby="wr-cmp-share-title" data-testid="compare-share">
      <div className="wr-cmp-share__head">
        <p className="wr-eyebrow">Share the rivalry</p>
        <Heading as="h2" size="3" id="wr-cmp-share-title" className="wr-h2">
          Settle it on the timeline
        </Heading>
        <p className="wr-muted">A card for the pair, a link that reopens this comparison, and a post you can edit before you send it.</p>
      </div>

      <div className="wr-cmp-share__grid">
        <div className="wr-cmp-share__preview">
          <div className="wr-cmp-share__pickers">
            <div className="wr-cmp-field-inline">
              <span id="wr-cmp-size-label">Size</span>
              <div className="wr-cmp-seg wr-cmp-seg--sizes" role="radiogroup" aria-labelledby="wr-cmp-size-label" onKeyDown={onRadioGroupKeyDown}>
                {compareCardSizes.map((s) => {
                  const d = compareCardDims(s, verdict)
                  return (
                    <button key={s} type="button" role="radio" aria-checked={size === s} tabIndex={radioTabIndex(size === s)} className="wr-cmp-seg__btn" onClick={() => setSize(s)}>
                      {compareCardSizeLabels[s]}
                      <span className="wr-cmp-seg__dim">{d.width}×{d.height}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="wr-cmp-field-inline">
              <span id="wr-cmp-theme-label">Look</span>
              <div className="wr-cmp-seg" role="radiogroup" aria-labelledby="wr-cmp-theme-label" onKeyDown={onRadioGroupKeyDown}>
                {selectableThemeIds.map((id) => (
                  <button key={id} type="button" role="radio" aria-checked={theme === id} tabIndex={radioTabIndex(theme === id)} className="wr-cmp-seg__btn" onClick={() => setTheme(id)}>
                    {themes[id].label}
                  </button>
                ))}
              </div>
            </div>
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
          <p className="wr-cmp-share__meta wr-muted">
            {dims.width}×{dims.height} PNG{tall ? ' · every stat, scroll the preview to see it all' : ''}
            {alt ? <span className="wr-sr-only"> Alt text: {alt}</span> : null}
          </p>
        </div>

        <div className="wr-cmp-share__actions">
          <Button type="button" variant="primary" size="medium" className="wr-cmp-share__primary" leadingVisual={<Icon name="share" />} onClick={() => void onPrimary()} disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Preparing…' : 'Share this comparison'}
          </Button>
          <p className="wr-cmp-share__hint wr-muted">Opens your share sheet, or X with the card copied for pasting.</p>
          <div className="wr-cmp-share__row">
            <Button type="button" variant="secondary" className="wr-cmp-share__btn" onClick={() => void onDownload()} leadingVisual={<Icon name="arrow-down" size={16} />}>
              Download PNG
            </Button>
            {canCopyImage && (
              <Button type="button" variant="secondary" className="wr-cmp-share__btn" onClick={() => void onCopyImage()} leadingVisual={<Icon name="image" size={16} />}>
                Copy image
              </Button>
            )}
          </div>
          <p className="wr-cmp-share__status" role="status" aria-live="polite" data-testid="compare-share-status">
            {status}
          </p>

          <Heading as="h3" size="6" className="wr-cmp-share__h">Post to</Heading>
          <ul className="wr-cmp-share__nets">
            {POST_NETWORKS.map((n) => {
              const it = intent(n)
              return (
                <li key={n}>
                  <Button as="a" variant="secondary" size="medium" className="wr-cmp-share__net" href={it.href ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => onNetwork(n)} data-testid={`compare-share-${n}`}>
                    {networks[n].label} <Icon name="arrow-up-right" size={14} />
                    <span className="wr-sr-only"> (opens in a new tab)</span>
                  </Button>
                </li>
              )
            })}
          </ul>

          <Heading as="h3" size="6" className="wr-cmp-share__h">Link</Heading>
          <div className="wr-cmp-share__linkrow">
            <input className="wr-cmp-share__link" readOnly value={link} aria-label="Link to this comparison" onFocus={(e) => e.currentTarget.select()} data-testid="compare-share-link" />
            <Button type="button" variant="secondary" className="wr-cmp-share__btn" onClick={() => void onCopyLink()} leadingVisual={copiedLink ? <Icon name="check" size={14} /> : undefined}>
              {copiedLink ? 'Copied' : 'Copy link'}
            </Button>
          </div>
          <p className="wr-cmp-share__privacy wr-muted">
            <Icon name="lock" size={14} /> The link holds only the two usernames and the year. Anyone who opens it loads the public numbers fresh in their own browser.
          </p>
        </div>
      </div>
    </section>
  )
}
