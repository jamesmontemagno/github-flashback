import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  Button,
  Card,
  CTABanner,
  Hero,
  InlineLink,
  Pillar,
  Section,
  SectionIntro,
  Timeline,
} from '@primer/react-brand/esm'
import { PHONE_MEDIA_QUERY, useDocumentTitle, useMatchMedia } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { ContributionWall } from '../components/ContributionWall.tsx'
import { Icon } from '../components/icons.tsx'
import type { IconName } from '../components/icons.tsx'
import { UsernameForm } from '../components/UsernameForm.tsx'
import { MoreStatsDialog } from '../components/MoreStatsDialog.tsx'
import {
  getBoostToken,
  getIncludePrivate,
  setIncludePrivate,
  useHasBoostToken,
  useIncludePrivate,
  useTokenLogin,
} from '../../boost/tokenStore.ts'
import { takeUnwrapRequest, useUnwrapRequestVersion } from '../unwrapRequest.ts'
import { isSignInEnabled } from '../../auth/config.ts'
import { SignInPanel } from '../../auth/SignIn.tsx'
import { LandingImport } from '../../copilotCli/LandingImport.tsx'
import { getCopilotCliState } from '../../copilotCli/store.ts'
import { currentYear } from '../years.ts'
import '../../boost/boost.css'
import '../styles/landing.css'

const ways: { icon: IconName; title: string; body: string; href: string }[] = [
  {
    icon: 'users',
    title: 'Compare two people',
    body: 'Put two public profiles side by side.',
    href: '#/compare',
  },
  {
    icon: 'repo',
    title: 'Repository Wrapped',
    body: 'The year of any public repository.',
    href: '#/repo',
  },
  {
    icon: 'sparkle',
    title: 'AI Wrapped',
    body: 'Just your Copilot or agent year, from a file. No sign-in.',
    href: '#/copilot',
  },
  {
    icon: 'bolt',
    title: 'See Boost in the demo',
    body: 'Exact numbers, on a sample profile.',
    href: '#/demo?variant=boost',
  },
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
    body: 'See how much of your year had Copilot in the loop: agent pull requests, reviews and co-authored commits. Add your local usage from Copilot, Claude Code, Codex and more to blend it in.',
  },
]

const stepsFor = (signIn: boolean): { title: string; body: string }[] => [
  signIn
    ? { title: 'Sign in with GitHub', body: 'Read-only access. Your username is filled in for you, and you can still wrap anyone.' }
    : { title: 'Type a username', body: 'Any public GitHub account. You can paste a profile link, too.' },
  signIn
    ? {
        title: 'We read your year',
        body: 'Straight from GitHub’s API to your browser. Only a small public snapshot is sent to the share API if you choose to publish a link.',
      }
    : {
        title: 'We read public data',
        body: 'Straight from GitHub’s public API to your browser. Nothing passes through our servers.',
      },
  {
    title: 'Watch, download, share',
    body: 'Explore your stats, then grab the video and cards with one click.',
  },
]

/** The hero's right column holds the live form. Hero renders `trailingComponent` as a component, so it has to be a stable one
 *  that reads its content from context; an inline arrow would remount the form (and lose what was typed) on every render. */
const HeroStart = createContext<ReactNode>(null)
function HeroStartSlot() {
  return <div className="wr-landing-start">{useContext(HeroStart)}</div>
}

/** Matches Primer's large breakpoint, where the expressive Hero splits into two columns. */
const HERO_SPLIT_QUERY = '(min-width: 63.25rem)'

/** Decorative sample recap card that previews what a Wrapped looks like. */
function HeroSample() {
  return (
    <div className="wr-landing-sample">
      <ContributionWall />
    </div>
  )
}

/** The expressive Hero only renders its label and heading in the left column, so on wide screens the sample is portaled
 *  under the heading to sit beside the form instead of leaving that column empty. */
function HeroHeaderPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setTarget(document.querySelector<HTMLElement>('.wr-landing-hero h1')?.parentElement ?? null)
  }, [])
  return target ? createPortal(children, target) : null
}

interface PendingWrapped {
  username: string
  year: number
  missingCopilot: boolean
  offerPrivate: boolean
  copilotOnDesktop: boolean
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
  const [copilotOpenRequest, setCopilotOpenRequest] = useState(0)
  const signIn = isSignInEnabled()
  const holding = useHasBoostToken()
  const login = useTokenLogin()
  const includePrivate = useIncludePrivate()
  const phone = useMatchMedia(PHONE_MEDIA_QUERY)
  const wide = useMatchMedia(HERO_SPLIT_QUERY)
  const gated = signIn && !holding
  const steps = stepsFor(signIn)
  const unwrap = (username: string, selected: number) => {
    const cli = getCopilotCliState()
    const imported = cli.source === 'file' || cli.source === 'saved' ? cli.usage : null
    const missingCopilot = imported?.year !== selected
    const ownAccount = !!getBoostToken() && login?.toLowerCase() === username.toLowerCase()
    // Signed in and wrapping their own account without private data: ask once in the power-ups.
    const offerPrivate = ownAccount && !getIncludePrivate()
    // On phones AI usage is only a "do it on your desktop" note, so it never opens the popup by itself.
    if (offerPrivate || (missingCopilot && !phone)) {
      setPending({
        username,
        year: selected,
        missingCopilot,
        offerPrivate,
        copilotOnDesktop: phone,
        importedYear: imported?.year ?? null,
      })
    } else {
      navigate({ name: 'results', username, year: selected })
    }
  }
  // The header's account link hands its click to this page so the same power-ups can be offered.
  const unwrapRequest = useUnwrapRequestVersion()
  const unwrapRef = useRef(unwrap)
  const yearRef = useRef(selectedYear)
  useEffect(() => {
    unwrapRef.current = unwrap
    yearRef.current = selectedYear
  })
  useEffect(() => {
    const username = takeUnwrapRequest()
    if (username) unwrapRef.current(username, yearRef.current)
  }, [unwrapRequest])
  const focusForm = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => {
      const start = document.querySelector<HTMLElement>('.wr-form input[name="username"], .wr-landing-start button, .wr-landing-start a[href]')
      start?.focus()
    }, 350)
  }

  const heroStart = (
    <>
      {gated ? (
        <SignInPanel compact />
      ) : (
        <UsernameForm
          key={login ?? 'anon'}
          initialUsername={login ?? undefined}
          privateFor={login}
          initialYear={rememberedYear}
          suggestedYear={suggestedYear}
          onYearChange={setSelectedYear}
          onSubmit={unwrap}
        />
      )}
      <div className="wr-hero__invite">
        <LandingImport
          year={selectedYear}
          openRequest={copilotOpenRequest}
          onYear={(y) => {
            setSuggestedYear({ year: y })
            setSelectedYear(y)
          }}
        />
      </div>
      <ul className="wr-trust" aria-label="Privacy at a glance">
        <li>
          <Icon name="lock" size={18} /> Runs entirely in your browser
        </li>
      </ul>
      {!wide && <HeroSample />}
    </>
  )

  return (
    <>
      <HeroStart.Provider value={heroStart}>
        <Section className="wr-landing-hero" paddingBlockStart="none" paddingBlockEnd="none" fullWidth>
          <Hero className="wr-hero wr-hero--unwrap" variant="gridline-expressive" trailingComponent={HeroStartSlot}>
            <Hero.Label>{year} edition</Hero.Label>
            <Hero.Heading size="1">
              Your year in code. <br />
              Wrapped.
            </Hero.Heading>
            <Hero.Description>
              Commits, pull requests and late-night pushes, turned into a recap you can watch, download and share. Made from public GitHub data
              in your browser; a small public snapshot is published only when you choose.
            </Hero.Description>
          </Hero>
        </Section>
      </HeroStart.Provider>
      {wide && (
        <HeroHeaderPortal>
          <HeroSample />
        </HeroHeaderPortal>
      )}

      <Section className="wr-landing-section" variant="gridline" paddingBlockEnd="none">
        <SectionIntro fullWidth>
          <SectionIntro.Label>What you get</SectionIntro.Label>
          <SectionIntro.Heading as="h2" size="3" id="features-title">
            Your whole year in one recap
          </SectionIntro.Heading>
        </SectionIntro>
        <ul className="wr-gridlines wr-gridlines--padded" aria-label="What you get">
          {features.map((f) => (
            <li key={f.title} className="wr-gridlines__cell">
              <Pillar>
                <Pillar.Icon icon={<Icon name={f.icon} />} />
                <Pillar.Heading as="h3" size="6">
                  {f.title}
                </Pillar.Heading>
                <Pillar.Description>{f.body}</Pillar.Description>
              </Pillar>
            </li>
          ))}
        </ul>
      </Section>

      <Section className="wr-landing-section" variant="gridline" paddingBlockEnd="none">
        <div className="wr-landing-steps">
          <SectionIntro fullWidth>
            <SectionIntro.Label>How it works</SectionIntro.Label>
            <SectionIntro.Heading as="h2" size="3" id="steps-title">
              {signIn ? 'Three steps with read-only access' : 'Three steps, no account needed'}
            </SectionIntro.Heading>
          </SectionIntro>
          <Timeline fullWidth>
            {steps.map((s) => (
              <Timeline.Item key={s.title}>
                <em>{s.title}.</em> {s.body}
              </Timeline.Item>
            ))}
          </Timeline>
        </div>
      </Section>

      <section className="wr-ways" aria-labelledby="ways-title">
        <Section as="div" className="wr-landing-section" variant="gridline" paddingBlockEnd="none">
          <SectionIntro fullWidth>
            <SectionIntro.Label>More ways to use it</SectionIntro.Label>
            <SectionIntro.Heading as="h2" size="3" id="ways-title">
              Not just your own year
            </SectionIntro.Heading>
          </SectionIntro>
          <ul className="wr-gridlines" aria-label="More ways to use it">
            {ways.map((w) => (
              <li key={w.title} className="wr-gridlines__cell">
                <Card href={w.href} hasBorder={false} ctaVariant="arrow" ctaText="Open" fullWidth>
                  <Card.Icon icon={<Icon name={w.icon} />} color="green" hasBackground />
                  <Card.Heading as="h3" size="6">
                    {w.title}
                  </Card.Heading>
                  <Card.Description>{w.body}</Card.Description>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      </section>

      <Section className="wr-landing-section" variant="gridline" paddingBlockEnd="none">
        <CTABanner hasBorder={false} hasGridLines align="center">
          <CTABanner.Heading as="h2" size="3">
            Ready to see your {year}?
          </CTABanner.Heading>
          <CTABanner.Description>
            Start with your username, or look around with a sample profile first. Curious how the numbers are made? Read the{' '}
            <InlineLink href="#/about">methodology and privacy notes</InlineLink>.
          </CTABanner.Description>
          <CTABanner.ButtonGroup>
            <Button variant="primary" onClick={focusForm}>
              {gated ? 'Go to sign-in' : 'Enter a username'}
            </Button>
            <Button as="a" variant="secondary" href="#/demo">
              See a demo
            </Button>
          </CTABanner.ButtonGroup>
        </CTABanner>
      </Section>
      {pending && (
        <MoreStatsDialog
          year={pending.year}
          missingCopilot={pending.missingCopilot}
          offerPrivate={pending.offerPrivate}
          copilotOnDesktop={pending.copilotOnDesktop}
          includePrivate={includePrivate}
          onIncludePrivate={setIncludePrivate}
          importedYear={pending.importedYear}
          onDismiss={() => setPending(null)}
          onContinue={() => {
            setPending(null)
            navigate({
              name: 'results',
              username: pending.username,
              year: pending.year,
            })
          }}
          onAdd={() => {
            setPending(null)
            setCopilotOpenRequest((n) => n + 1)
          }}
        />
      )}
    </>
  )
}
