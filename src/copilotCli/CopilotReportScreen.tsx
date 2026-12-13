/**
 * AI usage Flashback: `#/copilot/report?year=&demo=1`. The export loaded on the AI usage form, shown as a chaptered
 * report like the profile and repository ones. It reads the in-memory import (or, with `demo=1`, the made-up example
 * without touching the import), so nothing is fetched or uploaded. Without a loaded export it offers the import again.
 */
import { useContext, useEffect, useMemo, useRef } from 'react'
import { Button, FormControl, Heading, Select, Text } from '@primer/react-brand/esm'
import { FaqTrack } from '../app/components/FaqTrack.tsx'
import type { Navigate } from '../app/router.ts'
import { formatDate } from '../app/fmt.ts'
import { formatList } from '../stats/format.ts'
import { useDocumentTitle } from '../app/hooks.ts'
import { yearOptions } from '../app/years.ts'
import { Icon } from '../app/components/icons.tsx'
import { ReportArrival } from '../app/components/ReportArrival.tsx'
import { ReportSun } from '../app/components/ReportSun.tsx'
import { OtherFlashbacks } from '../app/components/OtherFlashbacks.tsx'
import { ReportFaqItemContext } from '../app/components/reportFaq.ts'
import { Section } from '../app/dashboard/common.tsx'
import { ReportChapters } from '../app/dashboard/ReportChapters.tsx'
import { MonthlyMix } from '../app/dashboard/MonthlyMix.tsx'
import { PearlOrb } from '../app/dashboard/CopilotArchetype.tsx'
import { AiUsageStart } from './AiUsageStart.tsx'
import { classifyLocalCopilot, hasCopilotActivity, hasTeamwork, localCopilotLines, surfaceShares, usageBrand } from './blend.ts'
import { headline, monthlyPrompts } from './derive.ts'
import { exampleUsage } from './fixture.ts'
import { HourHeatmap, ModelMix, Repos, Surfaces, Teamwork, ToolsCard, UsageNumbers, YearCalendar } from './Report.tsx'
import { useCopilotCliUsage } from './store.ts'
import type { CopilotCliSource } from './store.ts'
import { isCopilotSurface } from './types.ts'
import type { CopilotCliUsage } from './types.ts'
import { useCopilotImport } from './useCopilotImport.ts'
import '../app/styles/landing.css'
import '../app/styles/dashboard.css'
import '../app/styles/story.css'
import '../repo/repo.css'
import './copilotCli.css'

export interface CopilotReportScreenProps {
  year: number
  demo?: boolean
  navigate: Navigate
  reveal?: boolean
  onArrive?: () => void
}

/** Stable, so the footer FAQ item is not replaced on every render. */
const NO_NOTES: string[] = []

export default function CopilotReportScreen({ year, demo = false, navigate, reveal = false, onArrive }: CopilotReportScreenProps) {
  const cli = useCopilotCliUsage()
  const example = useMemo(() => (demo ? exampleUsage(year) : null), [demo, year])
  const usage = example ?? (cli.usage && cli.source !== 'example' ? cli.usage : null)
  const brand = usageBrand(usage)
  useDocumentTitle(usage ? `Your ${brand} usage, ${usage.year} Flashback · GitHub Flashback` : 'AI usage Flashback · GitHub Flashback')
  // An export covers one year, so an address naming another year follows the export that is loaded.
  const followYear = !example && usage && usage.year !== year ? usage.year : null
  useEffect(() => {
    if (followYear !== null) navigate({ name: 'copilotReport', year: followYear }, { replace: true })
  }, [followYear, navigate])

  if (!usage) return <Missing year={year} navigate={navigate} />
  const source: CopilotCliSource = example ? 'example' : (cli.source ?? 'file')
  const subject = formatList(surfaceShares(usage).map((s) => s.label)) || brand
  return (
    <ReportArrival kind={brand === 'Copilot' ? 'Copilot usage' : 'AI usage'} subject={subject} year={usage.year} reveal={reveal}
      canPlayVideo={false} onArrive={onArrive}>
      {() => (
        <AiReport usage={usage} source={source} remembered={!example && cli.remembered} notes={example ? NO_NOTES : cli.notes} navigate={navigate} />
      )}
    </ReportArrival>
  )
}

/** Nothing loaded, usually after a reload: the export only lives in this tab unless it was remembered. */
function Missing({ year, navigate }: { year: number; navigate: Navigate }) {
  return (
    <section className="wr-hero wr-hero--lookup" aria-labelledby="ai-missing-title">
      <div className="wr-container wr-hero__inner">
        <div className="wr-hero__copy">
          <Heading as="h1" size="1" id="ai-missing-title" tabIndex={-1} className="wr-hero__heading">
            Add your AI usage to see this report
          </Heading>
          <Text as="p" size="300" variant="muted" className="wr-hero__lead">
            Your export is read in this tab only, so it is gone after a reload or in a new tab unless you chose “Remember
            on this device”. Add it again to flash back on {year}.
          </Text>
          <div className="wr-lookup">
            <AiUsageStart year={year} onUnwrap={(usageYear) => navigate({ name: 'copilotReport', year: usageYear })} />
          </div>
        </div>
      </div>
    </section>
  )
}

interface AiReportProps {
  usage: CopilotCliUsage
  source: CopilotCliSource
  remembered: boolean
  notes: string[]
  navigate: Navigate
}

function AiReport({ usage, source, remembered, notes, navigate }: AiReportProps) {
  const brand = usageBrand(usage)
  const isExample = source === 'example'
  const persona = hasCopilotActivity(usage) ? classifyLocalCopilot(usage) : null
  const teamwork = hasTeamwork(usage)
  const setReportFaqItem = useContext(ReportFaqItemContext)
  useEffect(() => {
    if (!setReportFaqItem) return
    setReportFaqItem(<AiMethodology brand={brand} isExample={isExample} notes={notes} />)
    return () => setReportFaqItem(null)
  }, [setReportFaqItem, brand, isExample, notes])

  const chapters = [
    {
      label: 'Overview',
      content: (
        <Section id="ai-numbers" title="Your year in numbers">
          <div className="wr-cli wr-cli--loaded">
            <UsageNumbers usage={usage} />
          </div>
        </Section>
      ),
    },
    {
      label: 'Rhythm',
      content: (
        <Section id="ai-rhythm" title="Your rhythm">
          <div className="wr-cli">
            <YearCalendar usage={usage} />
            <HourHeatmap hours={usage.hours} />
          </div>
        </Section>
      ),
    },
    {
      label: 'Models',
      content: (
        <Section id="ai-models" title="Tools and models">
          <div className="wr-cli">
            <Surfaces usage={usage} />
            <ModelMix usage={usage} />
          </div>
        </Section>
      ),
    },
    ...(teamwork || usage.tools.length > 0 || (usage.repos?.length ?? 0) > 0
      ? [
          {
            label: 'Teamwork',
            content: (
              <Section id="ai-teamwork" title="How the work got done">
                <div className="wr-cli">
                  {teamwork ? (
                    <div className="wr-cli-duo">
                      <Teamwork usage={usage} />
                      <ToolsCard usage={usage} />
                    </div>
                  ) : (
                    <ToolsCard usage={usage} />
                  )}
                  <Repos usage={usage} />
                </div>
              </Section>
            ),
          },
        ]
      : []),
    ...(persona
      ? [
          {
            label: 'Persona',
            content: (
              <Section id="ai-persona" title="So… who were you with Copilot?">
                <div className="wr-cop">
                  <PearlOrb calm={false} />
                  <div className="wr-cop__head">
                    <span className="wr-cop__badge">
                      <Icon name="sparkle" size={14} /> Copilot style
                    </span>
                    <strong className="wr-cop__title">{persona.title}</strong>
                    <p className="wr-cop__tag">{persona.tagline}</p>
                  </div>
                  <p className="wr-cop__line">{localCopilotLines(usage).map((line) => `${line}.`).join(' ')}</p>
                </div>
              </Section>
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="wr-dashboard wr-cli-report fb-kind-scope--ai">
      <AiHeader usage={usage} source={source} />
      <ReportChapters key={`${usage.year}:${usage.generatedAt}:${source}`} id="ai-chapters"
        label={`Your ${brand} usage Flashback story`} navigationLabel="AI usage Flashback chapters" chapters={chapters} />
      <AiControls usage={usage} isExample={isExample} remembered={remembered} navigate={navigate} />
      <OtherFlashbacks current="ai" year={usage.year} />
    </div>
  )
}

function AiHeader({ usage, source }: { usage: CopilotCliUsage; source: CopilotCliSource }) {
  const brand = usageBrand(usage)
  const words = headline(usage)
  const isExample = source === 'example'
  const exported = usage.generatedAt ? formatDate(usage.generatedAt.slice(0, 10), 'short') : null
  const origin = isExample
    ? 'Made-up example data, generated in your browser'
    : `Stays in your browser · ${source === 'saved' ? 'loaded from this device' : 'loaded from your file'}${exported ? `, exported ${exported}` : ''}`
  return (
    <header className="wr-dash-head wr-container rp-head">
      <div className="wr-dash-head__names">
        <Heading as="h1" size="2" weight="medium" textWrap="balance" id="ai-title" tabIndex={-1} className="wr-h1 wr-dash-title">
          Your {brand} usage, <span className="wr-dash-title__year">{usage.year} Flashback</span>
        </Heading>
        <p className="wr-dash-handle">
          <Icon name={isExample ? 'sparkle' : 'lock'} size={16} />
          {origin}
        </p>
        <p className="rp-head__lead">
          {words.lines.slice(0, 2).join(' ')}
        </p>
      </div>
      <MonthlyMix key={usage.year} counts={monthlyPrompts(usage.days)} metric="prompt" />
      <ReportSun />
      <ul className="rp-facts" aria-label="Where this usage comes from">
        {isExample && <li className="wr-chip wr-chip--accent">Example · made-up data</li>}
        {surfaceShares(usage).map((s) => (
          <li key={s.id} className="wr-chip">
            <Icon name={isCopilotSurface(s.id) ? 'sparkle' : 'code'} size={14} />
            {s.label}
          </li>
        ))}
      </ul>
    </header>
  )
}

function AiControls({ usage, isExample, remembered, navigate }: { usage: CopilotCliUsage; isExample: boolean; remembered: boolean; navigate: Navigate }) {
  const imp = useCopilotImport()
  const picker = useRef<HTMLInputElement | null>(null)
  const years = yearOptions()
  const yearList = years.includes(usage.year) ? years : [usage.year, ...years]
  // The example can show any year; a real export covers one, so another year starts from its export how-to.
  const goto = (year: number) =>
    isExample ? navigate({ name: 'copilotReport', year, demo: true }, { replace: true }) : navigate({ name: 'copilot', year })

  return (
    <section className="wr-container rp-more" aria-labelledby="ai-more-title">
      <div className="rp-more__intro">
        <Heading as="h2" size="3" id="ai-more-title">Flash back on more</Heading>
        <p>Keep exploring another year or another export.</p>
      </div>
      <div className="rp-more__grid">
        <article className="rp-more__card">
          <Heading as="h3" size="6" className="rp-h3">Another year</Heading>
          <p>{isExample ? 'See the example for a different year.' : 'Each export covers one year. Pick a year to get its export command.'}</p>
          <FormControl id="ai-year" size="medium" className="rp-more__year">
            <FormControl.Label>Choose a year</FormControl.Label>
            <Select size="medium" value={String(usage.year)} onChange={(event) => goto(Number(event.target.value))}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </article>
        {isExample ? (
          <article className="rp-more__card">
            <Heading as="h3" size="6" className="rp-h3">Your own usage</Heading>
            <p>These numbers are made up. Add your own export to see yours.</p>
            <Button type="button" variant="secondary" size="medium" onClick={() => navigate({ name: 'copilot', year: usage.year })}>
              Use my own file
            </Button>
          </article>
        ) : (
          <>
            <article className="rp-more__card">
              <Heading as="h3" size="6" className="rp-h3">Another export</Heading>
              <p>Load a newer export, or several agent-usage files together.</p>
              <Button type="button" variant="secondary" size="medium" onClick={() => picker.current?.click()}>
                Choose another file
              </Button>
              {imp.errors.length > 0 && (
                <div className="wr-cli-errors" role="alert">
                  <div>
                    <strong>That file didn’t work, so your current data is unchanged.</strong>
                    <ul>
                      {imp.errors.map((message, i) => (
                        <li key={i}>{message}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              <input
                ref={picker}
                type="file"
                accept=".json,.jsonl,application/json"
                multiple
                hidden
                onChange={(event) => {
                  void imp.acceptFile(Array.from(event.target.files ?? []))
                  event.target.value = ''
                }}
              />
            </article>
            <article className="rp-more__card">
              <Heading as="h3" size="6" className="rp-h3">On this device</Heading>
              <label className="wr-cli-remember">
                <input type="checkbox" checked={remembered} onChange={(event) => imp.remember(event.target.checked)} />
                <span>Remember on this device</span>
              </label>
              <p>
                {imp.rememberFailed
                  ? 'This browser would not save it, so it stays in memory only.'
                  : remembered
                    ? 'Saved in this browser only (just the totals).'
                    : 'Not saved anywhere. Closing or refreshing this tab forgets it.'}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="medium"
                onClick={() => {
                  navigate({ name: 'copilot', year: usage.year })
                  imp.forget()
                }}
              >
                Forget my usage
              </Button>
            </article>
          </>
        )}
      </div>
      <p className="wr-sr-only" role="status" aria-live="polite">
        {imp.status}
      </p>
    </section>
  )
}

function AiMethodology({ brand, isExample, notes }: { brand: 'Copilot' | 'AI'; isExample: boolean; notes: string[] }) {
  return (
    <FaqTrack id="ai-methodology" title="How these numbers were made">
      <div className="rp-notes">
        <Text as="p" size="200" variant="muted">
          {isExample
            ? 'Made-up example data, generated in your browser. None of it is yours.'
            : `Numbers come from the history your own ${brand === 'Copilot' ? 'Copilot' : 'agents'} keep on your machine, summarised by the export script or prompt and read in this tab. Nothing was uploaded.`}
        </Text>
        <Text as="p" size="200" variant="muted">
          Counts and totals only: no prompts, replies, or file names. Premium requests are an estimate, not a bill: each
          prompt once, times its model’s multiplier.
        </Text>
        {notes.length > 0 && (
          <ul className="rp-notes__list">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </div>
    </FaqTrack>
  )
}
