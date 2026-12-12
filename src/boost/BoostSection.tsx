import type { ReactNode } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { ExternalLink, ProvChip, Quiet, Section } from '../app/dashboard/common.tsx'
import { formatInt, formatPercent, plural } from '../app/fmt.ts'
import { formatList } from '../stats/format.ts'
import { useCountUp, useInView } from '../app/hooks.ts'
import { routeHref } from '../app/router.ts'
import type { Navigate } from '../app/router.ts'
import type { BoostStats, CopilotStats, Stat, WrappedStats } from '../stats/types.ts'
import { isSignInEnabled } from '../auth/config.ts'
import { beginSignIn } from '../auth/session.ts'
import { requestUnwrap } from '../app/unwrapRequest.ts'
import { setIncludePrivate, useIncludePrivate, useTokenLogin } from './tokenStore.ts'
import './boost.css'

export interface BoostSectionProps {
  stats: WrappedStats
  mode: 'live' | 'demo'
  navigate: Navigate
}

const exact = (note?: string): Stat<number> => ({ value: 0, provenance: 'exact', ...(note ? { note } : {}) })
const missing = (note: string): Stat<number> => ({ value: 0, provenance: 'unavailable', note })

/** Only ever link to github.com over https: the URL comes from an API response. */
function githubUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'github.com' ? parsed.href : null
  } catch {
    return null
  }
}

const isEmpty = (boost: BoostStats) =>
  boost.privateContributions === undefined &&
  boost.linesAdded === undefined &&
  boost.linesDeleted === undefined &&
  !boost.biggestPr &&
  !boost.reviewOutcomes &&
  !boost.discussions &&
  boost.reactionsReceived === undefined

/** True when the run was limited to public data (Boost with "Include private contributions" off). */
const isStrict = (boost: BoostStats) => boost.includesPrivate === false

/**
 * The "see your own numbers" action: flash back on the signed-in account, or sign in. Builds without sign-in configured
 * (forks, local dev) have no way to add one, so they get no action.
 */
function useOwnAction(navigate: Navigate): { label: string; run: () => void } | null {
  const login = useTokenLogin()
  if (login) {
    return {
      label: `Flash back on @${login}`,
      run: () => {
        requestUnwrap(login)
        navigate({ name: 'landing' })
      },
    }
  }
  if (!isSignInEnabled()) return null
  return { label: 'Sign in to see yours', run: () => void beginSignIn('#/') }
}

/** A number that counts up once scrolled into view; assistive tech always gets the final value. */
function CountUp({ value, prefix = '', className }: { value: number; prefix?: string; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>({ threshold: 0.3 })
  const live = useCountUp(value, seen)
  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">
        {prefix}
        {formatInt(live)}
      </span>
      <span className="wr-sr-only">
        {prefix}
        {formatInt(value)}
      </span>
    </span>
  )
}

interface TileProps {
  label: string
  icon: IconName
  value: number | undefined
  sub: ReactNode
  note?: string
  whyMissing: string
}

function BoostTile({ label, icon, value, sub, note, whyMissing }: TileProps) {
  return (
    <li className="wr-card wr-tile">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
        <ProvChip stat={value === undefined ? missing(whyMissing) : exact(note)} subject={label} />
      </div>
      {value === undefined ? (
        <span className="wr-tile__value wr-tile__value--na">n/a</span>
      ) : (
        <CountUp value={value} className="wr-tile__value" />
      )}
      <p className="wr-tile__sub">{value === undefined ? whyMissing : sub}</p>
    </li>
  )
}

function PanelHead({ label, icon, stat }: { label: string; icon: IconName; stat: Stat<number> }) {
  return (
    <div className="wr-tile__top">
      <span className="wr-tile__label">
        <Icon name={icon} size={16} />
        {label}
      </span>
      <ProvChip stat={stat} subject={label} />
    </div>
  )
}

function LinesPanel({
  added,
  deleted,
  year,
  strict,
}: {
  added: number | undefined
  deleted: number | undefined
  year: number
  strict: boolean
}) {
  const label = 'Lines changed'
  const source = strict ? 'public pull requests' : 'pull requests'
  if (added === undefined || deleted === undefined) {
    return (
      <article className="wr-card wr-boost__panel">
        <PanelHead label={label} icon="code" stat={missing('GitHub did not return line counts.')} />
        <p className="wr-tile__sub">
          {strict
            ? 'No line counts came back for your public pull requests this year.'
            : 'Line counts need access to your pull requests, and GitHub did not share them this time.'}
        </p>
      </article>
    )
  }
  const max = Math.max(added, deleted, 1)
  const width = (n: number) => (n <= 0 ? 0 : Math.max(2, (n / max) * 100))
  const net = added - deleted
  return (
    <article className="wr-card wr-boost__panel">
      <PanelHead label={label} icon="code" stat={exact(`Added up from the ${source} you opened in ${year}.`)} />
      <div className="wr-lines__nums">
        <span className="wr-lines__num wr-lines__num--add">
          <CountUp value={added} prefix="+" />
          <small>added</small>
        </span>
        <span className="wr-lines__num wr-lines__num--del">
          <CountUp value={deleted} prefix="−" />
          <small>removed</small>
        </span>
      </div>
      <div
        className="wr-lines__bar"
        role="img"
        aria-label={`${formatInt(added)} lines added and ${formatInt(deleted)} lines removed`}
      >
        <span className="wr-lines__half wr-lines__half--del">
          <i style={{ width: `${width(deleted)}%` }} />
        </span>
        <span className="wr-lines__axis" />
        <span className="wr-lines__half wr-lines__half--add">
          <i style={{ width: `${width(added)}%` }} />
        </span>
      </div>
      <p className="wr-tile__sub">
        Net {net >= 0 ? '+' : '−'}
        {formatInt(Math.abs(net))} {plural(Math.abs(net), 'line')}, added up from the {source} you opened in {year}.
      </p>
    </article>
  )
}

function PrPanel({ pr, strict }: { pr: BoostStats['biggestPr']; strict: boolean }) {
  const label = 'Biggest pull request'
  if (!pr) {
    return (
      <article className="wr-card wr-boost__panel">
        <PanelHead label={label} icon="pr" stat={missing('GitHub did not return a pull request.')} />
        <p className="wr-tile__sub">
          {strict
            ? 'No public pull request came back for this year.'
            : 'No pull request came back for this year.'}
        </p>
      </article>
    )
  }
  const priv = pr.isPrivate === true
  const href = priv ? null : githubUrl(pr.url)
  return (
    <article className="wr-card wr-boost__panel">
      <PanelHead label={label} icon="pr" stat={exact('The pull request with the most lines changed this year.')} />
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
    </article>
  )
}

const outcomes = [
  { key: 'approved', label: 'Approved', color: 'var(--fb-mint)' },
  { key: 'changesRequested', label: 'Changes requested', color: 'var(--fb-pink)' },
  { key: 'commented', label: 'Commented', color: 'var(--fb-cyan)' },
] as const

function ReviewsPanel({ reviews }: { reviews: BoostStats['reviewOutcomes'] }) {
  const label = 'Review outcomes'
  if (!reviews) {
    return (
      <article className="wr-card wr-boost__panel">
        <PanelHead label={label} icon="eye" stat={missing('GitHub did not return review outcomes.')} />
        <p className="wr-tile__sub">No review outcomes came back for this year.</p>
      </article>
    )
  }
  const total = reviews.approved + reviews.changesRequested + reviews.commented
  return (
    <article className="wr-card wr-boost__panel">
      <PanelHead label={label} icon="eye" stat={exact('Reviews you submitted this year, by the outcome you chose.')} />
      <div className="wr-boost__big">
        <CountUp value={total} />
        <small>{plural(total, 'review')}</small>
      </div>
      {total > 0 ? (
        <>
          <div
            className="wr-stack"
            role="img"
            aria-label={formatList(outcomes.map((o) => `${formatInt(reviews[o.key])} ${o.label.toLowerCase()}`))}
          >
            {outcomes.map((o) =>
              reviews[o.key] > 0 ? <i key={o.key} style={{ ['--n' as string]: reviews[o.key], ['--c' as string]: o.color }} /> : null,
            )}
          </div>
          <ul className="wr-reviews__legend">
            {outcomes.map((o) => (
              <li key={o.key}>
                <span className="wr-swatch" aria-hidden="true" style={{ ['--c' as string]: o.color }} />
                <span>{o.label}</span>
                <b>{formatInt(reviews[o.key])}</b>
                <span>{formatPercent(reviews[o.key] / total)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="wr-tile__sub">No reviews submitted this year.</p>
      )}
    </article>
  )
}

function PremiumPanel({ premium, credits }: { premium: CopilotStats['premium']; credits?: CopilotStats['credits'] }) {
  const label = 'Copilot premium requests'
  if (!premium && !credits) {
    return (
      <article className="wr-card wr-boost__panel">
        <PanelHead label={label} icon="bolt" stat={missing('Reported only for Copilot plans billed to your own account.')} />
        <p className="wr-tile__sub">
                        Nothing came back. GitHub shares Copilot usage only for plans billed to your own account. Seats managed by an
              organization or enterprise are not included.
        </p>
      </article>
    )
  }
  const top = Math.max(1, ...(premium?.byModel.map((m) => m.requests) ?? []))
  return (
    <article className="wr-card wr-boost__panel">
      <PanelHead
        label={premium ? label : 'Copilot AI credits'}
        icon="bolt"
        stat={exact('Reported by GitHub billing for plans billed to your own account.')}
      />
      {premium && (
        <>
          <div className="wr-boost__big">
            <CountUp value={premium.totalRequests} />
            <small>{premium.favoriteModel ? `mostly ${premium.favoriteModel}` : plural(premium.totalRequests, 'request')}</small>
          </div>
          {premium.byModel.length > 0 && (
            <ul className="wr-prem__models" aria-label="Premium requests by model">
              {premium.byModel.slice(0, 5).map((m, i) => (
                <li key={m.model}>
                  <span title={m.model}>{m.model}</span>
                  <span className="wr-bar" aria-hidden="true" style={{ ['--i' as string]: i }}>
                    <i style={{ width: `${(m.requests / top) * 100}%` }} />
                  </span>
                  <b>{formatInt(m.requests)}</b>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {credits && <CreditsBlock credits={credits} />}
    </article>
  )
}

function formatCost(cost: number): string {
  if (cost > 0 && cost < 0.01) return '<$0.01'
  return `$${cost.toFixed(2)}`
}

/** Tokens and cost from the AI credit usage report; only rendered when GitHub returned some. */
function CreditsBlock({ credits }: { credits: NonNullable<CopilotStats['credits']> }) {
  const top = Math.max(0.0001, ...credits.byModel.map((m) => m.cost))
  return (
    <div className="wr-prem__credits">
      <p className="wr-tile__sub">
        <strong>AI credits:</strong> {formatInt(credits.tokensIn)} tokens in, {formatInt(credits.tokensOut)} tokens out,{' '}
        {formatCost(credits.cost)} in all.
      </p>
      {credits.byModel.length > 0 && (
        <ul className="wr-prem__models" aria-label="AI credit cost by model">
          {credits.byModel.slice(0, 3).map((m, i) => (
            <li key={m.model}>
              <span title={m.model}>{m.model}</span>
              <span className="wr-bar" aria-hidden="true" style={{ ['--i' as string]: i }}>
                <i style={{ width: `${(m.cost / top) * 100}%` }} />
              </span>
              <b>{formatCost(m.cost)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Numbers({ stats, mode, navigate }: BoostSectionProps) {
  const boost = stats.boost ?? {}
  const live = mode === 'live'
  const strict = isStrict(boost)
  const privateOn = useIncludePrivate()
  const own = useOwnAction(navigate)

  return (
    <div className="wr-boost">
      <div className="wr-boost__bar">
        {live ? (
          <>
            <span className="wr-boost__badge">
              <Icon name="check" size={12} /> Signed in
            </span>
            <p>
              {strict
                ? 'Counted with your GitHub sign-in, using public data only. Read-only access that stays in this tab.'
                : 'Counted with your GitHub sign-in. Read-only access that stays in this tab.'}
            </p>
            <label className="wr-boost__private">
              <input type="checkbox" checked={privateOn} onChange={(e) => setIncludePrivate(e.target.checked)} />
              Include private contributions
            </label>
          </>
        ) : (
          <>
            <span className="wr-boost__badge wr-boost__badge--sample">
              <Icon name="bolt" size={12} /> Sample Boost
            </span>
            <p>Made-up numbers for a made-up profile. Signed in with GitHub, this chapter shows yours.</p>
            {own && (
              <button type="button" className="wr-link-button" onClick={own.run}>
                {own.label}
              </button>
            )}
          </>
        )}
      </div>

      {isEmpty(boost) ? (
        <>
          <Quiet>
            GitHub did not return any extra numbers for your account this time. Signing in again can help.{' '}
            {isSignInEnabled() && (
              <button type="button" className="wr-link-button" onClick={() => void beginSignIn(window.location.hash)}>
                Sign in again
              </button>
            )}
          </Quiet>
          <PremiumPanel premium={stats.copilot.premium} credits={stats.copilot.credits} />
        </>
      ) : (
        <>
          <ul className="wr-tiles" aria-label="Exact numbers">
            {!strict && (
              <BoostTile
                label="Private contributions"
                icon="lock"
                value={boost.privateContributions}
                sub={
                  boost.privateContributions === 0
                    ? 'Zero can mean “Include private contributions on my profile” is off and the Flashback app is not installed where your private repositories live.'
                    : 'Counted by GitHub. Names and details of private work are never shown.'
                }
                note="Repositories where the Flashback app is installed are counted in full. Elsewhere, GitHub only shares a total when “Include private contributions on my profile” is on."
                whyMissing="GitHub did not return a private contribution count. Turn on “Include private contributions on my profile,” or install the Flashback app on the account or organization that owns the repositories."
              />
            )}
            <BoostTile
              label="Reactions received"
              icon="heart"
              value={boost.reactionsReceived}
              sub="Emoji reactions other people gave your work."
              whyMissing="GitHub did not return a reaction count this time."
            />
            <BoostTile
              label="Discussions started"
              icon="comment"
              value={boost.discussions?.started}
              sub={boost.discussions ? `${formatInt(boost.discussions.answered)} answered` : undefined}
              whyMissing="GitHub did not return discussion counts this time."
            />
          </ul>

          <div className="wr-boost__row">
            <LinesPanel added={boost.linesAdded} deleted={boost.linesDeleted} year={stats.year} strict={strict} />
            <PrPanel pr={boost.biggestPr} strict={strict} />
          </div>
          <div className="wr-boost__row wr-boost__row--even">
            <ReviewsPanel reviews={boost.reviewOutcomes} />
            <PremiumPanel premium={stats.copilot.premium} credits={stats.copilot.credits} />
          </div>
        </>
      )}

      <p className="wr-boost__foot">
        {strict
          ? 'Boost only counts public activity right now. Turn on “Include private contributions” to add the rest. Anything GitHub holds back shows as n/a instead of a guess.'
          : 'Boost only reads what your GitHub sign-in can see, so these numbers describe the signed-in account. Anything GitHub holds back shows as n/a instead of a guess.'}
      </p>
    </div>
  )
}

const ghosts: { icon: IconName; label: string }[] = [
  { icon: 'calendar', label: 'Exact calendar and yearly totals' },
  { icon: 'code', label: 'Lines changed' },
  { icon: 'pr', label: 'Biggest pull request' },
  { icon: 'eye', label: 'Review outcomes' },
  { icon: 'comment', label: 'Discussions' },
  { icon: 'heart', label: 'Reactions received' },
  { icon: 'bolt', label: 'Copilot premium requests' },
]

function Unlock({ mode, navigate }: { mode: 'live' | 'demo'; navigate: Navigate }) {
  const live = mode === 'live'
  const login = useTokenLogin()
  const own = useOwnAction(navigate)
  return (
    <div className="wr-card wr-unlock wr-unlock--solo">
      <div className="wr-unlock__pitch">
        <span className="wr-boost__badge">
          <Icon name="bolt" size={12} /> Boost
        </span>
        <Heading as="h3" size="6" className="wr-h3">See the numbers public data cannot</Heading>
        <p>
          {login
            ? 'Signing in unlocks contribution calendars for any profile. Lines changed, PR and review details, discussions, reactions, and eligible Copilot usage are available for your own account only.'
            : 'Sign in with GitHub to unlock an exact contribution calendar, lines changed, PR and review details, discussions, reactions, and eligible Copilot usage. Read-only access that stays in this tab.'}
        </p>
        <ul className="wr-ghost" aria-label="What Boost adds">
          {ghosts.map((g) => (
            <li key={g.label}>
              <span className="wr-ghost__label">
                <Icon name={g.icon} size={16} />
                {g.label}
              </span>
              <span className="wr-ghost__value" aria-hidden="true">
                ••••
              </span>
            </li>
          ))}
        </ul>
        {live && own ? (
          <div className="wr-unlock__actions">
            <Button type="button" variant="primary" size="medium" onClick={own.run}>
              {own.label}
            </Button>
            <Button as="a" variant="secondary" size="medium"  href={routeHref({ name: 'demo', variant: 'boost' })}>
              <Icon name="bolt" size={16} /> See Boost in the demo
            </Button>
          </div>
        ) : live ? (
          <a className="wr-unlock__demo" href={routeHref({ name: 'demo', variant: 'boost' })}>
            See Boost in the demo <Icon name="arrow-right" size={16} />
          </a>
        ) : (
          <div className="wr-unlock__actions">
            <Button as="a" variant="primary" size="medium" leadingVisual={<Icon name="bolt" size={16} />} href={routeHref({ name: 'demo', variant: 'boost' })}>
              See Boost in the demo
            </Button>
            {own && (
              <Button variant="secondary" size="medium" type="button"  onClick={own.run}>
                {own.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Exact numbers when the run used a sign-in; otherwise an invitation to sign in. Boost only ever counts the
 * signed-in account, so a signed-in visitor looking at someone else's Flashback gets no section at all.
 */
export function BoostSection({ stats, mode, navigate }: BoostSectionProps) {
  const login = useTokenLogin()
  if (mode === 'live' && login && login.toLowerCase() !== stats.username.toLowerCase()) return null

  if (stats.boost !== null) {
    return (
      <Section
        id="boost"
        eyebrow="Boost"
        title="The exact numbers"
        lead={mode === 'live' ? 'Counted with your GitHub sign-in, in this tab only.' : 'A sample of what signing in adds.'}
      >
        <Numbers stats={stats} mode={mode} navigate={navigate} />
      </Section>
    )
  }

  return (
    <Section
      id="boost"
      eyebrow="Boost"
      title="Want the exact numbers?"
      lead="Public data cannot see everything. Exact numbers come from your own signed-in account."
    >
      <Unlock mode={mode} navigate={navigate} />
    </Section>
  )
}
