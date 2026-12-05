import { useState } from 'react'
import { useDocumentTitle } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { ContributionWall } from '../components/ContributionWall.tsx'
import { Icon } from '../components/icons.tsx'
import type { IconName } from '../components/icons.tsx'
import { UsernameForm } from '../components/UsernameForm.tsx'
import { MoreStatsDialog } from '../components/MoreStatsDialog.tsx'
import { BoostDisclosure } from '../../boost/BoostDisclosure.tsx'
import { getBoostToken, useHasBoostToken, useTokenLogin, useTokenSource } from '../../boost/tokenStore.ts'
import { isSignInEnabled } from '../../auth/config.ts'
import { SignInPanel } from '../../auth/SignIn.tsx'
import { LandingImport } from '../../copilotCli/LandingImport.tsx'
import { getCopilotCliState } from '../../copilotCli/store.ts'
import { OpenSaved } from '../../offline/OpenSaved.tsx'
import { currentYear } from '../years.ts'
import '../styles/landing.css'

const trustFor = (signIn: boolean): { icon: IconName; text: string }[] => [
  { icon: 'lock', text: 'Runs entirely in your browser' },
  signIn ? { icon: 'user', text: 'Read-only GitHub sign-in' } : { icon: 'user', text: 'No sign-in' },
  { icon: 'globe', text: 'Public data by default' },
]

const ways: { icon: IconName; title: string; body: string; href: string }[] = [
  { icon: 'users', title: 'Compare two people', body: 'Put two public profiles side by side.', href: '#/compare' },
  { icon: 'repo', title: 'Repository Wrapped', body: 'The year of any public repository.', href: '#/repo' },
  { icon: 'sparkle', title: 'AI Wrapped', body: 'Just your Copilot or agent year, from a file. No sign-in.', href: '#/copilot' },
  { icon: 'bolt', title: 'See Boost in the demo', body: 'Exact numbers, on a sample profile.', href: '#/demo?variant=boost' },
]

const features: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'calendar',
    title: 'Stats that tell the story',
    body: 'Busiest day, longest streak, your commit hours, top languages and the pull request you are proudest of.',
  },
  {
    icon: 'play',
    title: 'A video you can post',
    body: 'A short, animated recap of your year, rendered right here on your device. No upload, no waiting in a queue.',
  },
  {
    icon: 'image',
    title: 'Cards for every feed',
    body: 'Square, portrait and wide cards sized for the places you share. Download them or copy to clipboard.',
  },
  {
    icon: 'sparkle',
    title: 'Copilot, counted',
    body: 'See how much of your year had Copilot in the loop: agent pull requests, reviews and co-authored commits. Add your Copilot export to blend in the app, CLI and VS Code.',
  },
]

const stepsFor = (signIn: boolean): { title: string; body: string }[] => [
  signIn
    ? { title: 'Sign in with GitHub', body: 'Read-only access. Your username is filled in for you, and you can still unwrap anyone.' }
    : { title: 'Type a username', body: 'Any public GitHub account. You can paste a profile link, too.' },
  signIn
    ? { title: 'We read your year', body: 'Straight from GitHub’s API to your browser. Your stats never pass through our servers.' }
    : { title: 'We read public data', body: 'Straight from GitHub’s public API to your browser. Nothing passes through our servers.' },
  { title: 'Watch, download, share', body: 'Explore your stats, then grab the video and cards with one click.' },
]

interface PendingWrapped {
  username: string
  year: number
  missingPat: boolean
  missingCopilot: boolean
  importedYear: number | null
}

export function Landing({ navigate }: { navigate: Navigate }) {
  useDocumentTitle('GitHub Wrapped: your year in code, wrapped')
  const year = currentYear()
  const [suggestedYear, setSuggestedYear] = useState<{ year: number } | undefined>()
  // A remembered export brings its year back with it.
  const [rememberedYear] = useState(() => {
    const state = getCopilotCliState()
    return state.usage && state.source === 'saved' ? state.usage.year : undefined
  })
  const [selectedYear, setSelectedYear] = useState(rememberedYear ?? year)
  const [pending, setPending] = useState<PendingWrapped | null>(null)
  const [patOpenRequest, setPatOpenRequest] = useState(0)
  const [copilotOpenRequest, setCopilotOpenRequest] = useState(0)
  const signIn = isSignInEnabled()
  const holding = useHasBoostToken()
  const login = useTokenLogin()
  const source = useTokenSource()
  const gated = signIn && !holding
  const trust = trustFor(signIn)
  const steps = stepsFor(signIn)
  const unwrap = (username: string, selected: number) => {
    const cli = getCopilotCliState()
    const imported = cli.source === 'file' || cli.source === 'saved' ? cli.usage : null
    const missingPat = !getBoostToken()
    const missingCopilot = imported?.year !== selected
    if (missingPat || missingCopilot) {
      setPending({ username, year: selected, missingPat, missingCopilot, importedYear: imported?.year ?? null })
    } else {
      navigate({ name: 'results', username, year: selected })
    }
  }
  const focusForm = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => document.querySelector<HTMLInputElement>('.wr-form input[name="username"]')?.focus(), 350)
  }

  return (
    <>
      <section className="wr-hero" aria-labelledby="hero-title">
        <div className="wr-hero__bg" aria-hidden="true" />
        <div className="wr-container wr-hero__inner">
          <div className="wr-hero__copy">
            <p className="wr-eyebrow wr-rise" style={{ ['--i' as string]: 0 }}>
              {year} edition
            </p>
            <h1 id="hero-title" className="wr-hero__title wr-rise" style={{ ['--i' as string]: 1 }}>
              Your year in code.
              <span className="wr-hero__accent"> Wrapped.</span>
            </h1>
            <p className="wr-lead wr-hero__lead wr-rise" style={{ ['--i' as string]: 2 }}>
              Every commit, pull request and late-night push, turned into a story you can watch, download and share.
              Made from public GitHub data, entirely in your browser.
            </p>
            <div className="wr-rise" style={{ ['--i' as string]: 3 }}>
              {gated ? (
                <SignInPanel onDemo={() => navigate({ name: 'demo', variant: 'heavy' })} />
              ) : (
              <UsernameForm
                key={login ?? 'anon'}
                initialUsername={login ?? undefined}
                privateFor={login}
                initialYear={rememberedYear}
                suggestedYear={suggestedYear}
                onYearChange={setSelectedYear}
                onSubmit={unwrap}
                onDemo={() => navigate({ name: 'demo', variant: 'heavy' })}
              />
              )}
            </div>
            {!gated && source !== 'github' && (
              <div className="wr-hero__invite wr-rise" style={{ ['--i' as string]: 4 }}>
                <BoostDisclosure openRequest={patOpenRequest} />
              </div>
            )}
            <div className="wr-hero__invite wr-rise" style={{ ['--i' as string]: 4 }}>
              <LandingImport
                year={selectedYear}
                openRequest={copilotOpenRequest}
                onYear={(y) => {
                  setSuggestedYear({ year: y })
                  setSelectedYear(y)
                }}
              />
            </div>
            <div className="wr-hero__saved wr-rise" style={{ ['--i' as string]: 4 }}>
              <OpenSaved onOpened={() => navigate({ name: 'saved' })} />
            </div>
            <ul className="wr-trust wr-rise" style={{ ['--i' as string]: 5 }} aria-label="Privacy at a glance">
              {trust.map((t) => (
                <li key={t.text}>
                  <Icon name={t.icon} size={18} />
                  {t.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="wr-hero__visual">
            <ContributionWall />
          </div>
        </div>
      </section>

      <section className="wr-section wr-features" aria-labelledby="features-title">
        <div className="wr-container">
          <div className="wr-section__head">
            <p className="wr-eyebrow">What you get</p>
            <h2 id="features-title" className="wr-h2">
              Your whole year, <span className="wr-accent">unwrapped.</span>
            </h2>
          </div>
          <ul className="wr-feature-grid">
            {features.map((f) => (
              <li key={f.title} className="wr-card wr-card--lift wr-feature">
                <span className="wr-feature__icon">
                  <Icon name={f.icon} size={24} />
                </span>
                <h3 className="wr-h3">{f.title}</h3>
                <p className="wr-muted">{f.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="wr-section wr-steps" aria-labelledby="steps-title">
        <div className="wr-container">
          <div className="wr-section__head">
            <p className="wr-eyebrow">How it works</p>
            <h2 id="steps-title" className="wr-h2">
              {signIn ? 'Three steps. Read-only access.' : 'Three steps. No account needed.'}
            </h2>
          </div>
          <ol className="wr-step-list">
            {steps.map((s, i) => (
              <li key={s.title} className="wr-step">
                <span className="wr-step__num" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="wr-h3">{s.title}</h3>
                <p className="wr-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="wr-section wr-cta" aria-labelledby="cta-title">
        <div className="wr-container">
          <div className="wr-cta__panel">
            <div className="wr-cta__glow" aria-hidden="true" />
            <h2 id="cta-title" className="wr-h2">
              Ready to see your {year}?
            </h2>
            <p className="wr-lead">It takes about as long as a coffee refill. Or look around with a demo profile first.</p>
            <div className="wr-cta__actions">
              <button type="button" className="wr-button wr-button--primary" onClick={focusForm}>
                Unwrap my year <Icon name="arrow-up-right" size={18} />
              </button>
              <a className="wr-button" href="#/demo">
                <Icon name="play" size={18} /> See a demo
              </a>
            </div>
            <p className="wr-cta__fine">
              Curious how the numbers are made? Read the <a href="#/about">methodology and privacy notes</a>.
            </p>
          </div>
        </div>
      </section>

      <section className="wr-section wr-ways" aria-labelledby="ways-title">
        <div className="wr-container">
          <div className="wr-section__head">
            <p className="wr-eyebrow">More ways to play</p>
            <h2 id="ways-title" className="wr-h2">
              Not just your own year.
            </h2>
          </div>
          <ul className="wr-ways__list">
            {ways.map((w) => (
              <li key={w.title}>
                <a className="wr-card wr-card--lift wr-way" href={w.href}>
                  <span className="wr-way__icon" aria-hidden="true">
                    <Icon name={w.icon} size={22} />
                  </span>
                  <span className="wr-way__body">
                    <span className="wr-way__title">{w.title}</span>
                    <span className="wr-way__text">{w.body}</span>
                  </span>
                  <Icon name="arrow-right" size={18} className="wr-way__go" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {pending && (
        <MoreStatsDialog
          year={pending.year}
          missingPat={pending.missingPat}
          missingCopilot={pending.missingCopilot}
          importedYear={pending.importedYear}
          onDismiss={() => setPending(null)}
          onContinue={() => {
            setPending(null)
            navigate({ name: 'results', username: pending.username, year: pending.year })
          }}
          onAdd={(source) => {
            setPending(null)
            if (source === 'pat') setPatOpenRequest((n) => n + 1)
            else setCopilotOpenRequest((n) => n + 1)
          }}
        />
      )}
    </>
  )
}
