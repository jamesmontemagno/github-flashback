import { createContext, type ReactNode } from 'react'

export const ReportFaqItemContext = createContext<((item: ReactNode) => void) | null>(null)
