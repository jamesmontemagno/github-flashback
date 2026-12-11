import type { SoundtrackInput } from '../types.ts'

// Keep the theater's soundtrack for the studio without retaining every report's PCM buffers.
const soundtracks = new Map<string, Promise<AudioBuffer>>()
const CACHE_LIMIT = 2

export function prepareSoundtrack(input: SoundtrackInput): Promise<AudioBuffer> {
  const key = JSON.stringify(input)
  const cached = soundtracks.get(key)
  if (cached) {
    soundtracks.delete(key)
    soundtracks.set(key, cached)
    return cached
  }
  const promise = import('./render.ts')
    .then((mod) => mod.renderSoundtrack(input))
    .catch((error: unknown) => {
      if (soundtracks.get(key) === promise) soundtracks.delete(key)
      throw error
    })
  soundtracks.set(key, promise)
  if (soundtracks.size > CACHE_LIMIT) soundtracks.delete(soundtracks.keys().next().value!)
  return promise
}
