import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Heading } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { OtherFlashbacks } from '../app/components/OtherFlashbacks.tsx'
import { useDocumentTitle } from '../app/hooks.ts'
import { routeHref, type Navigate } from '../app/router.ts'
import { CompareForm } from './CompareForm.tsx'
import { CompareProgress } from './CompareProgress.tsx'
import { CompareView } from './CompareView.tsx'
import { comparePublicNotice } from './copy.ts'
import { compareRoute, emptyCompareRoute, sameUser } from './url.ts'
import { useCompareData } from './useCompareData.ts'
import { compareVerdict } from './verdict.ts'
import './compare.css'

const CompareShare = lazy(() => import('./CompareShare.tsx'))

export interface CompareScreenProps {
  a?: string
  b?: string
  year: number
  demo?: boolean
  navigate: Navigate
}

type Stage = 'form' | 'loading' | 'view'

function ComparePublicNotice() {
  return (
    <p className="wr-cmp-public-note">
      <Icon name="globe" size={16} /> {comparePublicNotice}
    </p>
  )
}

export default function CompareScreen({ a, b, year, demo = false, navigate }: CompareScreenProps) {
  const same = Boolean(a && b && sameUser(a, b))
  const target = a && b && !same ? { a, b } : null
  const routeKey = `${a ?? ''}|${b ?? ''}|${year}|${demo ? 'demo' : 'live'}`
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const editing = editingKey === routeKey
  const data = useCompareData({ a: target?.a, b: target?.b, year, demo })
  const headingRef = useRef<HTMLHeadingElement>(null)
  const stage: Stage = !target || editing ? 'form' : data.pair ? 'view' : 'loading'
  const needsHand = data.phase === 'done' && (data.sides.a.status === 'error' || data.sides.b.status === 'error')
  const verdict = useMemo(() => (data.pair ? compareVerdict(data.pair.a, data.pair.b) : null), [data.pair])

  useDocumentTitle(
    stage === 'form'
      ? 'Compare two developers · GitHub Flashback'
      : stage === 'loading'
        ? `Comparing @${target?.a} and @${target?.b}… · GitHub Flashback`
        : `@${target?.a} vs @${target?.b} · ${year} · GitHub Flashback`,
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
          <Heading as="h1" size="1" id="wr-cmp-title" ref={headingRef} tabIndex={-1} className="wr-cmp-hero__title">
            Compare two developers
          </Heading>
          <ComparePublicNotice />
          <CompareForm
            key={routeKey}
            initialA={a}
            initialB={b}
            initialYear={year}
            pairError={same ? 'Pick two different people to compare.' : null}
            onSubmit={submit}
          />
        </div>
      </section>
    )
  }

  if (stage === 'loading' && target) {
    return (
      <section className="wr-cmp-hero wr-cmp-hero--load fb-kind-scope--compare" aria-labelledby="wr-cmp-title" aria-busy={data.phase === 'loading' || data.phase === 'checking'}>
        <div className="wr-cmp-hero__bg" aria-hidden="true" />
        <div className="wr-container wr-cmp-hero__inner">
          <ComparePublicNotice />
          <Heading as="h1" size="2" id="wr-cmp-title" ref={headingRef} tabIndex={-1} className="wr-cmp-hero__title">
            {needsHand ? 'One profile needs a hand' : 'Getting your comparison ready'}
          </Heading>
          <CompareProgress data={data} logins={target} onEdit={() => setEditingKey(routeKey)} />
        </div>
      </section>
    )
  }

  if (!data.pair || !verdict || !target) return null
  return (
    <section className="wr-section wr-cmp fb-kind-scope--compare">
      <div className="wr-container">
        <nav className="wr-cmp-toolbar" aria-label="Comparison options">
          <a className="wr-link-button" href={routeHref(emptyCompareRoute(year))}>
            New comparison
          </a>
          {demo && (
            <span className="wr-chip wr-chip--accent wr-cmp-demo-chip">
              <Icon name="sparkle" size={14} /> Demo · sample data
            </span>
          )}
        </nav>
        <CompareView a={data.pair.a} b={data.pair.b} verdict={verdict} year={year} demo={demo} headingRef={headingRef} />
        <Suspense fallback={<div className="wr-cmp-share wr-cmp-share--wait" aria-hidden="true" />}>
          <CompareShare a={data.pair.a} b={data.pair.b} verdict={verdict} year={year} demo={demo} />
        </Suspense>
      </div>
      <OtherFlashbacks current="compare" year={year} onYearChange={(nextYear) =>
        navigate({ name: 'compare', a: target.a, b: target.b, year: nextYear, ...(demo ? { demo: true } : {}) })} />
    </section>
  )
}
