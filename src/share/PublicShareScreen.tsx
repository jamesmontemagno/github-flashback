import { useEffect, useState } from 'react'
import type { PublicWrappedSnapshot } from './publicSnapshot.ts'
import { fetchPublicShare } from './publicShareApi.ts'
import { formatNumber } from '../stats/format.ts'
import { useDocumentTitle } from '../app/hooks.ts'
import { routeHref } from '../app/router.ts'
import { copyPlainText } from './flow.ts'
import './publicShare.css'

type LoadState = 'loading' | 'ready' | 'missing' | 'error'

function PublicWrappedPlayer({ snapshot }: { snapshot: PublicWrappedSnapshot }) {
  const [playing, setPlaying] = useState(false)
  const [scene, setScene] = useState(0)
  const scenes = [
    {
      eyebrow: 'A YEAR ON GITHUB',
      headline: `@${snapshot.username}`,
      detail: `${snapshot.year} Wrapped`,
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
              width: `${((scene + (playing ? 0.1 : 0)) / scenes.length) * 100}%`,
            }}
          />
        </div>
      </div>
      <button
        type="button"
        className="wr-button wr-button--primary public-wrap-play"
        onClick={() => {
          setScene(0)
          setPlaying(true)
        }}
      >
        {playing ? 'Playing your recap…' : scene > 0 ? 'Replay your recap' : `Play ${snapshot.year} Wrapped`}
      </button>
      <p className="public-wrap-caption">A short animated recap, rendered in your browser. No video file is stored.</p>
    </div>
  )
}

export default function PublicShareScreen({ username, year }: { username: string; year: number }) {
  const [state, setState] = useState<LoadState>('loading')
  const [snapshot, setSnapshot] = useState<PublicWrappedSnapshot | null>(null)
  useDocumentTitle(
    snapshot ? `${snapshot.displayName || `@${snapshot.username}`}’s ${snapshot.year} Wrapped · GitHub Wrapped` : 'Public GitHub Wrapped',
  )

  useEffect(() => {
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
  }, [username, year])

  if (state === 'loading') {
    return (
      <section className="wr-section public-wrap-message" role="status">
        Loading this public Wrapped…
      </section>
    )
  }
  if (state === 'missing') {
    return (
      <section className="wr-section public-wrap-message">
        <div className="wr-container">
          <p className="wr-eyebrow">Link unavailable</p>
          <h1 className="wr-h2">This Wrapped is not public right now.</h1>
          <p className="wr-lead">The owner may not have published it, or may have unpublished it.</p>
        </div>
      </section>
    )
  }
  if (state === 'error' || !snapshot) {
    return (
      <section className="wr-section public-wrap-message" role="alert">
        <div className="wr-container">
          <p className="wr-eyebrow">Could not load this Wrapped</p>
          <h1 className="wr-h2">The share service is temporarily unavailable.</h1>
          <p className="wr-lead">Please try again in a moment.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="wr-section public-wrap" aria-labelledby="public-wrap-title">
      <div className="wr-container public-wrap-inner">
        <p className="wr-eyebrow">A year on GitHub</p>
        <h1 id="public-wrap-title" className="wr-h2">
          {snapshot.displayName || `@${snapshot.username}`}’s {snapshot.year} Wrapped
        </h1>
        <PublicWrappedPlayer snapshot={snapshot} />
        <div className="public-wrap-stats" aria-label="Public highlights">
          <Stat label="Contributions" value={snapshot.totals.contributions} />
          <Stat label="Commits" value={snapshot.totals.commits} />
          <Stat label="Pull requests" value={snapshot.totals.pullRequests} />
          <Stat label="Active days" value={snapshot.totals.activeDays} />
        </div>
        {snapshot.languages.length > 0 && (
          <section className="public-wrap-languages" aria-labelledby="public-wrap-languages-title">
            <h2 id="public-wrap-languages-title" className="wr-h3">
              Top languages
            </h2>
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
        <div className="public-wrap-cta" data-testid="public-wrap-cta">
          <h2 className="wr-h3">Your turn</h2>
          <p className="wr-muted">See your own year on GitHub: commits, pull requests, your busiest day and your developer archetype.</p>
          <div className="public-wrap-cta-row">
            <a className="wr-button wr-button--primary" href={routeHref({ name: 'landing' })}>
              Wrap up my year
            </a>
            <CopyLinkButton />
          </div>
        </div>
      </div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="public-wrap-stat">
      <strong>{formatNumber(value)}</strong>
      <span>{label}</span>
    </div>
  )
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="wr-button"
      onClick={() => {
        void copyPlainText(window.location.href).then((ok) => setCopied(ok))
      }}
    >
      {copied ? 'Link copied' : 'Copy this link'}
    </button>
  )
}
