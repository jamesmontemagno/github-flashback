/** Live preview playback of a rendered soundtrack through a normal AudioContext. Call from a user gesture. */

export interface SoundtrackPlayback {
  stop(): void
  setMuted(muted: boolean): void
  /** Resolves once the buffer and audio device are ready; rejects if audio is unavailable. */
  readonly ready: Promise<void>
  /** Seconds of the soundtrack played so far (clamped to the buffer duration). */
  readonly currentTime: number
  /** True once the audio device is actually producing sound, so `currentTime` is a trustworthy clock. */
  readonly running: boolean
  /** Resolves when playback finishes naturally or `stop()` is called. */
  readonly ended: Promise<void>
}

export interface PlaybackOptions {
  muted?: boolean
  /** Start offset in seconds. */
  offset?: number
  loop?: boolean
}

interface AudioSessionNavigator {
  audioSession?: { type: string }
}

/**
 * iOS Safari treats Web Audio as ambient sound, which the ring/silent switch mutes. Declaring a playback session
 * (Safari 16.4+) makes the soundtrack behave like a video's audio. Browsers without the API are left untouched.
 */
export function preferMediaPlayback(): void {
  const session = typeof navigator === 'undefined' ? undefined : (navigator as AudioSessionNavigator).audioSession
  if (!session) return
  try {
    if (session.type !== 'playback') session.type = 'playback'
  } catch {
    // An unsupported session type must not block playback.
  }
}

export function playSoundtrack(buffer: AudioBuffer | Promise<AudioBuffer | null>, options: PlaybackOptions = {}): SoundtrackPlayback {
  preferMediaPlayback()
  const ctx = new AudioContext({ sampleRate: 'sampleRate' in buffer ? buffer.sampleRate : 48000 })
  // Unlock the device during the gesture, before waiting for synthesis.
  const resumed = ctx.resume()
  const gain = ctx.createGain()
  gain.gain.value = options.muted ? 0 : 1
  gain.connect(ctx.destination)
  let source: AudioBufferSourceNode | null = null
  let duration = 0
  let offset = 0
  let startedAt: number | null = null

  let stopped = false
  let resolveEnded: () => void = () => {}
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve
  })
  const finish = (): void => {
    if (stopped) return
    stopped = true
    resolveEnded()
    if (ctx.state !== 'closed') void ctx.close()
  }
  const ready = Promise.all([buffer, resumed]).then(([rendered]) => {
    if (stopped) return
    if (!rendered) throw new Error('The soundtrack could not be prepared.')
    duration = rendered.duration
    offset = Math.max(0, Math.min(duration, options.offset ?? 0))
    source = ctx.createBufferSource()
    source.buffer = rendered
    source.loop = options.loop ?? false
    source.connect(gain)
    source.onended = finish
    startedAt = ctx.currentTime
    source.start(startedAt, offset)
  }).catch((error: unknown) => {
    finish()
    throw error
  })

  return {
    ready,
    ended,
    get currentTime() {
      return startedAt === null ? (options.offset ?? 0) : Math.min(duration, offset + ctx.currentTime - startedAt)
    },
    get running() {
      return !stopped && startedAt !== null && ctx.state === 'running' && ctx.currentTime > startedAt
    },
    setMuted(muted) {
      if (stopped) return
      gain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.015)
    },
    stop() {
      if (stopped) return
      try {
        source?.stop()
      } catch {
        // already stopped
      }
      finish()
    },
  }
}
