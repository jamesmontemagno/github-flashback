import { useEffect, useMemo, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import type { CollectProgress } from '../../data/types.ts'
import { formatCommitSearch, formatCountdown, formatInt, formatTimeLeft } from '../fmt.ts'
import { useDocumentTitle, useElapsed, useMatchMedia } from '../hooks.ts'
import { progressFraction, parseWaitSeconds } from '../wrappedState.ts'
import { Icon } from '../components/icons.tsx'
import { RewindCounter } from '../components/RewindCounter.tsx'
import { useHasBoostToken, useIncludePrivate, useTokenSource } from '../../boost/tokenStore.ts'
import '../../boost/boost.css'
import '../styles/status.css'
import '../styles/landing.css'

const captions = [
  'Counting the commits you swore were quick fixes',
  'Asking your pull requests how they feel about merging',
  'Finding your busiest Tuesday',
  'Teaching the contribution graph to count in green',
  'Checking who stayed up past midnight',
  'Looking for Copilot’s fingerprints',
  'Polishing your streak',
  'Ranking your most-used commit words',
  'Dusting off branches you forgot about',
  'Tallying review comments, politely',
]

const boostCaptions = [
  'Counting the work only you can see',
  'Adding up every line you added and removed',
  'Finding your biggest pull request',
  'Tallying the reactions your work got',
  'Sorting your reviews by how they ended',
]

function withoutTrailingEllipsis(text: string): string {
  return text.replace(/(?:\.{3}|…)\s*$/, '')
}

const COLS_WIDE = 30
const COLS_NARROW = 16

/** Deterministic pseudo-random level in 1..4 for a lit cell. */
function levelFor(index: number): 1 | 2 | 3 | 4 {
  const h = ((index * 2654435761) >>> 0) % 10
  return h < 2 ? 1 : h < 5 ? 2 : h < 8 ? 3 : 4
}

/** Skipping the exact count is offered only when it would save this long. */
const SKIP_PROMPT_SECONDS = 30

/** Routine search pacing shorter than this stays silent; only real limits or long pauses are worth a banner. */
const NOTABLE_PACING_SECONDS = 10

const isPacing = (message: string | undefined): boolean => !!message && /^pacing/i.test(message)

function waitSecondsOf(message: string | undefined): number | null {
  if (!isPacing(message)) return parseWaitSeconds(message)
  const match = /(\d+)\s*s\b/i.exec(message ?? '')
  return match ? Number(match[1]) : null
}

/** Whether a wait message deserves the "slow down" banner rather than passing silently. */
function isNotableWait(message: string | undefined): boolean {
  if (!message) return false
  if (!isPacing(message)) return true
  return (waitSecondsOf(message) ?? 0) >= NOTABLE_PACING_SECONDS
}

/** Seconds left on a "waiting 12s" style message, restarting when the message changes. */
function useWaitCountdown(message: string | undefined): { seconds: number | null; text: string | null } {
  const parsed = waitSecondsOf(message)
  const [elapsed, setElapsed] = useState({ message, seconds: 0 })
  // A new message restarts the countdown during render, so the banner never shows the previous wait.
  if (elapsed.message !== message) setElapsed({ message, seconds: 0 })

  useEffect(() => {
    if (parsed === null) return
    const started = Date.now()
    const id = window.setInterval(() => setElapsed({ message, seconds: (Date.now() - started) / 1000 }), 500)
    return () => window.clearInterval(id)
  }, [message, parsed])

  return {
    seconds: parsed === null ? null : Math.max(0, parsed - (elapsed.message === message ? elapsed.seconds : 0)),
    text: message ?? null,
  }
}

interface LoadingScreenProps {
  username: string
  year: number
  progress: CollectProgress | null
  onCancel: () => void
  /** Stops the page-by-page commit count and finishes with an estimate. The prompt only appears when it is offered. */
  onSkip?: () => void
}

export function LoadingScreen({ username, year, progress, onCancel, onSkip }: LoadingScreenProps) {
  useDocumentTitle(`Rewinding @${username}… · GitHub Flashback`)
  const compact = useMatchMedia('(max-width: 640px)')
  const cols = compact ? COLS_NARROW : COLS_WIDE
  const total = cols * 7
  const fraction = progress ? Math.max(0.03, progressFraction(progress)) : 0.02
  const lit = Math.round(fraction * total)
  const elapsed = useElapsed()
  const [captionIndex, setCaptionIndex] = useState(0)
  const [avatarOk, setAvatarOk] = useState(true)
  const notableWait = isNotableWait(progress?.message)
  const wait = useWaitCountdown(notableWait ? progress?.message : undefined)
  const pacing = isPacing(progress?.message)
  const hasToken = useHasBoostToken()
  const tokenSource = useTokenSource()
  const includePrivate = useIncludePrivate()
  // Remembered per lookup so a new username or year starts with the prompt available again.
  const lookup = `${username.toLowerCase()}:${year}`
  const [skippedLookup, setSkippedLookup] = useState<string | null>(null)
  const skipped = skippedLookup === lookup
  const search = progress?.commitSearch
  const timeLeft = formatTimeLeft(search?.etaSeconds)
  // What skipping saves is the commit pages still unread, for the profile or for Copilot. The other searches run either way.
  const countLeft = formatTimeLeft(search?.skipSeconds)
  const offerSkip = !!onSkip && !!search && (search.pagesLeft ?? 0) > 0 && (search.skipSeconds ?? 0) > SKIP_PROMPT_SECONDS

  useEffect(() => {
    const id = window.setInterval(() => setCaptionIndex((i) => (i + 1) % captions.length), 3600)
    return () => window.clearInterval(id)
  }, [])

  const cells = useMemo(() => Array.from({ length: total }, (_, i) => i), [total])
  const percent = Math.round(fraction * 100)
  const label = withoutTrailingEllipsis(progress?.label ?? 'Rewinding to January 1…')
  const boosting = progress?.step === 'boost'
  const caption = withoutTrailingEllipsis(
    boosting ? boostCaptions[captionIndex % boostCaptions.length] : captions[captionIndex % captions.length],
  )

  return (
    <section className="wr-loading wr-container" aria-labelledby="loading-title">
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
      <Heading as="h1" size="1" id="loading-title" className="wr-h1 wr-loading__title">
        Rewinding your year
      </Heading>

      <RewindCounter fraction={fraction} year={year} />

      <div className="wr-fill" style={{ ['--cols' as string]: cols }} aria-hidden="true">
        {cells.map((i) => (
          <i
            key={i}
            className={`wr-heat wr-heat--${i < lit ? levelFor(i) : 0}${i < lit ? ' wr-heat--lit' : ''}${i >= lit && i < lit + 3 ? ' wr-heat--next' : ''}`}
            style={i >= lit && i < lit + 3 ? { animationDelay: `${(i - lit) * 160}ms` } : undefined}
          />
        ))}
      </div>

      <div className="wr-progress">
        <div
          className="wr-progress__bar"
          role="progressbar"
          aria-label="Loading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className="wr-progress__fill" style={{ transform: `scaleX(${fraction})` }} />
        </div>
        <div className="wr-progress__meta">
          <span>{progress ? `Step ${Math.min(progress.done + 1, progress.total)} of ${progress.total}` : 'Getting started'}</span>
          <span>
            {elapsed}s{timeLeft && ` · ${timeLeft}`}
          </span>
        </div>
        <div role="status" className="wr-progress__commits">
          {progress?.commitSearch && formatCommitSearch(progress.commitSearch)}
        </div>
      </div>

      <div className="wr-loading__step-copy">
        <Heading as="h2" size="3" className="wr-loading__label" aria-live="polite" role="status">
          {label}
        </Heading>
        <p key={`${boosting}-${captionIndex}`} className="wr-loading__caption" aria-hidden="true">
          {caption}
        </p>
      </div>
      {hasToken && tokenSource === 'github' && (
        <p className="wr-loading__boost">
          <span className="wr-boost__badge">
            <Icon name="check" size={12} /> Signed in
          </span>
          {includePrivate
            ? 'Reading your year with read-only GitHub access, private contributions included.'
            : 'Reading your year with read-only GitHub access.'}
        </p>
      )}

      {wait.text && (
        <div className="wr-wait" role="status">
          <strong>{pacing ? 'Taking it slow to stay within GitHub’s limits' : 'GitHub asked us to slow down'}</strong>
          {wait.seconds !== null ? (
            <span>
              Resuming in <span className="wr-wait__count">{formatCountdown(wait.seconds)}</span>. No need to do anything.
            </span>
          ) : (
            <span>{wait.text}</span>
          )}
        </div>
      )}

      {(offerSkip || skipped) && (
        <div className="wr-count-offer">
          <strong>This profile has a lot of commits</strong>
          <span>
            {!skipped &&
              `${countLeft ? `${countLeft.charAt(0).toUpperCase()}${countLeft.slice(1)} to count each one exactly.` : 'Counting each one exactly takes a while.'} Skip to see an estimate now${search?.estimate ? ` (about ${formatInt(search.estimate)} commits)` : ''}.`}
            {/* Present before it has anything to say, so the confirmation is announced. */}
            <span role="status">{skipped ? 'Wrapping up with an estimate…' : ''}</span>
          </span>
          {/* Stays focusable once used, so keyboard focus is not dropped. */}
          <Button
            variant="secondary"
            size="small"
            aria-disabled={skipped || undefined}
            leadingVisual={<Icon name="bolt" size={14} />}
            onClick={() => {
              if (skipped) return
              setSkippedLookup(lookup)
              onSkip?.()
            }}
          >
            Skip the exact count
          </Button>
        </div>
      )}

      {elapsed >= 15 && !wait.text && !offerSkip && !skipped && (
        <p className="wr-muted">Busy profiles take a little longer.</p>
      )}

      <div className="wr-loading__actions">
        <Button variant="secondary" onClick={onCancel} leadingVisual={<Icon name="x" />}>
          Cancel
        </Button>
      </div>
    </section>
  )
}
