import { useMemo, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { buildShareText } from '../stats/copy.ts'
import { deepLinkFor } from './link.ts'
import { NetworkGlyph } from './icons.tsx'
import { MASTODON_STORAGE_KEY, buildNetworkIntent, networkIds, networks, normalizeInstance } from './intents.ts'
import type { NetworkId } from './intents.ts'
import { copyImage, copyPlainText, runPrimaryShare } from './flow.ts'

function savedInstance(): string | null {
  try {
    return normalizeInstance(window.localStorage.getItem(MASTODON_STORAGE_KEY) ?? '')
  } catch {
    return null
  }
}

/**
 * One-click social sharing for a single card: the device share sheet where it can take images, otherwise copy the
 * image and open the network's composer so it can be pasted straight in.
 */
export function CardShareBar({ stats, blob, fileName, onStatus }: {
  stats: WrappedStats
  /** Renders (or reuses) the full-size PNG. Called inside the click so clipboard writes keep user activation. */
  blob: () => Promise<Blob>
  fileName: string
  onStatus: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const link = useMemo(() => deepLinkFor(stats), [stats])
  const text = useMemo(() => buildShareText(stats, link), [stats, link])
  const [instance] = useState(savedInstance)
  const shown = networkIds.filter((n) => n !== 'mastodon' || instance)
  const intentFor = (n: NetworkId) => buildNetworkIntent(n, { text, url: link, instance: instance ?? undefined })

  const share = async () => {
    setBusy(true)
    try {
      const x = intentFor('x')
      const res = await runPrimaryShare({
        blob: blob(),
        fileName,
        text,
        url: link,
        title: `GitHub Wrapped ${stats.year}`,
        composeLabel: 'X',
        compose: () => {
          if (x.href) window.open(x.href, '_blank', 'noopener,noreferrer')
        },
      })
      onStatus(res.message)
    } catch {
      onStatus('Could not prepare the image. Try Download PNG instead.')
    } finally {
      setBusy(false)
    }
  }

  const onNetwork = (n: NetworkId) => {
    const info = networks[n]
    if (info.imagePaste) {
      void copyImage(blob()).then((ok) =>
        onStatus(ok ? `Image copied. Paste it into your ${info.label} post (⌘/Ctrl+V).` : `Opened ${info.label}. Use Download PNG to attach this card.`),
      )
    } else {
      void copyPlainText(text).then((ok) => onStatus(ok ? `Opened ${info.label}. Your post text is copied if you want to add it.` : `Opened ${info.label}.`))
    }
  }

  return (
    <div className="cg-share" role="group" aria-label="Share this card">
      <button type="button" className="cg-primary cg-share__main" onClick={() => void share()} disabled={busy} aria-busy={busy || undefined} data-testid="card-share">
        {busy ? 'Preparing…' : 'Share this card'}
      </button>
      <ul className="cg-share__nets">
        {shown.map((n) => {
          const href = intentFor(n).href
          if (!href) return null
          return (
            <li key={n}>
              <a className="cg-net" href={href} target="_blank" rel="noopener noreferrer" onClick={() => onNetwork(n)} data-testid={`card-share-${n}`}
                aria-label={`Share on ${networks[n].label} (opens in a new tab)`} title={networks[n].label}>
                <NetworkGlyph id={n} size={18} />
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
