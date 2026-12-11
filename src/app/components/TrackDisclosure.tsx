import type { ComponentProps, ReactNode } from 'react'
import { Accordion } from '@primer/react-brand/esm'
import { Icon, type IconName } from './icons.tsx'
import '../styles/tracks.css'

type TrackDisclosureProps = Pick<ComponentProps<typeof Accordion>, 'id' | 'name' | 'open' | 'handleOpen'> & {
  title: ReactNode
  as?: 'h2' | 'h3' | 'h4'
  icon?: IconName
  panelId?: string
  children: ReactNode
}

/** A numbered track in a .wr-tracks list, or an icon-led disclosure on its own. */
export function TrackDisclosure({ title, as = 'h3', icon, panelId, children, ...props }: TrackDisclosureProps) {
  return (
    <Accordion className="wr-track" {...props}>
      <Accordion.Heading as={as} className="wr-track__summary">
        <span className="wr-track__badge" aria-hidden="true">{icon && <Icon name={icon} size={18} />}</span>
        <span>{title}</span>
        <svg className="wr-track__toggle" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
          stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M5 12h14" />
          <path d="M12 5v14" />
        </svg>
      </Accordion.Heading>
      <Accordion.Content id={panelId} className="wr-track__body">{children}</Accordion.Content>
    </Accordion>
  )
}
