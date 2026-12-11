/** The parts of a soundtrack playback the picture needs to stay in sync with it. */
export interface AudioClock {
  readonly currentTime: number
  readonly running: boolean
}

/** Longest step the wall clock may take in one frame, so a stalled tab does not leap ahead. */
const MAX_FRAME_STEP = 0.1

/**
 * Next playhead position for the picture. Once the soundtrack is audibly running it is the master clock: slow frames
 * catch up to the music instead of falling behind it. Hold the picture while a soundtrack is preparing or its
 * audio device is suspended. Without a soundtrack, the wall clock drives playback.
 */
export function nextPlayhead(current: number, elapsedSeconds: number, audio: AudioClock | null | undefined): number {
  if (audio) return Math.max(current, audio.currentTime)
  return current + Math.min(MAX_FRAME_STEP, Math.max(0, elapsedSeconds))
}
