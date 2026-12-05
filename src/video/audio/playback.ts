/** Live preview playback of a rendered soundtrack through a normal AudioContext. Call from a user gesture. */

export interface SoundtrackPlayback {
  stop(): void
  setMuted(muted: boolean): void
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

export function playSoundtrack(buffer: AudioBuffer, options: PlaybackOptions = {}): SoundtrackPlayback {
  const ctx = new AudioContext({ sampleRate: buffer.sampleRate })
  // Autoplay policy: resume() succeeds when this runs inside a user gesture; otherwise the context stays suspended.
  void ctx.resume()
  const gain = ctx.createGain()
  gain.gain.value = options.muted ? 0 : 1
  gain.connect(ctx.destination)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = options.loop ?? false
  source.connect(gain)
  const offset = Math.max(0, Math.min(buffer.duration, options.offset ?? 0))
  source.start(0, offset)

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
  source.onended = finish

  return {
    ended,
    get currentTime() {
      return Math.min(buffer.duration, offset + ctx.currentTime)
    },
    get running() {
      return !stopped && ctx.state === 'running' && ctx.currentTime > 0
    },
    setMuted(muted) {
      if (stopped) return
      gain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.015)
    },
    stop() {
      if (stopped) return
      try {
        source.stop()
      } catch {
        // already stopped
      }
      finish()
    },
  }
}
