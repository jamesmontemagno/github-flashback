import { lazy, Suspense, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, FormControl, Heading, Select, Text } from '@primer/react-brand/esm'
import { FaqTrack } from '../app/components/FaqTrack.tsx'
import type { Navigate } from '../app/router.ts'
import { formatCompact, formatDate, formatInt, formatPercent, hourLabel, MONTH_NAMES, plural } from '../app/fmt.ts'
import { useCountUp, useInView } from '../app/hooks.ts'
import { formatList } from '../stats/format.ts'
import { yearOptions } from '../app/years.ts'
import { Icon } from '../app/components/icons.tsx'
import { CopilotHeadIcon } from '../app/components/CopilotHeadIcon.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { Freshness } from '../app/components/Freshness.tsx'
import { ErrorBoundary } from '../app/components/ErrorBoundary.tsx'
import { ReportArrival } from '../app/components/ReportArrival.tsx'
import { ReportSun } from '../app/components/ReportSun.tsx'
import { OtherFlashbacks } from '../app/components/OtherFlashbacks.tsx'
import { TrackDisclosure } from '../app/components/TrackDisclosure.tsx'
import { ReportFaqItemContext } from '../app/components/reportFaq.ts'
import { ExternalLink, Face, Quiet, Section } from '../app/dashboard/common.tsx'
import { MiniBars } from '../app/dashboard/Charts.tsx'
import { MonthlyMix } from '../app/dashboard/MonthlyMix.tsx'
import { ReportChapters } from '../app/dashboard/ReportChapters.tsx'
import type { Contributor, RepoStat, RepoStats } from './types.ts'
import { COPILOT_NAME, hasCopilot } from './compute.ts'
import { ReleaseChart, WeeklyChart } from './RepoChart.tsx'
import { hoursText, isKnown, repoHeadline, statText, weekdayName } from './copy.ts'

const RepoShare = lazy(() => import('./RepoShare.tsx'))
const RepoVideoPanel = lazy(() => import('./RepoVideoPanel.tsx'))
const RepoTheater = lazy(() => import('./RepoTheater.tsx'))

const WALL_LIMIT = 48
const WELCOME_LIMIT = 12
const RELEASE_LIMIT = 12
const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

interface Badge {
  chip: string
  description: string
  tone: 'exact' | 'soft' | 'muted'
}

function badgeFor(stat: RepoStat<unknown>): Badge {
  const note = stat.note ? ` ${stat.note.replace(/\.$/, '')}.` : ''
  if (stat.provenance === 'unavailable') {
    return { chip: 'n/a', tone: 'muted', description: `GitHub would not give us this one (still computing, too large, or rate limited), so it is left blank.${note}` }
  }
  if (stat.atLeast) return { chip: 'at least', tone: 'soft', description: `A lower bound: the real number is at least this high.${note}` }
  if (stat.provenance === 'sampled') {
    return { chip: '≈ sampled', tone: 'soft', description: `Built from a capped sample of the repository's activity, so treat it as a close estimate.${note}` }
  }
  if (stat.provenance === 'estimated') return { chip: '≈ estimated', tone: 'soft', description: `A modelled value, not a count straight from GitHub.${note}` }
  return { chip: 'Exact', tone: 'exact', description: `Straight from GitHub, an authoritative count.${note}` }
}

/** Provenance chip with a tooltip, worded for repositories rather than people. */
function RepoProv({ stat, subject }: { stat: RepoStat<unknown>; subject: string }) {
  const badge = badgeFor(stat)
  return <span className="wr-sr-only">{subject}: {badge.description}</span>
}

/** A number that counts up once scrolled into view; assistive tech always gets the final value. */
function Count({ stat }: { stat: RepoStat<number> }) {
  const [ref, seen] = useInView<HTMLSpanElement>({ threshold: 0.3 })
  const known = isKnown(stat)
  const live = useCountUp(stat.value, seen && known)
  const shown = statText({ ...stat, value: live })
  return (
    <span ref={ref} className="rp-count">
      <span aria-hidden="true">{shown}</span>
      <span className="wr-sr-only">{statText(stat)}</span>
    </span>
  )
}

interface TileProps {
  label: string
  icon: IconName
  stat: RepoStat<number>
  sub?: ReactNode
  big?: boolean
  children?: ReactNode
}

function Tile({ label, icon, stat, sub, big, children }: TileProps) {
  return (
    <li className={`wr-card wr-tile ${big ? 'wr-tile--big' : ''} ${big && !children ? 'rp-tile--solo' : ''}`}>
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
        <RepoProv stat={stat} subject={label} />
      </div>
      <span className="wr-tile__value">
        <Count stat={stat} />
      </span>
      {sub && <p className="wr-tile__sub">{sub}</p>}
      {children}
    </li>
  )
}

function Highlight({ label, value, sub, stat, children }: { label: string; value: ReactNode; sub?: ReactNode; stat: RepoStat<unknown>; children?: ReactNode }) {
  return (
    <li className="wr-card wr-hl">
      <span className="wr-hl__label">
        {label}
        {stat.provenance !== 'exact' && <RepoProv stat={stat} subject={label} />}
      </span>
      <strong className="wr-hl__value">{value}</strong>
      {sub && <span className="wr-hl__sub">{sub}</span>}
      {children}
    </li>
  )
}

function Skeleton({ label }: { label: string }) {
  return (
    <div className="wr-card wr-panel-skeleton rp-skeleton" role="status" aria-live="polite">
      <span className="wr-sr-only">{label}</span>
      <div className="wr-skeleton" style={{ height: 22, width: '38%' }} />
      <div className="wr-skeleton" style={{ height: 16, width: '62%' }} />
      <div className="wr-skeleton" style={{ flex: 1, minHeight: 80 }} />
    </div>
  )
}

/** Loads each media studio only when its chapter is about to scroll into view. */
function DeferredStudio({ stats, kind }: { stats: RepoStats; kind: 'cards' | 'video' }) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '600px 0px', threshold: 0 })
  const Studio = kind === 'cards' ? RepoShare : RepoVideoPanel
  const label = kind === 'cards' ? 'card studio' : 'video studio'
  return (
    <div ref={ref} className="rp-deferred">
      {near ? (
        <ErrorBoundary
          fallback={(reset) => (
            <div className="wr-card wr-panel-error" role="alert">
              <p>The {label} could not load. Your numbers are fine.</p>
              <Button type="button" variant="secondary" onClick={reset} >
                Try again
              </Button>
            </div>
          )}
        >
          <Suspense fallback={<Skeleton label={`Loading the ${label}`} />}>
            <Studio stats={stats} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <Skeleton label={`Loading the ${label}`} />
      )}
    </div>
  )
}

/* ───────── Header ───────── */

function RepoHeader({ stats }: { stats: RepoStats }) {
  const { repo } = stats
  return (
    <header className="wr-dash-head wr-container rp-head">
      <div className="wr-dash-head__names">
        <Heading as="h1" size="2" weight="medium" textWrap="balance" id="rp-title" tabIndex={-1} className="wr-h1 wr-dash-title">
          {repo.name}, <span className="wr-dash-title__year">{stats.year} Flashback</span>
        </Heading>
        <p className="wr-dash-handle">
          <Face src={repo.avatarUrl ?? ''} label={repo.owner} size={24} />
          <ExternalLink href={repo.url}>{repo.fullName}</ExternalLink>
        </p>
        {repo.description && <p className="rp-head__bio">{repo.description}</p>}
        <p className="rp-head__lead">{repoHeadline(stats)}</p>
      </div>

      <ReportSun />
      <ul className="rp-facts" aria-label="Repository facts">
        {stats.demo && <li className="wr-chip wr-chip--accent">Demo · sample data</li>}
        {stats.isPartialYear && (
          <li className="wr-chip">
            <Icon name="calendar" size={14} />
            Jan 1 – {formatDate(stats.through, 'short')}
          </li>
        )}
        <li className="wr-chip">
          <Icon name="star" size={14} />
          {formatCompact(repo.stars)} {plural(repo.stars, 'star')}
        </li>
        <li className="wr-chip">
          <Icon name="repo" size={14} />
          {formatCompact(repo.forks)} {plural(repo.forks, 'fork')}
        </li>
        {repo.language && (
          <li className="wr-chip">
            <Icon name="code" size={14} />
            {repo.language}
          </li>
        )}
        {repo.archived && <li className="wr-chip wr-chip--muted">Archived</li>}
        {repo.isFork && <li className="wr-chip wr-chip--muted">Fork</li>}
      </ul>
    </header>
  )
}

function RepoControls({ stats, navigate, onRefresh }: {
  stats: RepoStats; navigate: Navigate; onRefresh?: () => void
}) {
  const { repo } = stats
  const years = yearOptions()
  const yearList = years.includes(stats.year) ? years : [stats.year, ...years]
  const goto = (year: number) =>
    navigate({ name: 'repo', owner: repo.owner, repo: repo.name, year, ...(stats.demo ? { demo: true } : {}) }, { replace: true })

  return (
    <section className="wr-container rp-more" aria-labelledby="rp-more-title">
      <div className="rp-more__intro">
        <Heading as="h2" size="3" id="rp-more-title">Flash back on more</Heading>
        <p>Keep exploring another year or another repository.</p>
      </div>
      <div className="rp-more__grid">
        <article className="rp-more__card">
          <Heading as="h3" size="6" className="rp-h3">Another year</Heading>
          <p>See how {repo.name} changed in a different year.</p>
          <FormControl id="repo-year" size="medium" className="rp-more__year">
            <FormControl.Label>Choose a year</FormControl.Label>
            <Select size="medium" value={String(stats.year)} onChange={(e) => goto(Number(e.target.value))}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </article>
        <article className="rp-more__card">
          <Heading as="h3" size="6" className="rp-h3">Another repository</Heading>
          <p>Explore a different project&apos;s year in review.</p>
          <Button
            type="button"
            variant="secondary"
            size="medium"
            onClick={() => navigate({ name: 'repo', year: stats.year })}
          >
            Choose a repository
          </Button>
        </article>
      </div>
      {!stats.demo && (
        <Freshness
          fetchedAt={stats.generatedAt}
          onRefresh={onRefresh}
          refreshName="Refresh this report from GitHub"
          className="rp-more__freshness"
        />
      )}
    </section>
  )
}

/* ───────── Sections ───────── */

function Numbers({ stats }: { stats: RepoStats }) {
  const { totals, activity, repo, year } = stats
  const months = activity.months
  const counts = months.value.slice(0, Number(stats.through.slice(5, 7)))
  const newest = [...stats.releases.value].sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  const prSub = [
    isKnown(totals.pullRequestsOpened) ? `${statText(totals.pullRequestsOpened)} opened` : null,
    isKnown(totals.pullRequestsClosedUnmerged) && totals.pullRequestsClosedUnmerged.value > 0 ? `${statText(totals.pullRequestsClosedUnmerged)} closed without merging` : null,
  ].filter(Boolean)

  return (
    <Section id="numbers" eyebrow="The numbers" title="What the community made">
      <ul className="wr-tiles">
        <Tile
          big
          label="Commits"
          icon="commit"
          stat={totals.commits}
          sub={isKnown(activity.activeWeeks) ? `Landed across ${statText(activity.activeWeeks)} active ${plural(activity.activeWeeks.value, 'week')}.` : `Commits to ${repo.name} in ${year}.`}
        >
          {isKnown(months) && counts.some((v) => v > 0) && (
            <MonthlyMix counts={counts} metric="commit" atLeast={months.atLeast}
              estimated={months.provenance === 'sampled' || months.provenance === 'estimated'} />
          )}
        </Tile>
        <Tile label="Pull requests merged" icon="pr" stat={totals.pullRequestsMerged} sub={prSub.length > 0 ? prSub.join(' · ') : 'Ideas that made it in.'} />
        <Tile
          label="Issues closed"
          icon="issue"
          stat={totals.issuesClosed}
          sub={isKnown(totals.issuesOpened) ? `${statText(totals.issuesOpened)} opened, thank you for the reports.` : 'Questions answered and bugs squashed.'}
        />
        <Tile label="Releases" icon="bolt" stat={totals.releases} sub={newest ? `Latest: ${newest.tag}` : 'Shipping is a team sport.'} />
        <Tile
          label="Contributors"
          icon="users"
          stat={totals.contributors}
          sub={
            isKnown(totals.newContributors) && totals.newContributors.value > 0
              ? `${statText(totals.newContributors)} made their first commit here.`
              : stats.people.contributors.value.some((p) => p.kind === 'copilot')
                ? `People who committed in ${year}, plus GitHub Copilot.`
                : `People who committed in ${year}.`
          }
        />
        <Tile label="Stars gained" icon="star" stat={totals.starsGained} sub={`${formatCompact(repo.stars)} stars in total.`} />
        <Tile label="Forks gained" icon="repo" stat={totals.forksGained} sub={`${formatCompact(repo.forks)} forks in total.`} />
      </ul>
    </Section>
  )
}

function Rhythm({ stats }: { stats: RepoStats }) {
  const { activity, year } = stats
  const weeks = activity.weekly
  const day = activity.busiestDay
  const month = activity.busiestMonth
  const weekday = activity.busiestWeekday
  const hour = activity.busiestHour
  const streak = activity.streak

  const items: ReactNode[] = []
  if (isKnown(day) && day.value) {
    items.push(
      <Highlight key="day" label="Busiest day" stat={day} value={formatDate(day.value.date, 'long')} sub={`${formatInt(day.value.commits)} ${plural(day.value.commits, 'commit')} in one day.`} />,
    )
  }
  if (isKnown(month) && month.value) {
    items.push(
      <Highlight key="month" label="Busiest month" stat={month} value={MONTH_NAMES[month.value.month] ?? ''} sub={`${formatInt(month.value.commits)} ${plural(month.value.commits, 'commit')}, the most of any month.`} />,
    )
  }
  if (isKnown(weekday) && weekday.value) {
    const days = activity.weekdays.value
    items.push(
      <Highlight
        key="weekday"
        label="Favourite day to ship"
        stat={weekday}
        value={`${weekdayName(weekday.value.weekday)}s`}
        sub={`${formatPercent(weekday.value.share)} of commits landed on a ${weekdayName(weekday.value.weekday)}.`}
      >
        {days && <MiniBars values={days} labels={WEEKDAY_INITIALS} highlight={weekday.value.weekday} caption="Commits by day of the week" />}
      </Highlight>,
    )
  }
  if (isKnown(hour) && hour.value) {
    items.push(<Highlight key="hour" label="Busiest hour" stat={hour} value={hourLabel(hour.value.hour)} sub="In each committer's local time." />)
  }
  if (isKnown(streak) && streak.value && streak.value.length > 1) {
    items.push(
      <Highlight
        key="streak"
        label="Longest streak"
        stat={streak}
        value={`${formatInt(streak.value.length)} ${plural(streak.value.length, streak.value.unit)}`}
        sub={`In a row with at least one commit.`}
      />,
    )
  }
  if (isKnown(activity.activeWeeks) && weeks.value.length > 0) {
    const total = weeks.value.length
    const pct = total > 0 ? activity.activeWeeks.value / total : 0
    items.push(
      <Highlight key="weeks" label="Active weeks" stat={activity.activeWeeks} value={`${formatInt(activity.activeWeeks.value)} of ${total}`} sub={`${formatPercent(pct)} of the year had a commit.`} />,
    )
  }

  return (
    <Section id="rhythm" eyebrow="The rhythm" title="One week at a time">
      {isKnown(weeks) && weeks.value.length > 0 ? (
        <div className="wr-card rp-chart-card">
          <div className="rp-chart-card__head">
            <Heading as="h3" size="6" className="rp-h3">Commits per week</Heading>
            {weeks.provenance !== 'exact' && <RepoProv stat={weeks} subject="Commits per week" />}
          </div>
          <WeeklyChart weeks={weeks.value} year={year} />
        </div>
      ) : (
        <Quiet>GitHub is still crunching the weekly numbers for this repository. Try again in a minute and they should be ready.</Quiet>
      )}
      {items.length > 0 && <ul className="wr-highlights">{items}</ul>}
    </Section>
  )
}

function WallItem({ person }: { person: Contributor }) {
  const copilot = person.kind === 'copilot'
  const name = copilot ? COPILOT_NAME : person.login
  const commits = `${formatInt(person.commits)} ${plural(person.commits, 'commit')}`
  return (
    <li className={`rp-wall__item${copilot ? ' rp-wall__item--copilot' : ''}`}>
      <a
        className="rp-wall__link"
        href={person.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {copilot ? (
          <span className="rp-wall__copilot">
            <CopilotHeadIcon size={64} />
          </span>
        ) : (
          <Face src={person.avatarUrl ?? ''} label={person.login} size={64} />
        )}
        <span className="rp-wall__name">{name}</span>
        <span className="wr-sr-only">, </span>
        <span className="rp-wall__count">{commits}</span>
        <span className="wr-sr-only"> (opens {copilot ? 'the GitHub Copilot page' : 'GitHub profile'} in a new tab)</span>
      </a>
    </li>
  )
}

interface ContributorScan {
  run: () => Promise<void>
  status?: 'running' | 'done' | 'error'
  message?: string
}

function People({ stats, contributorScan }: { stats: RepoStats; contributorScan?: ContributorScan }) {
  const { people, totals, repo, year } = stats
  const [showAll, setShowAll] = useState(false)
  const list = people.scope === 'year' ? people.contributors.value : []
  const known = isKnown(people.contributors) && list.length > 0
  const shown = list.slice(0, WALL_LIMIT)
  const rest = list.length - shown.length
  const welcome = list.filter((p) => p.firstTime).slice(0, WELCOME_LIMIT)
  const partial = people.contributors.provenance !== 'exact'

  return (
    <Section
      id="people"
      eyebrow="The people"
      title="Thank you"
      lead={`Recognizing contributors to ${repo.name} in ${year}.`}
    >
      {known ? (
        <>
          <ul className="rp-wall" aria-label="Contributors">
            {shown.map((p) => (
              <WallItem key={p.login} person={p} />
            ))}
          </ul>
          {rest > 0 && (
            <TrackDisclosure icon="users" open={showAll} handleOpen={setShowAll}
              title={showAll ? 'Show fewer contributors' : `Show all ${formatInt(list.length)} contributors`}>
              {showAll && (
                <ul className="rp-wall" aria-label="More contributors">
                  {list.slice(WALL_LIMIT).map((p) => <WallItem key={p.login} person={p} />)}
                </ul>
              )}
            </TrackDisclosure>
          )}
          {partial && people.contributors.note && <p className="rp-wall__note wr-muted">{people.contributors.note}.</p>}
          {people.truncated && <p className="rp-wall__note wr-muted">This is a partial contributor list. There may be more people to thank.</p>}
          {people.bots > 0 && (
            <p className="rp-wall__note wr-muted">
              {`${formatInt(people.bots)} ${list.some((p) => p.kind === 'copilot') ? 'other ' : ''}${plural(people.bots, 'bot')} helped too and ${plural(people.bots, 'was', 'were')} left off the wall.`}
            </p>
          )}
          {welcome.length > 0 && (
            <div className="wr-card rp-welcome">
              <div className="rp-welcome__head">
                <Heading as="h3" size="6" className="rp-h3">
                  <Icon name="heart" size={18} /> Welcome to the crew
                </Heading>
                <p className="wr-muted">
                  {isKnown(totals.newContributors)
                    ? `${statText(totals.newContributors)} ${plural(totals.newContributors.value, 'person', 'people')} made a first commit to ${repo.name} in ${year}.`
                    : `Here is who we could spot making a first commit to ${repo.name} in ${year}.`}
                </p>
              </div>
              <ul className="rp-welcome__list">
                {welcome.map((p) => {
                  const copilot = p.kind === 'copilot'
                  return (
                    <li key={p.login}>
                      <a className="wr-chip rp-welcome__chip" href={p.url} target="_blank" rel="noopener noreferrer">
                        {copilot ? (
                          <span className="rp-welcome__copilot">
                            <CopilotHeadIcon size={22} />
                          </span>
                        ) : (
                          <Face src={p.avatarUrl ?? ''} label={p.login} size={22} />
                        )}
                        {copilot ? COPILOT_NAME : p.login}
                        <span className="wr-sr-only"> (opens {copilot ? 'the GitHub Copilot page' : 'GitHub profile'} in a new tab)</span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </>
      ) : people.scope === 'all-time' ? (
        <Quiet>This saved report has no credits for {year}. Refresh to look for contributors who committed that year.</Quiet>
      ) : people.contributors.provenance === 'exact' ? (
        <Quiet>
          No contributor profiles to show for {repo.name} in {year}. Bot accounts other than GitHub Copilot are left off this wall. Thank you to everyone who helped build it.
        </Quiet>
      ) : isKnown(people.contributors) ? (
        <Quiet>No GitHub profiles could be identified in this sample. That does not mean nobody contributed.</Quiet>
      ) : (
        <Quiet>GitHub could not provide the contributor list this time. Refresh the stats to try again.</Quiet>
      )}
      {contributorScan && (
        <div className="rp-wall__scan">
          <Button type="button" variant="secondary" size="small"
            aria-disabled={contributorScan.status === 'running' || contributorScan.status === 'done' || undefined}
            aria-describedby="rp-contributor-scan-status" onClick={() => void contributorScan.run()}>
            Find more contributors
          </Button>
          <p id="rp-contributor-scan-status" className="rp-wall__note wr-muted" role="status">
            {contributorScan.message ?? 'Scan more dated commits on the default branch for profiles missing from this report.'}
          </p>
        </div>
      )}
    </Section>
  )
}

function CopilotSection({ stats }: { stats: RepoStats }) {
  const { copilot, totals, repo, year } = stats
  if (!hasCopilot(stats)) return null
  const shown = (stat: RepoStat<number>): boolean => isKnown(stat) && stat.value > 0
  const split = [
    shown(copilot.agentCommits) ? `${statText(copilot.agentCommits)} by the coding agent` : null,
    shown(copilot.coAuthoredCommits) ? `${statText(copilot.coAuthoredCommits)} co-authored` : null,
  ].filter(Boolean)
  const share = shown(copilot.commits) && shown(totals.commits) ? copilot.commits.value / totals.commits.value : null
  return (
    <Section
      id="copilot"
      eyebrow="The AI teammate"
      title={`Copilot in ${repo.name}.`}
      lead={
        share !== null && share <= 1
          ? `GitHub Copilot had a hand in about ${formatPercent(share)} of the commits to ${repo.name} in ${year}.`
          : `How GitHub Copilot pitched in on ${repo.name} during ${year}.`
      }
    >
      <div className="rp-copilot">
        <ul className="wr-tiles rp-copilot__tiles">
          <Tile label="Copilot commits" icon="commit" stat={copilot.commits} sub={split.length > 0 ? split.join(' · ') : 'Commits written with Copilot.'} />
          <Tile
            label="Coding agent pull requests"
            icon="pr"
            stat={copilot.agentPullRequests}
            sub={isKnown(copilot.agentPullRequestsMerged) ? `${statText(copilot.agentPullRequestsMerged)} merged.` : 'Opened by the Copilot coding agent.'}
          />
          <Tile label="Pull requests reviewed" icon="eye" stat={copilot.reviewedPullRequests} sub="Reviewed by Copilot code review." />
        </ul>
      </div>
    </Section>
  )
}

function Speed({ stats }: { stats: RepoStats }) {
  const { speed, repo, year } = stats
  const within = speed.mergedWithinDay
  const anything = isKnown(speed.medianMergeHours) || isKnown(speed.medianIssueCloseHours)
  const mergeKnown = isKnown(speed.medianMergeHours) && speed.medianMergeHours.value !== null
  const issueKnown = isKnown(speed.medianIssueCloseHours) && speed.medianIssueCloseHours.value !== null

  return (
    <Section id="speed" eyebrow="The pace" title="How quickly things moved" lead={`The typical wait for a pull request or an issue in ${repo.name} during ${year}.`}>
      {anything ? (
        <ul className="wr-highlights">
          <Highlight
            label="Typical time to merge"
            stat={speed.medianMergeHours}
            value={hoursText(speed.medianMergeHours)}
            sub={mergeKnown ? 'The median pull request, from opened to merged.' : 'No merged pull requests to measure.'}
          />
          {isKnown(within) && within.value !== null && (
            <li className="wr-card wr-hl wr-hl--ring">
              <div>
                <span className="wr-hl__label">
                  Same-day merges
                  {within.provenance !== 'exact' && <RepoProv stat={within} subject="Same-day merges" />}
                </span>
                <strong className="wr-hl__value">{formatPercent(within.value)}</strong>
                <span className="wr-hl__sub">of merged pull requests went in the same day.</span>
              </div>
              <div className="wr-ring" style={{ ['--pct' as string]: `${within.value * 100}%` }} aria-hidden="true">
                <span>{formatPercent(within.value)}</span>
              </div>
            </li>
          )}
          <Highlight
            label="Typical time to close an issue"
            stat={speed.medianIssueCloseHours}
            value={hoursText(speed.medianIssueCloseHours)}
            sub={issueKnown ? 'The median issue, from opened to closed.' : 'No closed issues to measure.'}
          />
        </ul>
      ) : (
        <Quiet>There were not enough merged pull requests or closed issues to measure a typical pace.</Quiet>
      )}
    </Section>
  )
}

function Languages({ stats }: { stats: RepoStats }) {
  const slices = stats.languages.value
  if (!isKnown(stats.languages) || slices.length === 0) return null
  const summary = `Languages: ${formatList(slices.map((s) => `${s.name} ${formatPercent(s.share, s.share < 0.1 ? 1 : 0)}`))}.`
  return (
    <div className="wr-card rp-langs">
      <div className="rp-chart-card__head">
        <Heading as="h3" size="6" className="rp-h3">What it's written in</Heading>
        {stats.languages.provenance !== 'exact' && <RepoProv stat={stats.languages} subject="Languages" />}
      </div>
      <div className="rp-langs__bar" role="img" aria-label={summary}>
        {slices.map((s) => (
          <i key={s.name} style={{ flexGrow: Math.max(s.share, 0.004) }} />
        ))}
      </div>
      <ul className="rp-langs__legend" aria-hidden="true">
        {slices.map((s) => (
          <li key={s.name}>
            <span className="rp-dot" />
            <strong>{s.name}</strong>
            <span>{formatPercent(s.share, s.share < 0.1 ? 1 : 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Releases({ stats }: { stats: RepoStats }) {
  const all = [...stats.releases.value].sort((a, b) => a.date.localeCompare(b.date))
  const known = isKnown(stats.releases)
  const shown = all.slice(-RELEASE_LIMIT)
  const hidden = all.length - shown.length
  return (
    <div className="rp-release-layout">
      {known && all.length > 0 && (
        <ReleaseChart releases={all} through={stats.through} partial={!!stats.releases.atLeast} />
      )}
      <div className="wr-card rp-releases">
        <div className="rp-chart-card__head">
          <Heading as="h3" size="6" className="rp-h3">Release timeline</Heading>
          {known && stats.releases.provenance !== 'exact' && <RepoProv stat={stats.releases} subject="Releases" />}
        </div>
        {known && shown.length > 0 ? (
          <>
            {hidden > 0 && <p className="wr-muted rp-releases__more">Showing the latest {shown.length} of {formatInt(all.length)} releases.</p>}
            <ol className="rp-timeline">
              {shown.map((r) => (
                <li key={`${r.tag}-${r.date}`} className="rp-timeline__item">
                  <time className="rp-timeline__date" dateTime={r.date}>
                    {formatDate(r.date, 'short')}
                  </time>
                  <span className="rp-timeline__dot" aria-hidden="true" />
                  <div className="rp-timeline__body">
                    <ExternalLink className="rp-timeline__tag" href={r.url}>
                      {r.name && r.name !== r.tag ? r.name : r.tag}
                    </ExternalLink>
                    {r.name && r.name !== r.tag && <span className="rp-timeline__sub">{r.tag}</span>}
                    {r.prerelease && <span className="wr-chip wr-chip--muted">Pre-release</span>}
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="wr-muted">{known ? `No releases were published in ${stats.year}.` : "GitHub didn't give us the release list this time."}</p>
        )}
      </div>
    </div>
  )
}

function Stack({ stats }: { stats: RepoStats }) {
  const hasLanguages = isKnown(stats.languages) && stats.languages.value.length > 0
  if (!hasLanguages) return null
  return (
    <Section id="stack" title="What the code is made of">
      <Languages stats={stats} />
    </Section>
  )
}

function PersonalityCard({ stats }: { stats: RepoStats }) {
  const { personality } = stats
  return (
    <Section id="personality" eyebrow="The personality" title="This repository is…">
      <article className="wr-card rp-personality">
        <div className="rp-personality__body">
          <Heading as="h3" size="6" className="rp-personality__name">{personality.name}</Heading>
          <p className="rp-personality__tagline">{personality.tagline}</p>
          <p className="rp-personality__copy">{personality.copy}</p>
        </div>
        {personality.traits.length > 0 && (
          <ul className="rp-personality__traits" aria-label="What earned this label">
            {personality.traits.map((t) => (
              <li key={t.label} className="rp-trait">
                <span className="rp-trait__value">{t.value}</span>
                <span className="rp-trait__label">{t.label}</span>
              </li>
            ))}
          </ul>
        )}
      </article>
    </Section>
  )
}

function RepoMethodology({ stats }: { stats: RepoStats }) {
  const { budget, notes } = stats
  const requests = budget.requests
  const limit = budget.authenticated ? '5,000 requests an hour while signed in' : '60 requests an hour without signing in'
  return (
    <FaqTrack id="repo-methodology" title="How these numbers were made">
      <div className="rp-notes">
        <Text as="p" size="200" variant="muted">
          {stats.demo ? 'Sample data: no requests were made to GitHub.' : (
            <>
              This report used {formatInt(requests)} of GitHub's API {plural(requests, 'request')} ({limit}). Collected {formatDate(stats.generatedAt.slice(0, 10), 'long')}.{' '}
              Complete reports are saved in this browser so a revisit costs no requests.
            </>
          )}
        </Text>
        <Text as="p" size="200" variant="muted">
          ≈ marks an estimate or sample; + means at least that many.
        </Text>
        {notes.length > 0 && (
          <ul className="rp-notes__list">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </div>
    </FaqTrack>
  )
}

function Nothing({ stats }: { stats: RepoStats }) {
  return (
    <section className="wr-section wr-container rp-nothing">
      <div className="wr-card rp-nothing__card">
        <Icon name="sparkle" size={22} />
        <p>
          {stats.notYetCreated
            ? `Try a later year to see ${stats.repo.fullName}'s story.`
            : `There is nothing to flash back on yet. Once ${stats.repo.fullName} has a few commits, come back and this page will fill up.`}
        </p>
      </div>
    </section>
  )
}

export default function RepoResults({ stats, navigate, onRefresh, reveal, onArrive, contributorScan }: {
  stats: RepoStats; navigate: Navigate; onRefresh?: () => void; reveal: boolean; onArrive?: () => void; contributorScan?: ContributorScan
}) {
  return (
    <ReportArrival kind="repository" subject={stats.repo.fullName} year={stats.year} reveal={reveal}
      canPlayVideo={!stats.notYetCreated && !stats.repo.isEmpty} onArrive={onArrive}>
      {(openVideo) => <RepoReport stats={stats} navigate={navigate} onRefresh={onRefresh} openVideo={openVideo} contributorScan={contributorScan} />}
    </ReportArrival>
  )
}

function RepoReport({ stats, navigate, onRefresh, openVideo, contributorScan }: {
  stats: RepoStats; navigate: Navigate; onRefresh?: () => void; openVideo: boolean; contributorScan?: ContributorScan
}) {
  const empty = stats.notYetCreated || stats.repo.isEmpty
  const [theater, setTheater] = useState<'arrival' | 'studio' | null>(() => openVideo && !empty ? 'arrival' : null)
  const close = useCallback(() => {
    setTheater(null)
    requestAnimationFrame(() => document.getElementById(theater === 'studio' ? 'rp-fullscreen' : 'rp-title')?.focus({ preventScroll: true }))
  }, [theater])
  const setReportFaqItem = useContext(ReportFaqItemContext)
  useEffect(() => {
    if (!setReportFaqItem) return
    setReportFaqItem(<RepoMethodology stats={stats} />)
    return () => setReportFaqItem(null)
  }, [setReportFaqItem, stats])

  return (
    <div className="wr-dashboard rp-results fb-kind-scope--repo">
      {theater && !empty && <ErrorBoundary fallback={() => <p role="alert">The recap could not load. <button type="button" onClick={close}>See repo stats</button></p>}>
        <Suspense fallback={null}><RepoTheater stats={stats} onClose={close} /></Suspense>
      </ErrorBoundary>}
      <RepoHeader stats={stats} />
      {empty ? (
        <Nothing stats={stats} />
      ) : (
        <ReportChapters key={`${stats.repo.fullName}:${stats.year}`} id="repo-chapters"
          label="Your repository Flashback story" navigationLabel="Repository Flashback chapters"
          chapters={[
            { label: 'Overview', content: <><Numbers stats={stats} /><Stack stats={stats} /><PersonalityCard stats={stats} /></> },
            { label: 'Timeline', content: <><Rhythm stats={stats} /><Speed stats={stats} /></> },
            { label: 'Contributors', content: <><People stats={stats} contributorScan={contributorScan} /><CopilotSection stats={stats} /></> },
            { label: 'Releases', content: <Section id="releases" title="Shipped this year"><Releases stats={stats} /></Section> },
            { label: 'Video', content: (
              <Section id="video" eyebrow="The year in motion" title="Built together. Worth celebrating." lead="A repository recap, or a thank-you to its contributors.">
                <Button id="rp-fullscreen" type="button" variant="secondary" size="medium" onClick={() => setTheater('studio')}>Play recap full screen</Button>
                {!theater && <DeferredStudio stats={stats} kind="video" />}
              </Section>
            ) },
            { label: 'Share', content: (
              <Section id="share" title="Shareable cards" visuallyHideTitle>
                <DeferredStudio stats={stats} kind="cards" />
              </Section>
            ) },
          ]} />
      )}
      {stats.warnings.length > 0 && (
        <div className="rp-warnings wr-container">
          <ul className="rp-notes__list" aria-label="Report warnings">
            {stats.warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}
      <RepoControls stats={stats} navigate={navigate} onRefresh={onRefresh} />
      <OtherFlashbacks current="repo" year={stats.year} />
    </div>
  )
}
