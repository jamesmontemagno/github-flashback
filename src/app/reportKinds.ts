import type { Route } from './router.ts'

export const reportIds = ['profile', 'compare', 'repo', 'ai'] as const
export type ReportKind = (typeof reportIds)[number]

interface ReportKindInfo {
  label: string
  heading: [string, string]
  lead: string
  actionHeading: string
  stats: string[]
  sample: (year: number) => Route
}

export const reportKinds: Record<ReportKind, ReportKindInfo> = {
  profile: {
    label: 'Developer profile',
    heading: ['Your year', 'on rewind.'],
    lead: 'Your GitHub stats, a highlight reel, and cards to share.',
    actionHeading: 'Enter a GitHub username',
    stats: ['Commits', 'PRs', 'reviews', 'streaks', 'top languages'],
    sample: (year) => ({ name: 'demo', variant: 'heavy', year }),
  },
  compare: {
    label: 'Head to head',
    heading: ['Two devs.', 'One tape.'],
    lead: 'Compare two developers using public GitHub activity.',
    actionHeading: 'Choose two developers',
    stats: ['Commits', 'issues', 'reviews', 'streaks', 'rounds won'],
    sample: (year) => ({ name: 'compare', a: 'octocat', b: 'hubot', year, demo: true }),
  },
  repo: {
    label: 'Repository',
    heading: ['Your repo', 'on replay.'],
    lead: 'See what shipped in a public repo and who made it happen.',
    actionHeading: 'Choose a repository',
    stats: ['Commits', 'stars', 'PRs', 'releases', 'contributors'],
    sample: (year) => ({ name: 'repo', year, demo: true }),
  },
  ai: {
    label: 'AI usage',
    heading: ['AI usage', 'on rewind.'],
    lead: 'See when you used your coding assistants most.',
    actionHeading: 'Add your session data',
    stats: ['Prompts', 'sessions', 'tokens', 'models', 'tools'],
    sample: (year) => ({ name: 'copilotReport', year, demo: true }),
  },
}
