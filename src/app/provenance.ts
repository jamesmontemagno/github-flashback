/**
 * Provenance badges for stat tiles. `src/stats/copy.ts` owns the canonical chip wording via `provenanceLabel`
 * (empty for exact numbers); this wrapper adds the UI-only parts: a positive "Exact" chip, tooltip sentence, and tone.
 */
import { provenanceLabel } from '../stats/copy.ts'
import type { Provenance, Stat } from '../stats/types.ts'

export type BadgeTone = 'exact' | 'soft' | 'muted'

export interface StatBadge {
  /** Short text shown in the chip. */
  chip: string
  /** Longer sentence shown in the tooltip. */
  description: string
  tone: BadgeTone
}

const details: Record<Provenance, { chip: string; description: string; tone: BadgeTone }> = {
  exact: { chip: 'Exact', description: 'Straight from GitHub, an authoritative count.', tone: 'exact' },
  sampled: {
    chip: '≈ estimated',
    description: 'Built from a capped sample of your activity, so treat it as a close estimate.',
    tone: 'soft',
  },
  detected: {
    chip: 'detected',
    description: 'Found by searching text patterns, so it may miss or over-count a few.',
    tone: 'soft',
  },
  estimated: { chip: '≈ estimated', description: 'A modelled value, not a count from GitHub.', tone: 'soft' },
  unavailable: {
    chip: 'n/a',
    description: 'GitHub would not give us this one (rate limit, private data, or plan), so it is left blank.',
    tone: 'muted',
  },
}

const AT_LEAST = { chip: 'at least', description: 'A lower bound: the real number is at least this high.', tone: 'soft' } as const

export function statBadge<T>(stat: Stat<T>): StatBadge {
  const base = stat.atLeast && stat.provenance !== 'unavailable' ? AT_LEAST : details[stat.provenance]
  return {
    chip: provenanceLabel(stat) || base.chip,
    tone: base.tone,
    description: stat.note ? `${base.description} ${stat.note}` : base.description,
  }
}

export function isAvailable<T>(stat: Stat<T>): boolean {
  return stat.provenance !== 'unavailable'
}
