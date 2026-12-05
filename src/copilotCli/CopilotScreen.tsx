/** AI Wrapped: `#/copilot?year=`. The visitor's own local usage export is read in this tab, without GitHub sign-in. */
import { FormControl, Select } from '@primer/react-brand/esm'
import { useDocumentTitle } from '../app/hooks.ts'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import type { Navigate } from '../app/router.ts'
import { yearOptions } from '../app/years.ts'
import { CopilotCliSection } from './CopilotCliSection.tsx'
import { loadCopilotCliExample, useCopilotCliUsage } from './store.ts'
import { usageBrand } from './blend.ts'
import '../app/styles/landing.css'
import '../app/styles/dashboard.css'
import '../repo/repo.css'

const trust: { icon: IconName; text: string }[] = [
  { icon: 'lock', text: 'Read in your browser' },
  { icon: 'user', text: 'No sign-in needed' },
  { icon: 'globe', text: 'Nothing is uploaded' },
]

const gets: { icon: IconName; title: string; body: string }[] = [
  { icon: 'comment', title: 'Sessions and prompts', body: 'How often you reached for Copilot or your agents, and how much you asked.' },
  { icon: 'calendar', title: 'Your rhythm', body: 'Busiest day, longest streak and the hours you worked with it.' },
  { icon: 'sparkle', title: 'Models and surfaces', body: 'Copilot in the app, the CLI and VS Code, Claude Code, Codex and more, and the models behind them.' },
  { icon: 'bolt', title: 'Tokens and premium requests', body: 'What your models read and wrote, estimated from your own history.' },
]

function scrollToImport() {
  const section = document.getElementById('section-copilot-cli')
  section?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  section?.focus({ preventScroll: true })
}

export default function CopilotScreen({ year, navigate }: { year: number; navigate: Navigate }) {
  const cli = useCopilotCliUsage()
  const loaded = cli.usage !== null
  const brand = usageBrand(cli.usage)
  const reportYear = cli.usage?.year ?? year
  const years = yearOptions()
  const yearList = years.includes(year) ? years : [year, ...years]
  useDocumentTitle(`${brand} Wrapped ${reportYear} · GitHub Wrapped`)
  return (
    <>
      <section className="wr-hero rp-hero cp-hero" aria-labelledby="copilot-hero-title">
        <div className="wr-hero__bg" aria-hidden="true" />
        <div className="wr-container wr-hero__inner">
          <div className="wr-hero__copy">
            <p className="wr-eyebrow wr-rise" style={{ ['--i' as string]: 0 }}>
              {brand} Wrapped · {reportYear}
            </p>
            <h1 id="copilot-hero-title" className="wr-hero__title wr-rise" style={{ ['--i' as string]: 1 }}>
              Your year with {brand},
              <span className="wr-hero__accent"> unwrapped.</span>
            </h1>
            <p className="wr-lead wr-hero__lead wr-rise" style={{ ['--i' as string]: 2 }}>
              Explore sessions, prompts and models from the local history kept by Copilot, Claude Code, Codex and other
              agents. No sign-in, and your export is read in this tab.
            </p>
            {!loaded && (
              <div className="wr-form__year wr-rise" style={{ ['--i' as string]: 3 }}>
                <FormControl id="ai-usage-year" size="large">
                  <FormControl.Label>Year</FormControl.Label>
                  <Select
                    size="large"
                    name="year"
                    value={String(year)}
                    onChange={(event) => navigate({ name: 'copilot', year: Number(event.target.value) }, { replace: true })}
                  >
                    {yearList.map((item) => <Select.Option key={item} value={String(item)}>{item}</Select.Option>)}
                  </Select>
                </FormControl>
              </div>
            )}
            <div className="wr-form__actions wr-rise" style={{ ['--i' as string]: 4 }}>
              <button type="button" className="wr-button wr-button--primary" onClick={scrollToImport}>
                <Icon name={loaded ? 'arrow-right' : 'sparkle'} size={18} /> {loaded ? `See my ${brand} year` : 'Add my AI usage'}
              </button>
              {!loaded && (
                <button
                  type="button"
                  className="wr-button"
                  onClick={() => {
                    loadCopilotCliExample(year)
                    scrollToImport()
                  }}
                >
                  <Icon name="play" size={18} /> Try an example
                </button>
              )}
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
          <div className="wr-hero__visual rp-hero__visual">
            <div className="wr-card rp-gets">
              <h2 className="rp-gets__title">What you'll get</h2>
              <ul className="rp-gets__list">
                {gets.map((g) => (
                  <li key={g.title}>
                    <span className="rp-gets__icon" aria-hidden="true">
                      <Icon name={g.icon} size={18} />
                    </span>
                    <span className="rp-gets__text">
                      <strong>{g.title}</strong>
                      <span className="wr-muted">{g.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="wr-muted rp-gets__budget">Counts and totals only: no prompts, replies or file names.</p>
            </div>
          </div>
        </div>
      </section>
      <CopilotCliSection year={reportYear} standalone />
    </>
  )
}
