import { drive, flashback as ink } from '../brand/colors.ts'
import type { SkyLight } from '../render/sunset.ts'
import type { ArchetypeId, WrappedStats } from '../stats/types.ts'
import { mulberry32, pick } from '../util/rng.ts'

export interface Ride {
  vehicle: 'coupe' | 'camper' | 'rally'
  paint: string
  shade: string
  trim: string
  urban: boolean
  bendPhase: number
  light: SkyLight
}

const fleet: Record<ArchetypeId, Ride['vehicle']> = {
  'the-closer': 'coupe',
  'daily-driver': 'coupe',
  'the-reviewer': 'coupe',
  'open-source-wanderer': 'camper',
  conversationalist: 'camper',
  polyglot: 'camper',
  'the-pioneer': 'rally',
  'weekend-warrior': 'rally',
  'the-maintainer': 'rally',
  'steady-builder': 'rally',
}

const finishes = [
  { paint: ink.pink, shade: drive.rear },
  { paint: ink.cyan, shade: drive.teal },
  { paint: ink.yellow, shade: ink.deepYellow },
  { paint: ink.coral, shade: ink.deepOrange },
  { paint: ink.mint, shade: drive.teal },
  { paint: ink.lilac, shade: drive.mauve },
]

export const classicRide: Ride = { vehicle: 'coupe', ...finishes[0], trim: ink.magenta, urban: false, bendPhase: 0, light: 'sunset' }

/** Choose once per profile and year, never per frame, format, or available track. */
export function profileRide({ archetype, timing }: Pick<WrappedStats, 'archetype' | 'timing'>, seed: number): Ride {
  if (!Object.hasOwn(fleet, archetype.id)) return classicRide
  const rng = mulberry32(seed)
  const finish = pick(rng, finishes)
  const urban = rng() < 0.5
  const trim = pick(rng, [ink.cream, ink.magenta, ink.cyan, ink.yellow].filter((color) => color !== finish.paint))
  const tone = timing.chronotype
  const light = tone === 'night-owl' ? 'night' : tone === 'early-bird' ? 'dawn' : tone === 'daytime' ? 'gold' : 'sunset'
  return { vehicle: fleet[archetype.id], ...finish, trim, urban, light, bendPhase: rng() * Math.PI * 2 }
}
