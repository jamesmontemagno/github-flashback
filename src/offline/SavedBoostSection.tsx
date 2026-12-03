import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import type { ReactNode } from 'react'
import { ExternalLink, Quiet, Section } from '../app/dashboard/common.tsx'
import { formatInt, formatPercent, plural } from '../app/fmt.ts'
import type { BoostStats, WrappedStats } from '../stats/types.ts'
import '../boost/boost.css'
import './offline.css'

/** Only ever link to github.com over https (the file was checked on import, this keeps the page safe on its own). */
function githubUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'github.com' ? parsed.href : null
  } catch {
    return null
  }
}

function Tile({ label, icon, value, sub }: { label: string; icon: IconName; value: number | undefined; sub?: string }) {
  return (
    <li className="wr-card wr-tile">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
      </div>
      <span className={`wr-tile__value${value === undefined ? ' wr-tile__value--na' : ''}`}>
        {value === undefined ? 'n/a' : formatInt(value)}
      </span>
      {sub && <p className="wr-tile__sub">{sub}</p>}
    </li>
  )
}

function Panel({ label, icon, children }: { label: string; icon: IconName; children: ReactNode }) {
  return (
    <article className="wr-card wr-boost__panel">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
      </div>
      {children}
    </article>
  )
}

function PrPanel({ pr }: { pr: NonNullable<BoostStats['biggestPr']> }) {
  const priv = pr.isPrivate === true
  const href = priv ? null : githubUrl(pr.url)
  return (
    <Panel label="Biggest pull request" icon="pr">
      {href ? (
        <ExternalLink className="wr-pr__title" href={href}>
          {pr.title}
        </ExternalLink>
      ) : (
        <strong className="wr-pr__title">{pr.title}</strong>
      )}
      {priv ? (
        <span className="wr-pr__repo">
          <Icon name="lock" size={14} />
          Private repository, name kept off the page
        </span>
      ) : pr.repo ? (
        <span className="wr-pr__repo">
          <Icon name="repo" size={14} />
          {pr.repo}
        </span>
      ) : null}
      <ul className="wr-pr__stats" aria-label="Pull request size">
        <li className="wr-pr__add">+{formatInt(pr.additions)}</li>
        <li className="wr-pr__del">−{formatInt(pr.deletions)}</li>
        <li className="wr-pr__files">
          {formatInt(pr.changedFiles)} {plural(pr.changedFiles, 'file')}
        </li>
      </ul>
    </Panel>
  )
}

/**
 * The Boost chapter of a saved copy: the saved exact numbers, read-only. There is no token, no unlock and no
 * refresh here, because nothing about a saved copy is live.
 */
export function SavedBoostSection({ stats }: { stats: WrappedStats }) {
  const boost = stats.boost
  if (!boost) return null
  const strict = boost.includesPrivate === false
  const empty =
    boost.privateContributions === undefined &&
    boost.linesAdded === undefined &&
    boost.linesDeleted === undefined &&
    !boost.biggestPr &&
    !boost.reviewOutcomes &&
    !boost.discussions &&
    boost.reactionsReceived === undefined
  const reviews = boost.reviewOutcomes
  const reviewTotal = reviews ? reviews.approved + reviews.changesRequested + reviews.commented : 0

  return (
    <Section
      id="boost"
      eyebrow="Boost"
      title="The exact numbers."
      lead={strict ? 'Saved with public activity only.' : 'Saved with private contributions counted.'}
    >
      <div className="of-boost">
        {empty ? (
          <Quiet>This copy has no extra numbers in it.</Quiet>
        ) : (
          <>
            <ul className="wr-tiles" aria-label="Exact numbers">
              {!strict && (
                <Tile
                  label="Private contributions"
                  icon="lock"
                  value={boost.privateContributions}
                  sub="Counted by GitHub. Names and details of private work are never shown."
                />
              )}
              <Tile label="Reactions received" icon="heart" value={boost.reactionsReceived} />
              <Tile
                label="Discussions started"
                icon="comment"
                value={boost.discussions?.started}
                sub={boost.discussions ? `${formatInt(boost.discussions.answered)} answered` : undefined}
              />
            </ul>
            <div className="wr-boost__row">
              {boost.linesAdded !== undefined && boost.linesDeleted !== undefined && (
                <Panel label="Lines changed" icon="code">
                  <div className="wr-lines__nums">
                    <span className="wr-lines__num wr-lines__num--add">
                      +{formatInt(boost.linesAdded)}
                      <small>added</small>
                    </span>
                    <span className="wr-lines__num wr-lines__num--del">
                      −{formatInt(boost.linesDeleted)}
                      <small>removed</small>
                    </span>
                  </div>
                </Panel>
              )}
              {boost.biggestPr && <PrPanel pr={boost.biggestPr} />}
            </div>
            {reviews && (
              <div className="wr-boost__row wr-boost__row--even">
                <Panel label="Review outcomes" icon="eye">
                  <div className="wr-boost__big">
                    {formatInt(reviewTotal)}
                    <small>{plural(reviewTotal, 'review')}</small>
                  </div>
                  {reviewTotal > 0 && (
                    <ul className="wr-reviews__legend">
                      {(
                        [
                          ['Approved', reviews.approved],
                          ['Changes requested', reviews.changesRequested],
                          ['Commented', reviews.commented],
                        ] as const
                      ).map(([name, n]) => (
                        <li key={name}>
                          <span>{name}</span>
                          <b>{formatInt(n)}</b>
                          <span>{formatPercent(n / reviewTotal)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}
          </>
        )}
        <p className="of-boost__note">
          {strict
            ? 'These numbers were saved from public activity only.'
            : 'These numbers were saved with private contributions counted, so share the file carefully.'}{' '}
          Nothing here was refreshed.
        </p>
      </div>
    </Section>
  )
}
