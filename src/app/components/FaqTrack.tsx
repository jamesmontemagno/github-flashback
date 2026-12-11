import type { ReactNode } from 'react'
import { Text } from '@primer/react-brand/esm'
import { TrackDisclosure } from './TrackDisclosure.tsx'

interface FaqTrackProps {
  id: string
  title: string
  lead?: string
  children: ReactNode
}

export function FaqTrack({ id, title, lead, children }: FaqTrackProps) {
  return (
    <TrackDisclosure id={id} name={id} title={title}>
      {lead && <Text as="p" size="200" variant="muted">{lead}</Text>}
      {children}
    </TrackDisclosure>
  )
}
