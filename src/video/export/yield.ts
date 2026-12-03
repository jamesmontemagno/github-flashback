/** Resolves on a fresh macrotask without the 4 ms / background-tab clamping of setTimeout. */
let channel: MessageChannel | null = null
const waiting: Array<() => void> = []

export function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel === 'undefined') {
    return new Promise((resolve) => setTimeout(resolve, 0))
  }
  if (!channel) {
    channel = new MessageChannel()
    channel.port1.onmessage = () => {
      waiting.shift()?.()
    }
  }
  const port = channel.port2
  return new Promise((resolve) => {
    waiting.push(resolve)
    port.postMessage(null)
  })
}

/** Yields at most once per `budgetMs` of work so the UI keeps painting without a yield per frame. */
export function createYielder(budgetMs = 12): () => Promise<void> {
  let last = performance.now()
  return async () => {
    const now = performance.now()
    if (now - last < budgetMs) return
    await yieldToEventLoop()
    last = performance.now()
  }
}
