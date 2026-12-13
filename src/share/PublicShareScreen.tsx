import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import type { PublicWrappedSnapshot, PublicWrappedSnapshotV1, PublicWrappedSnapshotV2 } from './publicSnapshot.ts'
import { fetchPublicShare, publicShareHref } from './publicShareApi.ts'
import { usePublicSharingEnabled } from './config.ts'
import { formatStatNumber } from '../stats/copy.ts'
import { formatDateWithYear, formatNumber, monthName } from '../stats/format.ts'
import type { Stat as StatValue } from '../stats/types.ts'
import { shouldOpenTheater } from '../video/theaterPrefs.ts'
import { useDocumentTitle, useMatchMedia } from '../app/hooks.ts'
import { routeHref } from '../app/router.ts'
import { OtherFlashbacks } from '../app/components/OtherFlashbacks.tsx'
import { copyPlainText } from './flow.ts'
import '../app/styles/status.css'
import './publicShare.css'

const VideoTheater = lazy(() => import('../video/VideoTheater.tsx'))

type LoadState = 'loading' | 'ready' | 'missing' | 'error'

const ownerName = (snapshot: PublicWrappedSnapshot) =>
  (snapshot.schemaVersion === 2 ? snapshot.stats.profile.name : snapshot.displayName) || `@${snapshot.username}`

function PublicWrappedPlayer({ snapshot }: { snapshot: PublicWrappedSnapshotV1 }) {
  const [playing, setPlaying] = useState(false)
  const [scene, setScene] = useState(0)
  const scenes = [
    {
      eyebrow: 'A YEAR ON GITHUB',
      headline: `@${snapshot.username}`,
      detail: `${snapshot.year} Flashback`,
    },
    {
      eyebrow: 'MADE OF MOMENTUM',
      headline: formatNumber(snapshot.totals.contributions),
      detail: 'public contributions',
    },
    {
      eyebrow: 'YOUR SIGNATURE',
      headline: snapshot.archetype.title,
      detail: snapshot.archetype.tagline,
    },
  ]

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      if (scene === scenes.length - 1) {
        setPlaying(false)
        setScene(0)
      } else setScene((current) => current + 1)
    }, 4200)
    return () => window.clearTimeout(timer)
  }, [playing, scene, scenes.length])

  return (
    <div className="public-wrap-player" data-testid="public-wrap-player">
      <div className="public-wrap-stage" aria-live="polite">
        <div className="public-wrap-orb public-wrap-orb--one" aria-hidden="true" />
        <div className="public-wrap-orb public-wrap-orb--two" aria-hidden="true" />
        <img className="public-wrap-avatar" src={snapshot.avatarUrl} alt="" width={88} height={88} />
        <p className="public-wrap-eyebrow">{scenes[scene].eyebrow}</p>
        <h2 key={`title-${scene}`} className="public-wrap-headline">
          {scenes[scene].headline}
        </h2>
        <p key={`detail-${scene}`} className="public-wrap-detail">
          {scenes[scene].detail}
        </p>
        <div className="public-wrap-meter" aria-hidden="true">
          <span
            style={{
              transform: `scaleX(${(scene + (playing ? 0.1 : 0)) / scenes.length})`,
            }}
          />
        </div>
      </div>
      <Button
        type="button"
        variant="primary"
        size="medium"
        className="public-wrap-play"
        onClick={() => {
          setScene(0)
          setPlaying(true)
        }}
      >
        {playing ? 'Playing your recap…' : scene > 0 ? 'Replay your recap' : `Play ${snapshot.year} Flashback`}
      </Button>
      <p className="public-wrap-caption">A short animated recap, rendered in your browser. No video file is stored.</p>
    </div>
  )
}

const loadingCaptions = [
  'Rewinding the tape…',
  'Lighting up the contribution graph…',
  'Finding their busiest day…',
  'Counting commits, pull requests, and reviews…',
  'Cueing up the soundtrack…',
]

const LOADING_COLS_WIDE = 30
const LOADING_COLS_NARROW = 16

function loadingLevel(index: number): 1 | 2 | 3 | 4 {
  const h = ((index * 2654435761) >>> 0) % 10
  return h < 2 ? 1 : h < 5 ? 2 : h < 8 ? 3 : 4
}

/** Indeterminate contribution-graph fill shown while a public snapshot downloads. */
function PublicShareLoading({ username, year }: { username: string; year: number }) {
  const compact = useMatchMedia('(max-width: 640px)')
  const reducedMotion = useMatchMedia('(prefers-reduced-motion: reduce)')
  const cols = compact ? LOADING_COLS_NARROW : LOADING_COLS_WIDE
  const total = cols * 7
  const [tick, setTick] = useState(0)
  const [avatarOk, setAvatarOk] = useState(true)

  useEffect(() => {
    if (reducedMotion) return
    const id = window.setInterval(() => setTick((t) => t + 1), 90)
    return () => window.clearInterval(id)
  }, [reducedMotion])

  const cycle = total + 30
  const lit = reducedMotion ? Math.round(total * 0.6) : Math.min(total, (tick * 2) % cycle)
  const caption = loadingCaptions[Math.floor(tick / 36) % loadingCaptions.length]
  const cells = useMemo(() => Array.from({ length: total }, (_, i) => i), [total])

  return (
    <section
      className="wr-loading wr-container public-wrap-loading"
      aria-labelledby="public-loading-title"
      aria-busy="true"
      data-testid="public-wrap-loading"
    >
      <span className="wr-loading__who">
        {avatarOk && (
          <img
            src={`https://github.com/${encodeURIComponent(username)}.png?size=64`}
            alt=""
            width={32}
            height={32}
            onError={() => setAvatarOk(false)}
          />
        )}
        @{username} · {year}
      </span>
      <Heading as="h1" size="1" id="public-loading-title" className="wr-h1 wr-loading__title">
        Rewinding their year…
      </Heading>
      <div className="wr-fill" style={{ ['--cols' as string]: cols }} aria-hidden="true">
        {cells.map((i) => (
          <i
            key={i}
            className={`wr-heat wr-heat--${i < lit ? loadingLevel(i) : 0}${i < lit ? ' wr-heat--lit' : ''}${i >= lit && i < lit + 3 ? ' wr-heat--next' : ''}`}
            style={i >= lit && i < lit + 3 ? { animationDelay: `${(i - lit) * 160}ms` } : undefined}
          />
        ))}
      </div>
      <p className="wr-loading__label" role="status" aria-live="polite">
        Loading this public Flashback…
      </p>
      <p key={caption} className="wr-loading__caption" aria-hidden="true">
        {caption}
      </p>
    </section>
  )
}

export default function PublicShareScreen({ username, year }: { username: string; year: number }) {
  const publicSharing = usePublicSharingEnabled()
  const [state, setState] = useState<LoadState>('loading')
  const [snapshot, setSnapshot] = useState<PublicWrappedSnapshot | null>(null)
  useDocumentTitle(
    snapshot ? `${ownerName(snapshot)}’s ${snapshot.year} Flashback · GitHub Flashback` : 'Public Flashback · GitHub Flashback',
  )

  useEffect(() => {
    if (!publicSharing) return
    let active = true
    void fetchPublicShare(username, year).then(
      (result) => {
        if (!active) return
        setSnapshot(result)
        setState(result ? 'ready' : 'missing')
      },
      () => {
        if (active) setState('error')
      },
    )
    return () => {
      active = false
    }
  }, [username, year, publicSharing])

  if (publicSharing && state === 'loading') return <PublicShareLoading username={username} year={year} />
  if (!publicSharing || state === 'missing') {
    return (
      <section className="wr-section public-wrap-message">
        <div className="wr-container">
          <p className="wr-eyebrow">Link unavailable</p>
          <Heading as="h1" size="1" className="wr-h2">{publicSharing ? 'This Flashback is not public right now' : 'Public snapshot links are disabled'}</Heading>
          {publicSharing && <p className="wr-lead">The owner may not have published it, or may have unpublished it.</p>}
          <p className="wr-muted">Meanwhile, see your own year on GitHub: commits, pull requests, your busiest day, and your developer archetype.</p>
          <div className="public-wrap-cta-row" data-testid="public-wrap-missing-cta">
            <Button as="a" variant="primary" size="medium" href={routeHref({ name: 'landing' })}>
              Create your own Flashback
            </Button>
          </div>
        </div>
      </section>
    )
  }
  if (state === 'error' || !snapshot) {
    return (
      <section className="wr-section public-wrap-message" role="alert">
        <div className="wr-container">
          <p className="wr-eyebrow">Could not load this Flashback</p>
          <Heading as="h1" size="1" className="wr-h2">The share service is temporarily unavailable</Heading>
          <p className="wr-lead">Please try again in a moment.</p>
          <div className="public-wrap-cta-row" data-testid="public-wrap-error-cta">
            <Button as="a" variant="primary" size="medium" href={routeHref({ name: 'landing' })}>
              Create your own Flashback
            </Button>
          </div>
        </div>
      </section>
    )
  }

  if (snapshot.schemaVersion === 2) return <FullPublicWrapped snapshot={snapshot} />

  return (
    <section className="wr-section public-wrap" aria-labelledby="public-wrap-title">
      <div className="wr-container public-wrap-inner">
        <p className="wr-eyebrow">A year on GitHub</p>
        <Heading as="h1" size="1" id="public-wrap-title" className="wr-h2">
          {snapshot.displayName || `@${snapshot.username}`}’s {snapshot.year} Flashback
        </Heading>
        <PublicWrappedPlayer snapshot={snapshot} />
        <div className="public-wrap-stats" aria-label="Public highlights">
          <Stat label="Contributions" value={snapshot.totals.contributions} />
          <Stat label="Commits" value={snapshot.totals.commits} />
          <Stat label="Pull requests" value={snapshot.totals.pullRequests} />
          <Stat label="Active days" value={snapshot.totals.activeDays} />
        </div>
        {snapshot.languages.length > 0 && (
          <section className="public-wrap-languages" aria-labelledby="public-wrap-languages-title">
            <Heading as="h2" size="3" id="public-wrap-languages-title" className="wr-h3">
              Top languages
            </Heading>
            <ul>
              {snapshot.languages.map((language) => (
                <li key={language.name}>
                  <span className="public-wrap-language-dot" style={{ backgroundColor: language.color }} aria-hidden="true" />
                  <span>{language.name}</span>
                  <span>{Math.round(language.share * 100)}%</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="public-wrap-privacy">
          Shared by the account owner. This page contains only the public snapshot they chose to publish.
        </p>
        <YourTurn snapshot={snapshot} />
      </div>
      <OtherFlashbacks current="profile" year={snapshot.year} />
    </section>
  )
}

function YourTurn({ snapshot }: { snapshot: PublicWrappedSnapshot }) {
  return (
    <div className="public-wrap-cta" data-testid="public-wrap-cta">
      <Heading as="h2" size="3" className="wr-h3">Your turn</Heading>
      <p className="wr-muted">See your own year on GitHub: commits, pull requests, your busiest day, and your developer archetype.</p>
      <div className="public-wrap-cta-row">
        <Button as="a" variant="primary" size="medium" href={routeHref({ name: 'landing' })}>
          Start my flashback
        </Button>
        <CopyLinkButton link={publicShareHref(snapshot.username, snapshot.year)} />
      </div>
    </div>
  )
}

/** Current public links: the full video first, then the owner's public highlights. */
function FullPublicWrapped({ snapshot }: { snapshot: PublicWrappedSnapshotV2 }) {
  const { stats } = snapshot
  const name = ownerName(snapshot)
  const [theater, setTheater] = useState(shouldOpenTheater)
  const closeTheater = useCallback(() => setTheater(false), [])
  const { totals, calendar } = stats
  const busiestDay = calendar.busiestDay
  const busiestMonth = calendar.busiestMonth
  const streak = calendar.longestStreak.days
  const languages = stats.languages.slice(0, 5)
  const repos = stats.topRepos.slice(0, 3)
  return (
    <section className="wr-section public-wrap" aria-labelledby="public-wrap-title">
      {theater && (
        <Suspense fallback={null}>
          <VideoTheater stats={stats} onClose={closeTheater} viewer={{ name }} />
        </Suspense>
      )}
      <div className="wr-container public-wrap-inner">
        <img className="public-wrap-avatar" src={stats.profile.avatarUrl} alt="" width={96} height={96} />
        <p className="wr-eyebrow">A year on GitHub</p>
        <Heading as="h1" size="1" id="public-wrap-title" className="wr-h2">
          {name}’s {stats.year} Flashback
        </Heading>
        <p className="public-wrap-archetype">
          <strong>{stats.archetype.title}</strong>
          <span>{stats.archetype.tagline}</span>
        </p>
        <Button type="button" variant="primary" size="medium" className="public-wrap-play"  onClick={() => setTheater(true)} data-testid="public-wrap-watch">
          Play the video
        </Button>
        <div className="public-wrap-stats" aria-label="Public highlights">
          <Stat label="Contributions" value={totals.contributions} />
          <Stat label="Commits" value={totals.commits} />
          <Stat label="Pull requests" value={totals.pullRequests} />
          <Stat label="Issues opened" value={totals.issuesOpened} />
          <Stat label="Reviews" value={totals.reviews} />
          <Stat label="Active days" value={calendar.activeDays} />
        </div>
        <div className="public-wrap-moments" aria-label="Big moments">
          {busiestDay && (
            <Moment label="Busiest day" value={formatDateWithYear(busiestDay.date)} detail={`${formatNumber(busiestDay.count)} contributions`} />
          )}
          {busiestMonth && (
            <Moment label="Busiest month" value={monthName(busiestMonth.month)} detail={`${formatNumber(busiestMonth.count)} contributions`} />
          )}
          {streak > 0 && <Moment label="Longest streak" value={`${formatNumber(streak)} ${streak === 1 ? 'day' : 'days'}`} detail="in a row" />}
        </div>
        {languages.length > 0 && (
          <section className="public-wrap-languages" aria-labelledby="public-wrap-languages-title">
            <Heading as="h2" size="3" id="public-wrap-languages-title" className="wr-h3">
              Top languages
            </Heading>
            <ul>
              {languages.map((language) => (
                <li key={language.name}>
                  <span className="public-wrap-language-dot" style={{ backgroundColor: language.color }} aria-hidden="true" />
                  <span>{language.name}</span>
                  <span>{Math.round(language.share * 100)}%</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {repos.length > 0 && (
          <section className="public-wrap-languages" aria-labelledby="public-wrap-repos-title">
            <Heading as="h2" size="3" id="public-wrap-repos-title" className="wr-h3">
              Top repositories
            </Heading>
            <ul>
              {repos.map((repo) => (
                <li key={repo.fullName}>
                  <a href={repo.url} target="_blank" rel="noopener noreferrer">
                    {repo.fullName}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="public-wrap-privacy">
          Shared by the account owner. The public profile graph can include private contribution counts, but not private repository details.
        </p>
        <YourTurn snapshot={snapshot} />
      </div>
      <OtherFlashbacks current="profile" year={snapshot.year} />
    </section>
  )
}

function Moment({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="public-wrap-moment">
      <span>{label}</span>
      <strong>{value}</strong>
      <span>{detail}</span>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number | StatValue<number> }) {
  return (
    <div className="public-wrap-stat">
      <strong>{typeof value === 'number' ? formatNumber(value) : formatStatNumber(value)}</strong>
      <span>{label}</span>
    </div>
  )
}

function CopyLinkButton({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button variant="secondary" size="medium"
      type="button"
      onClick={() => {
        void copyPlainText(link).then((ok) => setCopied(ok))
      }}
    >
      {copied ? 'Link copied' : 'Copy this link'}
    </Button>
  )
}
