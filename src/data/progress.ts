import type { WaitNotice } from './client.ts'
import type { CollectProgress } from './types.ts'

interface StepDef {
  id: string
  label: string
}

/** In the order the loading screen should narrate them (also the rough order they finish in). */
const STEPS: readonly StepDef[] = [
  { id: 'profile', label: 'Finding your profile...' },
  { id: 'calendar', label: 'Reading your contribution calendar...' },
  { id: 'history', label: 'Looking back over your years...' },
  { id: 'repos', label: 'Browsing your repositories...' },
  { id: 'commits', label: 'Counting your commits...' },
  { id: 'prs', label: 'Tallying pull requests...' },
  { id: 'issues', label: 'Sorting through your issues...' },
  { id: 'reviews', label: 'Counting reviews...' },
  { id: 'stars', label: 'Counting the stars you handed out...' },
  { id: 'copilot', label: 'Checking in on Copilot...' },
  { id: 'boost', label: 'Adding up the exact numbers...' },
  { id: 'community', label: 'Eavesdropping on your conversations...' },
  { id: 'wrap', label: 'Wrapping it all up...' },
]

/** Steps that only exist for some runs; everything else always runs. */
const OPTIONAL_STEPS: Record<string, 'boost' | 'exactCalendar'> = {
  boost: 'boost',
  calendar: 'exactCalendar',
  history: 'exactCalendar',
}

function waitMessage(notice: WaitNotice): string | undefined {
  if (notice.seconds <= 0) return undefined
  const prefix = notice.reason === 'secondary-limit' ? 'GitHub asked us to slow down' : "Waiting for GitHub's rate limit"
  return `${prefix}... ${notice.seconds}s`
}

/**
 * Turns concurrent collectors into a single monotonic progress stream. `done` only ever grows and never
 * exceeds `total`; the label always narrates the earliest step that has not finished yet.
 */
export class ProgressTracker {
  private readonly finished = new Set<string>()
  private readonly report: ((progress: CollectProgress) => void) | undefined
  private readonly steps: readonly StepDef[]

  /**
   * `boost` adds the token-only step to the narration; `exactCalendar` adds the two steps that only exist when the
   * visitor opted in to the community calendar service. Without them those steps do not exist.
   */
  constructor(report: ((progress: CollectProgress) => void) | undefined, options: { boost?: boolean; exactCalendar?: boolean } = {}) {
    this.report = report
    this.steps = STEPS.filter((step) => {
      const needs = OPTIONAL_STEPS[step.id]
      return needs === undefined || options[needs] === true
    })
  }

  start(): void {
    this.emit(undefined)
  }

  finish(id: string): void {
    this.finished.add(id)
    this.emit(undefined)
  }

  /** Marks every step done (including 'wrap') in one final emission. */
  complete(): void {
    for (const step of this.steps) this.finished.add(step.id)
    this.emit(undefined)
  }

  wait(notice: WaitNotice): void {
    this.emit(waitMessage(notice), notice.step)
  }

  private emit(message: string | undefined, preferredStep?: string): void {
    if (!this.report) return
    const steps = this.steps
    const pending = steps.filter((step) => !this.finished.has(step.id))
    const step = pending.find((candidate) => candidate.id === preferredStep) ?? pending[0] ?? steps[steps.length - 1]
    const done = steps.filter((candidate) => this.finished.has(candidate.id)).length
    const progress: CollectProgress = { step: step.id, label: step.label, done, total: steps.length }
    if (message) progress.message = message
    try {
      this.report(progress)
    } catch {
      // A throwing UI callback must not abort the collection.
    }
  }
}
