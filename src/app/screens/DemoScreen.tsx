import { useMemo } from 'react'
import { sampleStats } from '../../stats/sample.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import { useDocumentTitle } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { currentYear } from '../years.ts'
import { Dashboard } from './Dashboard.tsx'

interface DemoScreenProps {
  variant: SampleVariant
  navigate: Navigate
}

export default function DemoScreen({ variant, navigate }: DemoScreenProps) {
  const stats = useMemo(() => sampleStats(variant, currentYear()), [variant])
  useDocumentTitle('Demo · GitHub Flashback')
  return <Dashboard stats={stats} mode="demo" navigate={navigate} variant={variant} />
}
