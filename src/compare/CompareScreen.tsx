import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { useDocumentTitle } from '../app/hooks.ts'
import { routeHref, type Navigate } from '../app/router.ts'
import { BoostDisclosure } from '../boost/BoostDisclosure.tsx'
import { useHasBoostToken, useIncludePrivate } from '../boost/tokenStore.ts'
import { CompareChallenger } from './CompareChallenger.tsx'
import { CompareForm } from './CompareForm.tsx'
import { CompareProgress } from './CompareProgress.tsx'
import { CompareView } from './CompareView.tsx'
import { compareRoute, emptyCompareRoute, sameUser } from './url.ts'
import { useCompareData } from './useCompareData.ts'
import { compareVerdict } from './verdict.ts'
import './compare.css'
import { isSignInEnabled } from '../auth/config.ts'

const CompareShare = lazy(() => import('./CompareShare.tsx'))

export interface CompareScreenProps {
  a?: string
  b?: string
  year: number
  demo?: boolean
  navigate: Navigate
}

type Stage = 'form' | 'loading' | 'view'

export default function CompareScreen({ a, b, year, demo = false, navigate }: CompareScreenProps) {
  const same = Boolean(a && b && sameUser(a, b))
  const target = a && b && !same ? { a, b } : null
  const routeKey = `${a ?? ''}|${b ?? ''}|${year}|${demo ? 'demo' : 'live'}`
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const editing = editingKey === routeKey
  // Keyed to the route like editing, so the panel closes itself once the new pair is on screen.
  const [challengerKey, setChallengerKey] = useState<string | null>(null)
  const challengerOpen = challengerKey === routeKey
  const challengerToggleRef = useRef<HTMLButtonElement>(null)
  const data = useCompareData({ a: target?.a, b: target?.b, year, demo })
  const headingRef = useRef<HTMLHeadingElement>(null)
  const holding = useHasBoostToken()
  const includePrivate = useIncludePrivate()
  const privateOn = holding && includePrivate

  const stage: Stage = !target || editing ? 'form' : data.pair ? 'view' : 'loading'
  const needsHand = data.phase === 'done' && (data.sides.a.status === 'error' || data.sides.b.status === 'error')
  const verdict = useMemo(() => (data.pair ? compareVerdict(data.pair.a, data.pair.b) : null), [data.pair])

  useDocumentTitle(
    stage === 'form'
      ? 'Compare two developers · GitHub Wrapped'
      : stage === 'loading'
        ? `Comparing @${target?.a} and @${target?.b}… · GitHub Wrapped`
        : `@${target?.a} vs @${target?.b} · ${year} · GitHub Wrapped`,
  )

  // The router focuses <main> on navigation; this moves focus on once the comparison appears or the form opens.
  const previousStage = useRef<Stage>(stage)
  useEffect(() => {
    const before = previousStage.current
    previousStage.current = stage
    if (before !== stage && (stage === 'view' || (stage === 'form' && editing))) headingRef.current?.focus({ preventScroll: true })
  }, [stage, editing])

  const submit = (nextA: string, nextB: string, nextYear: number) => {
    setEditingKey(null)
    navigate(compareRoute(nextA, nextB, nextYear))
  }

  if (stage === 'form') {
    return (
      <section className="wr-cmp-hero" aria-labelledby="wr-cmp-title">
        <div className="wr-cmp-hero__bg" aria-hidden="true" />
        <div className="wr-container wr-cmp-hero__inner">
          <p className="wr-eyebrow">Head to head</p>
          <h1 id="wr-cmp-title" ref={headingRef} tabIndex={-1} className="wr-cmp-hero__title">
            Two developers.
            <span className="wr-hero__accent wr-cmp-hero__accent">One friendly rivalry.</span>
          </h1>
          <p className="wr-lead wr-cmp-hero__lead">
            Put two public GitHub profiles side by side for a year. Everyone gets their moment, whether it is the most commits, the most reviews or the longest streak.
          </p>
          <CompareForm
            key={routeKey}
            initialA={a}
            initialB={b}
            initialYear={year}
            pairError={same ? 'Pick two different people to compare.' : null}
            onSubmit={submit}
          />
          <BoostDisclosure variant="compare" />
          <ul className="wr-trust wr-cmp-trust" aria-label="Privacy at a glance">
            <li>
              <Icon name="lock" size={16} /> Runs in your browser
            </li>
            <li>
              <Icon name="user" size={16} /> {isSignInEnabled() ? 'Read-only sign-in' : 'No sign-in'}
            </li>
            <li>
              {privateOn ? (
                <>
                  <Icon name="eye" size={16} /> Private counts only for your own profile
                </>
              ) : (
                <>
                  <Icon name="globe" size={16} /> Public data only
                </>
              )}
            </li>
          </ul>
        </div>
      </section>
    )
  }

  if (stage === 'loading' && target) {
    return (
      <section className="wr-cmp-hero wr-cmp-hero--load" aria-labelledby="wr-cmp-title" aria-busy={data.phase === 'loading' || data.phase === 'checking'}>
        <div className="wr-cmp-hero__bg" aria-hidden="true" />
        <div className="wr-container wr-cmp-hero__inner">
          <p className="wr-eyebrow">Head to head · {year}</p>
          <h1 id="wr-cmp-title" ref={headingRef} tabIndex={-1} className="wr-cmp-hero__title wr-cmp-hero__title--load">
            {needsHand ? (
              <>One profile needs a hand</>
            ) : (
              <>
                Warming up
                <span className="wr-hero__accent"> @{target.a}</span> and <span className="wr-hero__accent">@{target.b}</span>
              </>
            )}
          </h1>
          <CompareProgress data={data} logins={target} onEdit={() => setEditingKey(routeKey)} />
        </div>
      </section>
    )
  }

  if (!data.pair || !verdict || !target) return null

  return (
    <div className="wr-container wr-section wr-cmp">
      <nav className="wr-cmp-toolbar" aria-label="Comparison options">
        <a className="wr-link-button" href={routeHref(emptyCompareRoute(year))}>
          New comparison
        </a>
        <button type="button" className="wr-link-button" onClick={() => navigate(compareRoute(target.b, target.a, year, demo))}>
          <Icon name="refresh" size={14} /> Swap sides
        </button>
        {!demo && (
          <button
            ref={challengerToggleRef}
            type="button"
            className="wr-link-button"
            aria-expanded={challengerOpen}
            aria-controls="wr-cmp-challenger"
            onClick={() => setChallengerKey(challengerOpen ? null : routeKey)}
          >
            <Icon name="users" size={14} /> New challenger
          </button>
        )}
        {demo && (
          <span className="wr-chip wr-chip--accent wr-cmp-demo-chip">
            <Icon name="sparkle" size={14} /> Demo · sample data, nothing was fetched
          </span>
        )}
      </nav>
      {challengerOpen && (
        <CompareChallenger
          id="wr-cmp-challenger"
          a={target.a}
          b={target.b}
          year={year}
          navigate={navigate}
          onClose={() => {
            setChallengerKey(null)
            challengerToggleRef.current?.focus()
          }}
        />
      )}
      <CompareView a={data.pair.a} b={data.pair.b} verdict={verdict} year={year} demo={demo} headingRef={headingRef} />
      <Suspense fallback={<div className="wr-cmp-share wr-cmp-share--wait" aria-hidden="true" />}>
        <CompareShare a={data.pair.a} b={data.pair.b} verdict={verdict} year={year} demo={demo} />
      </Suspense>
    </div>
  )
}
