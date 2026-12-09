import { Button, FormControl, Heading, Select } from '@primer/react-brand/esm'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { onRadioGroupKeyDown, radioTabIndex } from '../app/radioGroup.ts'
import { imageSizes } from '../render/types.ts'
import { themes } from '../render/themes.ts'
import { downloadBlob } from '../cards/export.ts'
import { NetworkGlyph } from '../share/icons.tsx'
import { buildNetworkIntent, networks } from '../share/intents.ts'
import type { NetworkId } from '../share/intents.ts'
import { copyImage, copyPlainText, detectCaps, pickStrategy, runPrimaryShare } from '../share/flow.ts'
import type { ShareCaps } from '../share/flow.ts'
import '../share/SharePanel.css'
import { renderRepoCard, repoCardSizeLabels, repoCardSizes, repoCardThemes, type RepoCardSize, type RepoCardTheme } from './card.ts'
import { repoFileName, repoLink } from './copy.ts'
import { repoDesignCopy, repoDesigns, repoHighlight, type RepoDesign } from './highlights.ts'
import type { RepoStats } from './types.ts'

const NETWORKS: NetworkId[] = ['x', 'linkedin', 'bluesky', 'threads']
const probeFile = (): File => new File([new Blob(['x'], { type: 'image/png' })], 'probe.png', { type: 'image/png' })
const openComposer = (href: string): void => {
  window.open(href, '_blank', 'noopener,noreferrer')
}

export default function RepoShare({ stats }: { stats: RepoStats }) {
  const settingsId = useId()
  const [size, setSize] = useState<RepoCardSize>('landscape')
  const [theme, setTheme] = useState<RepoCardTheme>('dark')
  const [picked, setPicked] = useState<RepoDesign>('yearbook')
  const available = useMemo(() => repoDesigns.filter((d) => d.id === 'yearbook' || repoHighlight(stats, d.id)), [stats])
  const index = Math.max(0, available.findIndex((d) => d.id === picked))
  const { id: design, name } = available[index]!
  const step = (by: number) => setPicked(available[(index + by + available.length) % available.length]!.id)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [preview, setPreview] = useState<{ key: object; state: 'ready' | 'failed' } | null>(null)
  const [caps] = useState<ShareCaps>(() => detectCaps(probeFile()))
  const host = useRef<HTMLDivElement>(null)
  const blobs = useRef(new WeakMap<RepoStats, Map<string, Promise<Blob>>>())

  const link = useMemo(() => repoLink(stats), [stats])
  const copy = useMemo(() => repoDesignCopy(stats, design), [stats, design])
  const text = `${copy.text} ${link}`, alt = copy.alt
  const dims = imageSizes[size]
  const strategy = pickStrategy(caps)
  // Keep the last image hidden until the render for this selection finishes.
  const previewKey = useMemo(() => ({ stats, size, design, theme }), [stats, size, design, theme])
  const previewState = preview?.key === previewKey ? preview.state : 'loading'

  const getBlob = useCallback(
    (s: RepoCardSize): Promise<Blob> => {
      const key = `${design}:${s}:${theme}`
      let report = blobs.current.get(stats)
      if (!report) {
        report = new Map()
        blobs.current.set(stats, report)
      }
      let p = report.get(key)
      if (!p) {
        p = renderRepoCard({ stats, size: s, design, theme }).then((r) => r.blob())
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
          canvas.className = 'sp-canvas'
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

  useEffect(() => {
    if (!copiedLink) return
    const t = window.setTimeout(() => setCopiedLink(false), 2200)
    return () => window.clearTimeout(t)
  }, [copiedLink])

  const fileName = repoFileName(stats, size, design, theme)
  const intentFor = (n: NetworkId) => buildNetworkIntent(n, { text, url: link })

  const onPrimary = async () => {
    setBusy(true)
    setStatus('')
    try {
      const x = intentFor('x')
      const res = await runPrimaryShare({
        blob: getBlob(size),
        fileName,
        text,
        url: link,
        title: `${stats.repo.fullName} · GitHub Unwrapped ${stats.year}`,
        composeLabel: 'X',
        compose: () => {
          if (x.href) openComposer(x.href)
        },
      })
      setStatus(res.message)
    } catch {
      setStatus('Could not prepare the image. Try Download PNG instead.')
    } finally {
      setBusy(false)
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

  const onCopyLink = async () => {
    const ok = await copyPlainText(link)
    setCopiedLink(ok)
    setStatus(ok ? 'Link copied.' : 'Could not copy. Select the link and copy it manually.')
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
    <div className="sp rp-share" data-testid="repo-share">
      <div className="sp-grid">
        <div className="sp-card sp-preview">
          <div className="sp-field">
            <span id="rp-design-label">Card design</span>
            <div className="sp-seg" role="radiogroup" aria-labelledby="rp-design-label" onKeyDown={onRadioGroupKeyDown}>
              {available.map((d) => (
                <button type="button" role="radio" key={d.id} className="sp-chip" aria-checked={design === d.id}
                  tabIndex={radioTabIndex(design === d.id)} onClick={() => setPicked(d.id)}>{d.name}</button>
              ))}
            </div>
          </div>
          <div className="sp-frame" style={{ aspectRatio: `${dims.width} / ${dims.height}` }} data-size={size}>
            {previewState === 'loading' && <span className="sp-skeleton" aria-hidden="true" />}
            <div ref={host} className="sp-canvas-host" style={{ visibility: previewState === 'ready' ? 'visible' : 'hidden' }} />
            {previewState === 'failed' && <p className="sp-help rp-share__failed">The card preview isn’t available in this browser. Your numbers above are still shareable.</p>}
            {available.length > 1 && <button type="button" className="rp-card-turn" aria-label="Turn the card to the next design"
              title="Tap for the next design" onClick={() => step(1)} />}
          </div>
          <div className="rp-card-nav">
            <Button type="button" variant="secondary" size="medium" aria-label="Previous card design" disabled={available.length < 2} onClick={() => step(-1)}>←</Button>
            <p className="sp-meta" aria-live="polite"><strong>{name}</strong> · {index + 1} of {available.length}<br />{dims.width}×{dims.height} PNG</p>
            <Button type="button" variant="secondary" size="medium" aria-label="Next card design" disabled={available.length < 2} onClick={() => step(1)}>→</Button>
          </div>
          <details className="rp-card-options">
            <summary>More options</summary>
            <div className="rp-card-options__fields">
              <FormControl id={`${settingsId}-theme`} fullWidth>
                <FormControl.Label>Color theme</FormControl.Label>
                <Select size="medium" fullWidth value={theme} onChange={(e) => setTheme(e.target.value as RepoCardTheme)}>
                  {repoCardThemes.map((id) => <Select.Option key={id} value={id}>{themes[id].label}</Select.Option>)}
                </Select>
              </FormControl>
              <FormControl id={`${settingsId}-size`} fullWidth>
                <FormControl.Label>Image size</FormControl.Label>
                <Select size="medium" fullWidth value={size} onChange={(e) => setSize(e.target.value as RepoCardSize)}>
                  {repoCardSizes.map((id) => <Select.Option key={id} value={id}>{repoCardSizeLabels[id]}</Select.Option>)}
                </Select>
              </FormControl>
            </div>
          </details>
          <p className="wr-sr-only">{alt}</p>
        </div>

        <div className="sp-card sp-actions">
          <div className="sp-primary">
            <Button type="button" variant="primary" size="medium" className="sp-btn--big" leadingVisual={<Icon name="share" size={20} />} onClick={() => void onPrimary()} aria-busy={busy || undefined}>
              {busy ? 'Getting the card ready…' : 'Share this repo’s year'}
            </Button>
            <p className="sp-hint">
              {strategy === 'native-files'
                ? 'Opens your device’s share sheet with the card attached.'
                : strategy === 'native-text'
                  ? 'Opens your device’s share sheet with the text and link.'
                  : 'Copies the card, then opens X ready to post. Just paste.'}
            </p>
          </div>

          <p className="sp-status" role="status" aria-live="polite" data-testid="repo-share-status">
            {status}
          </p>

          <div>
            <Heading as="h3" size="6" className="sp-h">Post to</Heading>
            <ul className="sp-networks">
              {NETWORKS.map((n) => {
                const intent = intentFor(n)
                return (
                  <li key={n}>
                    <a className="sp-net" href={intent.href ?? undefined} target="_blank" rel="noopener noreferrer" onClick={() => onNetwork(n)}>
                      <NetworkGlyph id={n} size={20} />
                      <span>{networks[n].label}</span>
                      <span className="wr-sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                )
              })}
            </ul>
            <p className="sp-help">Networks can’t attach images from a link, so we copy the card first. Paste it into the post. LinkedIn shares the link only.</p>
          </div>

          <div>
            <Heading as="h3" size="6" className="sp-h">Link and files</Heading>
            <div className="sp-linkrow">
              <input className="sp-link" readOnly value={link} aria-label="Link to this repository’s Unwrapped" onFocus={(e) => e.currentTarget.select()} />
              <Button type="button" variant="secondary" size="medium" className="sp-btn--fixed" leadingVisual={<Icon name={copiedLink ? 'check' : 'globe'} size={18} />} onClick={() => void onCopyLink()}>
                {copiedLink ? 'Copied' : 'Copy link'}
              </Button>
            </div>
            <div className="sp-row">
              <Button type="button" variant="secondary" size="medium" onClick={() => void copyPlainText(text).then((ok) => setStatus(ok ? 'Post text copied.' : 'Could not copy the text.'))}>
                Copy text
              </Button>
              <Button type="button" variant="secondary" size="medium" aria-label="Copy image of the card" onClick={() => void onCopyImage()}>
                Copy image
              </Button>
              <Button type="button" variant="secondary" size="medium" aria-label="Download PNG of the card" leadingVisual={<Icon name="arrow-down" size={18} />} onClick={() => void onDownload()}>
                Download PNG
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="sp-privacy">
        <Icon name="lock" size={18} />
        <p>
          Nothing is uploaded. Sharing opens the network’s own composer and the card stays on your device. The link includes the repository, year and any contributor filter; whoever opens it fetches the public data in their own browser.
        </p>
      </div>
    </div>
  )
}
