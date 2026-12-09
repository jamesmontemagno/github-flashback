import { useSyncExternalStore } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { publishPublicShare } from './publicShareApi.ts'

/**
 * Publishing outlives the screen that started it: the video theater can be closed mid-publish and the share
 * panel picks up the progress and the result.
 */
export interface PublishJob {
  id: number
  kind: 'publish' | 'update'
  status: 'running' | 'done' | 'error'
  url: string | null
  error: string | null
}

const jobs = new Map<string, PublishJob>()
const runs = new Map<number, Promise<PublishJob>>()
const listeners = new Set<() => void>()
let nextId = 1
const keyOf = (username: string, year: number) => `${username.toLowerCase()}:${year}`

function set(key: string, job: PublishJob): void {
  jobs.set(key, job)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getPublishJob(username: string, year: number): PublishJob | null {
  return jobs.get(keyOf(username, year)) ?? null
}

/** Forget a finished job, e.g. after unpublishing, so no screen keeps showing its link. */
export function clearPublishJob(username: string, year: number): void {
  const key = keyOf(username, year)
  if (jobs.get(key)?.status === 'running') return
  if (jobs.delete(key)) listeners.forEach((listener) => listener())
}

/** Starts a publish, or joins the one already running for this account and year. Never rejects. */
export function startPublish(stats: WrappedStats, kind: 'publish' | 'update' = 'publish'): Promise<PublishJob> {
  const key = keyOf(stats.username, stats.year)
  const running = jobs.get(key)
  if (running?.status === 'running') return runs.get(running.id) ?? Promise.resolve(running)
  const id = nextId++
  set(key, { id, kind, status: 'running', url: null, error: null })
  const run = publishPublicShare(stats, false).then(
    (url): PublishJob =>
      url
        ? { id, kind, status: 'done', url, error: null }
        : { id, kind, status: 'error', url: null, error: 'Sign in with this GitHub account to publish.' },
    (error: unknown): PublishJob => ({
      id,
      kind,
      status: 'error',
      url: null,
      error: error instanceof Error ? error.message : 'Could not publish your Unwrapped.',
    }),
  )
  const settled = run.then((job) => {
    if (jobs.get(key)?.id === id) set(key, job)
    runs.delete(id)
    return job
  })
  runs.set(id, settled)
  return settled
}

export function usePublishJob(username: string, year: number): PublishJob | null {
  const get = () => getPublishJob(username, year)
  return useSyncExternalStore(subscribe, get, get)
}

/** Test hook. */
export function resetPublishJobsForTests(): void {
  jobs.clear()
  runs.clear()
}
