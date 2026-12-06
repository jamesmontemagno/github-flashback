import type { WrappedStats } from '../../stats/types.ts'
import { Icon } from '../components/icons.tsx'
import { isEstimatedCalendar } from './CalendarEstimate.tsx'
import { isSignInEnabled } from '../../auth/config.ts'

/** Native <details> keeps the section keyboard- and screen-reader-friendly with zero JS. */
export function Accuracy({ stats }: { stats: WrappedStats }) {
  const signIn = isSignInEnabled()
  return (
    <section id="section-accuracy" tabIndex={-1} className="wr-section wr-dash-section is-seen" aria-labelledby="heading-accuracy">
      <div className="wr-container">
        <details className="wr-card wr-accuracy">
          <summary className="wr-accuracy__summary">
            <span className="wr-accuracy__icon" aria-hidden="true">
              <Icon name="info" size={20} />
            </span>
            <span>
              <strong id="heading-accuracy" className="wr-accuracy__title">
                How accurate is this?
              </strong>
              <span className="wr-accuracy__hint">Exact, estimated and detected numbers, and what we could not see.</span>
            </span>
            <span className="wr-accuracy__chevron" aria-hidden="true">
              <Icon name="chevron" size={20} />
            </span>
          </summary>
          <div className="wr-accuracy__body">
            <p>
              {stats.mode === 'boost' ? (
                <>
                  Wrapped reads <strong>public</strong> GitHub data, plus the extra numbers{' '}
                  {signIn ? 'your GitHub sign-in' : 'your own PAT'} can access.
                </>
              ) : (
                <>
                  Wrapped only reads <strong>public</strong> GitHub data, straight from GitHub&rsquo;s own APIs.
                </>
              )}{' '}
              {isEstimatedCalendar(stats) ? (
                <>
                  Your daily calendar is built from public search results, so it is an <strong>estimate</strong> and a lower
                  bound: quiet days can look quieter than they were.{' '}
                  {signIn
                    ? 'Signed in with GitHub, your own Wrapped gets the exact calendar and yearly totals.'
                    : 'Boost with a token for the exact calendar and your yearly totals.'}{' '}
                </>
              ) : (
                <>
                  Your daily calendar and contribution total are <strong>exact</strong>, the same numbers your profile graph
                  shows.{' '}
                </>
              )}
              Anything marked <em>≈ estimated</em> is extrapolated from a sample, and <em>detected</em> means we spotted a
              signal (like a Copilot trailer) that GitHub does not count for us.
            </p>
            {stats.notes.length > 0 ? (
              <ul className="wr-accuracy__notes">
                {stats.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : (
              <p className="wr-muted">No special caveats for this year.</p>
            )}
            <a className="wr-link-button" href="#/about">
              Read the full methodology <Icon name="arrow-right" size={16} />
            </a>
          </div>
        </details>
      </div>
    </section>
  )
}
