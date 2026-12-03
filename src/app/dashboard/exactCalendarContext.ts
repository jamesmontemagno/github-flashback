import { createContext, useContext } from 'react'

/** What the dashboard can offer for the optional exact calendar (community service, opt-in per lookup). */
export interface ExactCalendarOffer {
  /** True once the visitor said yes for this lookup, whether or not the service answered. */
  requested: boolean
  /** Records the yes and re-runs the lookup with the exact calendar. */
  request: () => void
}

/** `null` outside a live lookup (the demo has nothing to re-run), so the offer simply does not show. */
export const ExactCalendarContext = createContext<ExactCalendarOffer | null>(null)

export function useExactCalendarOffer(): ExactCalendarOffer | null {
  return useContext(ExactCalendarContext)
}
