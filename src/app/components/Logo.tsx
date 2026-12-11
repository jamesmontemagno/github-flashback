/**
 * The Flashback mark (original artwork) and GitHub's unmodified Invertocat. The Invertocat is only ever used on
 * controls that point at GitHub ("Sign in with GitHub", "View on GitHub"), never as this product's logo.
 */
import { brandConfig } from '../../brand/brand.config.ts'
import { MARK_H, MARK_PATH, MARK_STROKE, MARK_W, markWidth } from '../../brand/flashbackMark.ts'

/** The rewind mark, drawn in `currentColor` so CSS decides its colour. */
export function FlashbackMark({ height = 24, decorative = true, className }: { height?: number; decorative?: boolean; className?: string }) {
  return (
    <svg
      className={className ? `wr-mark ${className}` : 'wr-mark'}
      viewBox={`0 0 ${MARK_W} ${MARK_H}`}
      width={markWidth(height)}
      height={height}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={MARK_STROKE}
      strokeLinejoin="round"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : brandConfig.productName}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <path d={MARK_PATH} />
    </svg>
  )
}

/** Mark plus the "Flashback" wordmark; the wordmark is real text so it scales and translates with the page. */
export function Wordmark({ height = 24 }: { height?: number }) {
  return (
    <span className="wr-wordmark">
      <FlashbackMark height={height} />
      <span className="wr-wordmark__text">{brandConfig.shortName}</span>
    </span>
  )
}

/** GitHub's Invertocat, unmodified. Use only to point at GitHub. */
export function Invertocat({ size = 32, decorative = true }: { size?: number; decorative?: boolean }) {
  return (
    <img
      className="wr-invertocat"
      src={brandConfig.assets.invertocatWhite}
      alt={decorative ? '' : 'GitHub'}
      width={size}
      height={size}
    />
  )
}
