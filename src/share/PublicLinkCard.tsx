import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import type { WrappedStats } from '../stats/types.ts'
import { beginSignIn } from '../auth/session.ts'
import { PublishProgress } from './PublishProgress.tsx'
import { useActivityCounts } from '../stats/useActivityCounts.ts'
import { formatNumber } from '../stats/format.ts'

export type PublicLinkMode = 'live' | 'ready' | 'signin'

const perks: { icon: IconName; text: string }[] = [
  { icon: 'play', text: 'Your full video' },
  { icon: 'star', text: 'Your highlights' },
  { icon: 'users', text: 'No sign-in to watch' },
  { icon: 'lock', text: 'Public activity only' },
]

/** Strips the scheme so the link reads like an address, not a URL dump. */
const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')

/** Social proof from the public counter; hidden until the broker answers so it never shows a guess. */
function SharedCount({ live }: { live: boolean }) {
  const counts = useActivityCounts()
  if (!counts) return null
  const n = counts.shared
  if (!live && n === 0) return null
  // A live link counts itself, even if the cached counter hasn't caught up yet.
  const liveCount = Math.max(n, 1)
  const text = live
    ? liveCount === 1
      ? 'You’re 1 of 1 developer sharing their Wrapped publicly. You’re the first!'
      : `You’re one of ${formatNumber(liveCount)} developers sharing their Wrapped publicly.`
    : `${formatNumber(n)} ${n === 1 ? 'developer has' : 'developers have'} already shared theirs publicly.`
  return (
    <p className="pl-count" data-testid="share-public-count">
      <Icon name="heart" size={16} />
      {text}
    </p>
  )
}

export function PublicLinkCard({
  mode,
  stats,
  link,
  previewLink,
  canManage,
  busy,
  copied,
  privateRun,
  onPublish,
  onCopy,
  onUpdate,
  onUnpublish,
}: {
  mode: PublicLinkMode
  stats: WrappedStats
  link: string
  previewLink: string
  canManage: boolean
  busy: 'publish' | 'update' | 'unpublish' | null
  copied: boolean
  privateRun: boolean
  onPublish: () => void
  onCopy: () => void
  onUpdate: () => void
  onUnpublish: () => void
}) {
  const live = mode === 'live'
  return (
    <section className="pl" data-mode={mode} data-testid="share-public-card" aria-labelledby="pl-title">
      <div className="pl-copy">
        <p className="pl-eyebrow">
          {live ? (
            <span className="pl-live">
              <span className="pl-dot" aria-hidden="true" />
              Live
            </span>
          ) : (
            <>
              <Icon name="globe" size={16} /> Your public link
            </>
          )}
        </p>
        <h3 id="pl-title" className="pl-title">
          {live ? 'Your Wrapped has its own link.' : 'Give your year a link worth sharing.'}
        </h3>
        <p className="pl-lead">
          {live
            ? 'Anyone with this link can watch your full video and see your highlights. Every share button below uses it.'
            : mode === 'ready'
              ? 'Publish once and every post, story and message links to a page where people can watch your full video, no sign-in needed.'
              : `Is this you, @${stats.username}? Sign in to publish a public page where anyone can watch your full video.`}
        </p>

        <SharedCount live={live} />

        {!live && (
          <ul className="pl-perks">
            {perks.map((perk) => (
              <li key={perk.text}>
                <Icon name={perk.icon} size={16} />
                {perk.text}
              </li>
            ))}
          </ul>
        )}

        {live ? (
          <div className="pl-actions">
            <div className="pl-linkrow">
              <input
                className="pl-link"
                readOnly
                value={link}
                aria-label="Your public link"
                onFocus={(e) => e.currentTarget.select()}
                data-testid="share-link"
              />
              <button type="button" className="pl-btn pl-btn--primary" onClick={onCopy}>
                <Icon name={copied ? 'check' : 'share'} size={18} />
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <div className="pl-row">
              <a className="pl-btn" href={link} target="_blank" rel="noopener noreferrer">
                <Icon name="arrow-up-right" size={18} />
                Open
                <span className="wr-sr-only"> (opens in a new tab)</span>
              </a>
              {canManage && (
                <>
                  <button type="button" className="pl-btn" onClick={onUpdate} disabled={busy !== null} aria-busy={busy === 'update' || undefined}>
                    <Icon name="refresh" size={18} />
                    {busy === 'update' ? (privateRun ? 'Making a public-only copy…' : 'Updating…') : 'Update with latest stats'}
                  </button>
                  <button
                    type="button"
                    className="pl-btn pl-btn--quiet"
                    onClick={onUnpublish}
                    disabled={busy !== null}
                    aria-busy={busy === 'unpublish' || undefined}
                  >
                    {busy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}
                  </button>
                </>
              )}
            </div>
            {busy === 'update' && <PublishProgress />}
          </div>
        ) : (
          <div className="pl-actions">
            {mode === 'ready' ? (
              <button
                type="button"
                className="pl-btn pl-btn--primary pl-btn--big"
                onClick={onPublish}
                disabled={busy !== null}
                aria-busy={busy === 'publish' || undefined}
                data-testid="share-publish"
              >
                <Icon name="globe" size={20} />
                {busy === 'publish' ? (privateRun ? 'Making a public-only copy…' : 'Publishing…') : 'Create public link'}
              </button>
            ) : (
              <button type="button" className="pl-btn pl-btn--primary pl-btn--big" onClick={() => void beginSignIn()}>
                <Icon name="user" size={20} />
                Sign in with GitHub
              </button>
            )}
            {busy === 'publish' && <PublishProgress />}
            <p className="pl-fine">
              {privateRun
                ? 'Your private contributions stay out: we publish a public-only copy. '
                : 'Private contributions, Copilot billing and local Copilot imports are never included. '}
              Unpublish anytime, here or in Privacy.
            </p>
          </div>
        )}
      </div>

      <div className="pl-mock" aria-hidden="true">
        <div className="pl-mock__bar">
          <span />
          <span />
          <span />
          <em>{displayUrl(previewLink)}</em>
        </div>
        <div className="pl-mock__body">
          <img className="pl-mock__avatar" src={stats.profile.avatarUrl} alt="" loading="lazy" />
          <strong>@{stats.username}</strong>
          <span className="pl-mock__year">{stats.year}</span>
          <span className="pl-mock__play">
            <Icon name="play" size={16} /> Watch the video
          </span>
        </div>
      </div>
    </section>
  )
}
