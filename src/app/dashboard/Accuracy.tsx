import type { WrappedStats } from '../../stats/types.ts'
import { Icon } from '../components/icons.tsx'
import { TrackDisclosure } from '../components/TrackDisclosure.tsx'
import { isEstimatedCalendar } from './calendarSource.ts'
import { isSignInEnabled } from '../../auth/config.ts'

export function Accuracy({ stats }: { stats: WrappedStats }) {
  const signIn = isSignInEnabled()
  return (
    <section id="section-accuracy" tabIndex={-1} className="wr-section wr-dash-section is-seen" aria-labelledby="heading-accuracy">
      <div className="wr-container">
        <TrackDisclosure
          as="h2"
          icon="info"
          title={
            <>
              <span id="heading-accuracy">How accurate is this?</span>
              <span className="wr-accuracy__hint">Exact, estimated, and detected numbers, and what we could not see.</span>
            </>
          }
        >
          <div className="wr-accuracy__body">
            <p>
              {stats.mode === 'boost' || stats.calendar.source === 'graphql' ? (
                <>
                  Flashback reads <strong>public</strong> GitHub data, plus the extra numbers{' '}
                  your GitHub sign-in can access.
                </>
              ) : (
                <>
                  Flashback only reads <strong>public</strong> GitHub data, straight from GitHub&rsquo;s own APIs.
                </>
              )}{' '}
              {isEstimatedCalendar(stats) ? (
                <>
                  Your daily calendar is built from public search results, so it is an <strong>estimate</strong> and a lower
                  bound: quiet days can look quieter than they were.{' '}
                  {signIn
                    ? 'When available, Flashback uses the public profile graph, then GitHub’s signed-in calendar.'
                    : 'Flashback uses a complete public profile graph when available. Signing in adds another calendar source and yearly totals.'}{' '}
                </>
              ) : (
                <>
                  Your daily calendar and contribution total are <strong>exact</strong> counts from{' '}
                  {stats.calendar.source === 'profile'
                    ? 'the public GitHub profile graph.'
                    : 'GitHub’s signed-in calendar, which can differ from the public profile graph.'}{' '}
                  Flashback prefers the public profile graph, so totals match the profile.{' '}
                </>
              )}
              Contributions include commits, pull requests, reviews, and other activity. A <strong>+</strong> means at least that many.
              Anything marked <em>≈ estimated</em> is based on a sample, and <em>detected</em> means we spotted a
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
        </TrackDisclosure>
      </div>
    </section>
  )
}
