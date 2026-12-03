/** Test helpers: jsdom has no canvas, so every 2D context is a forgiving stand-in that ignores all drawing calls. */
import { vi } from 'vitest'

export function fakeContext(): CanvasRenderingContext2D {
  const props = new Map<PropertyKey, unknown>()
  const gradient = { addColorStop() {} }
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_target, key) {
      return props.has(key) ? props.get(key) : () => gradient
    },
    set(_target, key, value) {
      props.set(key, value)
      return true
    },
  })
}

export function stubCanvas(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext() as never)
}

/** Manual animation frames: nothing runs until `flush` is called. */
export function stubAnimationFrames() {
  const queue = new Map<number, FrameRequestCallback>()
  let nextId = 1
  let clock = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextId++
    queue.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id)
  })
  return {
    pending: () => queue.size,
    /** Runs the queued callbacks `frames` times, `stepMs` apart. */
    flush(frames = 1, stepMs = 16) {
      for (let i = 0; i < frames; i++) {
        const batch = [...queue.entries()]
        queue.clear()
        clock += stepMs
        for (const [, callback] of batch) callback(clock)
      }
    },
  }
}

export function mockReducedMotion(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  }))
  window.matchMedia = globalThis.matchMedia
}
