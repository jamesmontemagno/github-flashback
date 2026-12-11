import { useMemo } from 'react'
import { sampleStats } from '../../stats/sample.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import { useDocumentTitle } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { currentYear } from '../years.ts'
import { Dashboard } from './Dashboard.tsx'

interface DemoScreenProps {
  variant: SampleVariant
  year?: number
  navigate: Navigate
}

export default function DemoScreen({ variant, year = currentYear(), navigate }: DemoScreenProps) {
  const stats = useMemo(() => sampleStats(variant, year), [variant, year])
  useDocumentTitle('Demo · GitHub Flashback')
  return <Dashboard stats={stats} mode="demo" navigate={navigate} variant={variant} />
}
