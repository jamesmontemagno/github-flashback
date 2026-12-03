import type { ExportProgress } from '../types.ts'

type Phase = ExportProgress['phase']

/** Where each phase sits on the overall 0..1 bar. Rendering+encoding of frames dominates the wall time. */
export const PHASE_RANGES: Readonly<Record<Phase, readonly [number, number]>> = {
  preparing: [0, 0.03],
  rendering: [0.03, 0.95],
  encoding: [0.95, 0.98],
  muxing: [0.98, 1],
  done: [1, 1],
}

/** Overall fraction for `within` (0..1) progress of `phase`. */
export function overallFraction(phase: Phase, within: number): number {
  const [from, to] = PHASE_RANGES[phase]
  const clamped = Math.min(1, Math.max(0, Number.isFinite(within) ? within : 0))
  return from + (to - from) * clamped
}

export interface ProgressReporter {
  report(phase: Phase, within: number, frame?: number): void
}

/** Wraps an optional callback; guarantees `fraction` never goes backwards and carries the frame counters. */
export function createProgressReporter(
  onProgress: ((progress: ExportProgress) => void) | undefined,
  totalFrames: number,
): ProgressReporter {
  let last = 0
  return {
    report(phase, within, frame) {
      if (!onProgress) return
      const fraction = Math.max(last, overallFraction(phase, within))
      last = fraction
      const progress: ExportProgress = { phase, fraction }
      if (frame !== undefined) {
        progress.frame = frame
        progress.totalFrames = totalFrames
      }
      onProgress(progress)
    },
  }
}
