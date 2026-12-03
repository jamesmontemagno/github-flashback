/** Picks the repository's playful archetype. Deterministic: the same numbers always give the same personality. */
import type { Personality } from './types.ts'

export interface PersonalityInput {
  year: number
  commits: number | null
  pullRequestsMerged: number | null
  medianMergeHours: number | null
  issuesOpened: number | null
  issuesClosed: number | null
  releases: number
  contributors: number | null
  newContributors: number | null
  activeWeeks: number | null
  /** Share of commits made between 22:00 and 04:59, when hourly data exists. */
  nightShare: number | null
  starsGained: number | null
  stars: number
  createdYear: number
  archived: boolean
}

interface Archetype {
  id: string
  name: string
  tagline: string
  accent: Personality['accent']
  copy: (input: PersonalityInput) => string
  /** 0..1; anything under `THRESHOLD` is ignored. */
  score: (input: PersonalityInput) => number
  traits: (input: PersonalityInput) => Personality['traits']
}

const THRESHOLD = 0.35

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))
const int = (n: number): string => Math.round(n).toLocaleString('en-US')
const count = (n: number, one: string, many = `${one}s`): string => `${int(n)} ${n === 1 ? one : many}`
const hoursLabel = (h: number): string => (h < 1 ? 'under an hour' : h < 48 ? `${int(h)} hours` : `${int(h / 24)} days`)

const fastShipper: Archetype = {
  id: 'fast-shipper',
  name: 'The Fast Shipper',
  tagline: 'Ideas go from pull request to production before the coffee cools.',
  accent: 'orange',
  score: (i) => {
    const speed = i.medianMergeHours !== null && (i.pullRequestsMerged ?? 0) >= 5 ? clamp01((72 - i.medianMergeHours) / 66) : 0
    const cadence = clamp01(i.releases / 24)
    return Math.max(speed, cadence)
  },
  traits: (i) => [
    ...(i.medianMergeHours !== null ? [{ label: 'Median time to merge', value: hoursLabel(i.medianMergeHours) }] : []),
    { label: 'Releases', value: int(i.releases) },
  ],
  copy: (i) =>
    i.releases >= 12
      ? `${count(i.releases, 'release')} in ${i.year} and changes that rarely wait around. Users got new things all year long, and that is a gift.`
      : `Pull requests found their way to main quickly in ${i.year}. Fast feedback makes contributors want to come back.`,
}

const welcomingGarden: Archetype = {
  id: 'welcoming-garden',
  name: 'The Welcoming Garden',
  tagline: 'New faces keep planting things here, and they keep growing.',
  accent: 'green',
  score: (i) => {
    const people = i.contributors ?? 0
    const fresh = i.newContributors ?? 0
    return people >= 4 && fresh >= 2 ? clamp01(fresh / people / 0.5) : 0
  },
  traits: (i) => [
    { label: 'First-time contributors', value: int(i.newContributors ?? 0) },
    { label: 'Contributors', value: int(i.contributors ?? 0) },
  ],
  copy: (i) =>
    `${count(i.newContributors ?? 0, 'person', 'people')} made their first contribution in ${i.year}. Every one of them took a chance on this project, and the door stayed open.`,
}

const bustlingBazaar: Archetype = {
  id: 'bustling-bazaar',
  name: 'The Bustling Bazaar',
  tagline: 'So many hands, so many ideas, and somehow it all fits together.',
  accent: 'pink',
  score: (i) => ((i.contributors ?? 0) >= 10 ? clamp01((i.contributors ?? 0) / 40) : 0),
  traits: (i) => [
    { label: 'Contributors', value: int(i.contributors ?? 0) },
    { label: 'Commits', value: int(i.commits ?? 0) },
  ],
  copy: (i) => `${count(i.contributors ?? 0, 'contributor')} shaped this repository in ${i.year}. A busy market is a healthy one.`,
}

const nightOwl: Archetype = {
  id: 'night-owl-observatory',
  name: 'The Night Owl Observatory',
  tagline: 'The best commits land after the rest of the world logs off.',
  accent: 'indigo',
  score: (i) => (i.nightShare === null ? 0 : clamp01((i.nightShare - 0.2) / 0.25)),
  traits: (i) => [{ label: 'Commits after dark', value: `${Math.round((i.nightShare ?? 0) * 100)}%` }],
  copy: () => 'A lot of this project has been written between 10pm and 5am. Thank you for the late shifts. Remember to sleep sometimes.',
}

const steadyLighthouse: Archetype = {
  id: 'steady-lighthouse',
  name: 'The Steady Lighthouse',
  tagline: 'A light that never goes out, week after week.',
  accent: 'yellow',
  score: (i) => ((i.activeWeeks ?? 0) >= 30 ? clamp01(((i.activeWeeks ?? 0) - 26) / 26) : 0),
  traits: (i) => [{ label: 'Weeks with commits', value: `${int(i.activeWeeks ?? 0)} of 52` }],
  copy: (i) => `Commits landed in ${int(i.activeWeeks ?? 0)} different weeks of ${i.year}. Consistency like that is what people build on.`,
}

const risingStar: Archetype = {
  id: 'rising-star',
  name: 'The Rising Star',
  tagline: 'The spotlight found this one, and it earned every bit of it.',
  accent: 'purple',
  score: (i) => {
    const gained = i.starsGained ?? 0
    if (gained < 50) return 0
    return clamp01(Math.max(gained / Math.max(i.stars, 1) / 0.5, gained / 5000))
  },
  traits: (i) => [{ label: 'Stars gained', value: `+${int(i.starsGained ?? 0)}` }],
  copy: (i) => `About ${int(i.starsGained ?? 0)} new stars in ${i.year}. Lots of people looked at this project and decided to keep it close.`,
}

const greatTriage: Archetype = {
  id: 'great-triage',
  name: 'The Great Triage',
  tagline: 'Questions get answered. Issues get closed. Order gets restored.',
  accent: 'blue',
  score: (i) => {
    const closed = i.issuesClosed ?? 0
    if (closed < 10) return 0
    return clamp01(closed / Math.max(1, i.issuesOpened ?? 0) / 1.2) * clamp01(closed / 60)
  },
  traits: (i) => [
    { label: 'Issues closed', value: int(i.issuesClosed ?? 0) },
    { label: 'Issues opened', value: int(i.issuesOpened ?? 0) },
  ],
  copy: (i) =>
    `${count(i.issuesClosed ?? 0, 'issue')} closed in ${i.year}, keeping pace with the ${int(i.issuesOpened ?? 0)} that came in. That is care for the people who asked.`,
}

const quietCraftsperson: Archetype = {
  id: 'quiet-craftsperson',
  name: 'The Quiet Craftsperson',
  tagline: 'A small team, a lot of care, and no need for fanfare.',
  accent: 'blue',
  score: (i) => ((i.contributors ?? 99) <= 3 && (i.commits ?? 0) >= 30 ? 0.4 + clamp01((i.commits ?? 0) / 600) * 0.5 : 0),
  traits: (i) => [
    { label: 'Commits', value: int(i.commits ?? 0) },
    { label: 'Contributors', value: int(i.contributors ?? 0) },
  ],
  copy: (i) => `${count(i.commits ?? 0, 'commit')} from just ${count(i.contributors ?? 0, 'person', 'people')} in ${i.year}. Focused work, done thoughtfully.`,
}

const evergreen: Archetype = {
  id: 'evergreen-classic',
  name: 'The Evergreen Classic',
  tagline: 'Years in, and still being tended. That is how classics stay classic.',
  accent: 'green',
  score: (i) => (i.year - i.createdYear >= 6 && (i.commits ?? 0) >= 10 ? 0.4 + clamp01((i.year - i.createdYear) / 20) * 0.4 : 0),
  traits: (i) => [{ label: 'Age', value: `${i.year - i.createdYear} years` }],
  copy: (i) => `Started in ${i.createdYear} and still going strong in ${i.year}. Looking after something this long is a real commitment.`,
}

/** Specific archetypes in tie-break order: an earlier entry wins a tied score. */
const contenders: Archetype[] = [fastShipper, welcomingGarden, risingStar, greatTriage, bustlingBazaar, nightOwl, steadyLighthouse, quietCraftsperson, evergreen]

const finishedClassic: Archetype = {
  id: 'finished-classic',
  name: 'The Finished Classic',
  tagline: 'Done is a perfectly good place to be.',
  accent: 'purple',
  score: () => 1,
  traits: () => [{ label: 'Status', value: 'Archived' }],
  copy: (i) => `This repository is archived and that is a graceful ending. It did its job, and ${i.year} is a year it can look back on with pride.`,
}

const freshSprout: Archetype = {
  id: 'fresh-sprout',
  name: 'The Fresh Sprout',
  tagline: 'Everything is possible in year one.',
  accent: 'green',
  score: () => 1,
  traits: (i) => [{ label: 'Born', value: String(i.createdYear) }],
  copy: (i) => `Born in ${i.year} and already out in the world. The first year is the hardest, and you showed up for it.`,
}

const cozyLibrary: Archetype = {
  id: 'cozy-library',
  name: 'The Cozy Library',
  tagline: 'Quiet shelves, good books, nothing to prove.',
  accent: 'yellow',
  score: () => 1,
  traits: (i) => [{ label: 'Commits', value: int(i.commits ?? 0) }],
  copy: (i) => `${i.year} was a calm one, and that is okay. Plenty of the best projects are the ones people can rely on without thinking about them.`,
}

const steadyBuilder: Archetype = {
  id: 'steady-builder',
  name: 'The Steady Builder',
  tagline: 'Show up, ship a bit, repeat.',
  accent: 'green',
  score: () => 1,
  traits: (i) => [
    { label: 'Commits', value: int(i.commits ?? 0) },
    { label: 'Pull requests merged', value: int(i.pullRequestsMerged ?? 0) },
  ],
  copy: (i) => `A solid ${i.year}: ${count(i.commits ?? 0, 'commit')} and ${count(i.pullRequestsMerged ?? 0, 'merged pull request')}. Progress like this adds up.`,
}

/** Exposed for the tests so every archetype can be asserted. */
export const archetypes: readonly Archetype[] = [...contenders, finishedClassic, freshSprout, cozyLibrary, steadyBuilder]

export function pickPersonality(input: PersonalityInput): Personality {
  const chosen = choose(input)
  return {
    id: chosen.id,
    name: chosen.name,
    tagline: chosen.tagline,
    copy: chosen.copy(input),
    traits: chosen.traits(input),
    accent: chosen.accent,
  }
}

function choose(input: PersonalityInput): Archetype {
  if (input.archived) return finishedClassic
  if (input.createdYear === input.year) return freshSprout
  let best: Archetype | null = null
  let bestScore = THRESHOLD
  for (const candidate of contenders) {
    const score = candidate.score(input)
    if (score > bestScore) {
      best = candidate
      bestScore = score
    }
  }
  if (best) return best
  return (input.commits ?? 0) < 25 && (input.pullRequestsMerged ?? 0) < 5 ? cozyLibrary : steadyBuilder
}
