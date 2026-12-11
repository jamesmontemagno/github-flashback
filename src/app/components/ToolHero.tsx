import { createContext, useContext } from 'react'
import type { ReactNode, Ref } from 'react'
import { Hero, Pillar, Section, SectionIntro, Text } from '@primer/react-brand/esm'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import '../styles/landing.css'

export interface ToolHeroItem {
  icon: IconName
  title: string
  body: string
}

export interface ToolHeroProps {
  /** Id of the page heading, for `aria-labelledby`. */
  headingId: string
  headingRef?: Ref<HTMLHeadingElement>
  label: string
  heading: ReactNode
  description: ReactNode
  /** The live form and actions, shown under the description. */
  start: ReactNode
  trust: { icon: IconName; text: string }[]
  gets: ToolHeroItem[]
  getsHeading: string
  /** A short footnote under "What you'll get". */
  note?: ReactNode
}

/** Hero renders `trailingComponent` as a component, so it must be stable and read its content from context;
 *  an inline arrow would remount the form (and lose what was typed) on every render. */
const Start = createContext<ReactNode>(null)
function StartSlot() {
  return <div className="wr-landing-start">{useContext(Start)}</div>
}

/** The Primer hero, live form, and "What you'll get" pillars shared by the Repo, Compare, and AI Usage start pages. */
export function ToolHero({ headingId, headingRef, label, heading, description, start, trust, gets, getsHeading, note }: ToolHeroProps) {
  return (
    <>
      <Start.Provider
        value={
          <>
            {start}
            <ul className="wr-trust" aria-label="Privacy at a glance">
              {trust.map((t) => (
                <li key={t.text}>
                  <Icon name={t.icon} size={18} /> {t.text}
                </li>
              ))}
            </ul>
          </>
        }
      >
        <Section className="wr-landing-hero" paddingBlockStart="none" paddingBlockEnd="none" fullWidth aria-labelledby={headingId}>
          <Hero className="wr-hero" variant="gridline-expressive" trailingComponent={StartSlot}>
            <Hero.Label>{label}</Hero.Label>
            <Hero.Heading id={headingId} ref={headingRef} tabIndex={-1} size="2">
              {heading}
            </Hero.Heading>
            <Hero.Description>{description}</Hero.Description>
          </Hero>
        </Section>
      </Start.Provider>

      {gets.length > 0 && (
      <Section className="wr-landing-section wr-tool-gets" variant="gridline" aria-labelledby={`${headingId}-gets`}>
        <SectionIntro fullWidth>
          <SectionIntro.Label>What you'll get</SectionIntro.Label>
          <SectionIntro.Heading as="h2" size="4" id={`${headingId}-gets`}>
            {getsHeading}
          </SectionIntro.Heading>
        </SectionIntro>
        <ul className="wr-gridlines wr-gridlines--padded" aria-label="What you'll get">
          {gets.map((g) => (
            <li key={g.title} className="wr-gridlines__cell">
              <Pillar>
                <Pillar.Icon icon={<Icon name={g.icon} />} />
                <Pillar.Heading as="h3" size="6">
                  {g.title}
                </Pillar.Heading>
                <Pillar.Description>{g.body}</Pillar.Description>
              </Pillar>
            </li>
          ))}
        </ul>
        {note && (
          <Text as="p" size="200" variant="muted" className="wr-tool-gets__note">
            {note}
          </Text>
        )}
      </Section>
      )}
    </>
  )
}
