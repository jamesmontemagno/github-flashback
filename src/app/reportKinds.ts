import type { IconName } from './components/icons.tsx'

/** The four things you can flash back on. Order is the order the blocks appear in on the landing page. */
export type ReportKind = 'profile' | 'compare' | 'repo' | 'ai'

export interface ReportKindInfo {
  id: ReportKind
  /** Block title, also the accessible name of its radio. */
  label: string
  /** One sentence: what you get. */
  blurb: string
  /** The headline shown above the lookup form while this kind is selected. */
  heading: string
  /** Stats this report tracks (what the block lists). */
  stats: readonly string[]
  icon: IconName
}

export const reportKinds: readonly ReportKindInfo[] = [
  {
    id: 'profile',
    label: 'Developer profile',
    blurb: 'Your year in code, told as a story.',
    heading: 'Flash back to your year',
    stats: [
      'Contributions & streaks',
      'Commits, PRs & reviews',
      'Busiest day & coding hours',
      'Top languages',
      'Developer archetype',
      'Copilot usage (optional)',
    ],
    icon: 'user',
  },
  {
    id: 'compare',
    label: 'Head to head',
    blurb: 'Two developers, one scoreboard.',
    heading: 'Head to head',
    stats: [
      'Output: commits, PRs, reviews',
      'Conversation: issues & comments',
      'Rhythm: streaks & busiest days',
      'Style: languages & repos',
      'Copilot usage side by side',
      'Scoreboard & verdict',
    ],
    icon: 'users',
  },
  {
    id: 'repo',
    label: 'Repository',
    blurb: 'A public repo’s year, from first commit to last release.',
    heading: 'Flash back on a public repository',
    stats: [
      'Commits, PRs & issues',
      'Releases & contributors',
      'Stars & forks gained',
      'Busiest day, week & hour',
      'Merge speed & responses',
      'Languages & repo personality',
    ],
    icon: 'repo',
  },
  {
    id: 'ai',
    label: 'AI usage',
    blurb: 'Your AI coding assistants, by the numbers.',
    heading: 'Your AI usage, flashed back',
    stats: [
      'Prompts & sessions',
      'Tokens & premium requests',
      'Models & tools',
      'You vs agents vs sub-agents',
      'Streaks & busiest days',
      'Copilot, Codex, Cursor & more',
    ],
    icon: 'sparkle',
  },
]

export const reportKindById = (id: ReportKind): ReportKindInfo => reportKinds.find((kind) => kind.id === id) ?? reportKinds[0]!
