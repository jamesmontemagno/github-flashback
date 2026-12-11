import type { ReactNode } from 'react'
import { FAQ, Text } from '@primer/react-brand/esm'

interface FaqTrackProps {
  id: string
  title: string
  lead?: string
  children: ReactNode
}

export function FaqTrack({ id, title, lead, children }: FaqTrackProps) {
  return (
    <FAQ.Item id={id} name={id} className="wr-faq-track">
      <FAQ.Question as="h3" className="wr-faq-track__question">
        <span className="wr-faq-track__number" aria-hidden="true" />
        <span>{title}</span>
        <svg
          className="wr-faq-track__toggle"
          viewBox="0 0 24 24"
          width="22"
          height="22"
          aria-hidden="true"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <path d="M5 12h14" />
          <path d="M12 5v14" />
        </svg>
      </FAQ.Question>
      <FAQ.Answer className="wr-faq-track__answer">
        {lead && (
          <Text as="p" size="200" variant="muted">
            {lead}
          </Text>
        )}
        {children}
      </FAQ.Answer>
    </FAQ.Item>
  )
}
