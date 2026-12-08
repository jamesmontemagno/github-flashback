/** AI Wrapped: `#/copilot?year=`. The visitor's own local usage export is read in this tab, without GitHub sign-in. */
import { Button, FormControl, Select } from '@primer/react-brand/esm'
import { useDocumentTitle } from '../app/hooks.ts'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { ToolHero } from '../app/components/ToolHero.tsx'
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
      <ToolHero
        headingId="copilot-hero-title"
        label={`${brand} Wrapped · ${reportYear}`}
        heading={`Your year with ${brand}, wrapped.`}
        description="Explore sessions, prompts and models from the local history kept by Copilot, Claude Code, Codex and other agents. No sign-in, and your export is read in this tab."
        start={
          <>
            {!loaded && (
              <div className="wr-form__year">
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
            <div className="wr-form__actions">
              <Button variant="primary" size="large" onClick={scrollToImport} leadingVisual={<Icon name={loaded ? 'arrow-right' : 'sparkle'} />}>
                {loaded ? `See my ${brand} year` : 'Add my AI usage'}
              </Button>
              {!loaded && (
                <Button
                  size="large"
                  leadingVisual={<Icon name="play" />}
                  onClick={() => {
                    loadCopilotCliExample(year)
                    scrollToImport()
                  }}
                >
                  Try an example
                </Button>
              )}
            </div>
          </>
        }
        trust={trust}
        getsHeading="Your AI year, counted"
        gets={loaded ? [] : gets}
        note="Counts and totals only: no prompts, replies or file names."
      />
      <CopilotCliSection year={reportYear} standalone />
    </>
  )
}
