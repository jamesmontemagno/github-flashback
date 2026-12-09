import { useEffect, useMemo, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { buildShareText } from '../stats/copy.ts'
import { deepLinkFor } from './link.ts'
import { NetworkGlyph } from './icons.tsx'
import { MASTODON_STORAGE_KEY, buildNetworkIntent, networkIds, networks, normalizeInstance } from './intents.ts'
import type { NetworkId } from './intents.ts'
import { copyImage, copyPlainText, runPrimaryShare } from './flow.ts'
import { prepareWrappedShare, warmPublicShare } from './publicShareApi.ts'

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
export function CardShareBar({
  stats,
  blob,
  fileName,
  onStatus,
}: {
  stats: WrappedStats
  /** Renders (or reuses) the full-size PNG. Called inside the click so clipboard writes keep user activation. */
  blob: () => Promise<Blob>
  fileName: string
  onStatus: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  // Look up an existing public link up front so share clicks don't wait on the network and keep their user gesture.
  useEffect(() => {
    void warmPublicShare(stats.username, stats.year).catch(() => undefined)
  }, [stats.username, stats.year])
  const link = useMemo(() => deepLinkFor(stats), [stats])
  const text = useMemo(() => buildShareText(stats, link), [stats, link])
  const [instance] = useState(savedInstance)
  const shown = networkIds.filter((n) => n !== 'mastodon' || instance)
  const intentFor = (n: NetworkId) => buildNetworkIntent(n, { text, url: link, instance: instance ?? undefined })

  const share = async () => {
    setBusy(true)
    const popup = window.open('about:blank', '_blank')
    if (popup) popup.opener = null
    try {
      const shareUrl = (await prepareWrappedShare(stats)) ?? link
      const shareText = buildShareText(stats, shareUrl)
      const x = buildNetworkIntent('x', {
        text: shareText,
        url: shareUrl,
        instance: instance ?? undefined,
      })
      const res = await runPrimaryShare({
        blob: blob(),
        fileName,
        text: shareText,
        url: shareUrl,
        title: `GitHub Wrapped ${stats.year}`,
        composeLabel: 'X',
        compose: () => {
          if (!x.href) return
          if (popup) popup.location.href = x.href
          else window.open(x.href, '_blank', 'noopener,noreferrer')
        },
      })
      if (res.outcome !== 'composer') popup?.close()
      onStatus(res.message)
    } catch {
      popup?.close()
      onStatus('Could not prepare the share. Try again, or use Download PNG instead.')
    } finally {
      setBusy(false)
    }
  }

  const onNetwork = async (n: NetworkId, popup: Window | null) => {
    const info = networks[n]
    try {
      const shareUrl = (await prepareWrappedShare(stats)) ?? link
      const shareText = buildShareText(stats, shareUrl)
      const intent = buildNetworkIntent(n, {
        text: shareText,
        url: shareUrl,
        instance: instance ?? undefined,
      })
      if (intent.href && popup) popup.location.href = intent.href
      if (info.imagePaste) {
        const ok = await copyImage(blob())
        onStatus(
          ok ? `Image copied. Paste it into your ${info.label} post (⌘/Ctrl+V).` : `Use Download PNG to attach this card to ${info.label}.`,
        )
      } else {
        const ok = await copyPlainText(shareText)
        onStatus(
          ok ? `Your post text is copied. Paste it into your ${info.label} post.` : `Could not copy the post text for ${info.label}.`,
        )
      }
    } catch (error) {
      popup?.close()
      onStatus(error instanceof Error ? error.message : 'Could not prepare this share.')
    }
  }

  return (
    <div className="cg-share" role="group" aria-label="Share this card">
      <button
        type="button"
        className="cg-primary cg-share__main"
        onClick={() => void share()}
        disabled={busy}
        aria-busy={busy || undefined}
        data-testid="card-share"
      >
        {busy ? 'Preparing…' : 'Share this card'}
      </button>
      <details className="cg-share__more">
        <summary>More ways to share</summary>
        <ul className="cg-share__nets">
          {shown.map((n) => {
            const href = intentFor(n).href
            if (!href) return null
            return (
              <li key={n}>
                <a
                  className="cg-net"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => {
                    event.preventDefault()
                    const popup = window.open('about:blank', '_blank')
                    if (popup) popup.opener = null
                    void onNetwork(n, popup)
                  }}
                  data-testid={`card-share-${n}`}
                  aria-label={`Share on ${networks[n].label} (opens in a new tab)`}
                  title={networks[n].label}
                >
                  <NetworkGlyph id={n} size={18} />
                </a>
              </li>
            )
          })}
        </ul>
      </details>
    </div>
  )
}
