import { AbortedError } from './errors.ts'

/** Abortable sleep. Rejects with `AbortedError` as soon as the signal fires. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AbortedError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new AbortedError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

interface Waiter {
  start: () => void
  owner?: object
}

/** Bounded task lane, FIFO within each owner and alternating owners when a budget is shared. */
export class Lane {
  private active = 0
  private readonly waiting: Waiter[] = []
  private readonly concurrency: number
  private lastOwner: object | undefined

  constructor(concurrency: number) {
    this.concurrency = concurrency
  }

  /** Tasks running or queued. */
  get pending(): number {
    return this.active + this.waiting.length
  }

  run<T>(task: () => Promise<T>, signal?: AbortSignal, owner?: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new AbortedError())
        return
      }
      const onAbort = () => {
        const index = this.waiting.indexOf(waiter)
        if (index === -1) return
        this.waiting.splice(index, 1)
        reject(new AbortedError())
      }
      const waiter: Waiter = {
        owner,
        start: () => {
          signal?.removeEventListener('abort', onAbort)
          this.active++
          Promise.resolve()
            .then(task)
            .then(resolve, reject)
            .finally(() => {
              this.active--
              this.drain()
            })
        },
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(waiter)
      this.drain()
    })
  }

  private drain(): void {
    while (this.active < this.concurrency) {
      const other = this.waiting.findIndex((waiter) => waiter.owner !== this.lastOwner)
      const [next] = this.waiting.splice(other < 0 ? 0 : other, 1)
      if (!next) return
      this.lastOwner = next.owner
      next.start()
    }
  }
}
