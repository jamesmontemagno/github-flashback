import type { BrokerConfig, BrokerRequest, BrokerResponse, Fetch } from './broker.js'
import { admitted, authenticatedLogin, PUBLIC_CACHE_CONTROL } from './shares.js'

export const ACTIVITY_KINDS = ['wrapped', 'compare', 'repo', 'shared'] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export interface ActivityCounts {
  wrapped: number
  compare: number
  repo: number
  shared: number
}

export interface ActivityStatsStore {
  get(): Promise<ActivityCounts>
  increment(kind: ActivityKind): Promise<number>
}

export interface ActivityRequest extends BrokerRequest {
  authorization: string | null
  kind: string
}

const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
}

const publicCacheHeaders = { 'Content-Type': 'application/json', 'Cache-Control': PUBLIC_CACHE_CONTROL, 'X-Content-Type-Options': 'nosniff' }

const json = (status: number, body: unknown): BrokerResponse => ({
  status,
  headers,
  body: JSON.stringify(body),
})

const failure = (status: number, error: string): BrokerResponse => json(status, { error })
const isKind = (kind: string): kind is ActivityKind => (ACTIVITY_KINDS as readonly string[]).includes(kind)

export async function readActivityStats(
  request: Pick<ActivityRequest, 'method' | 'origin'>,
  config: BrokerConfig | null,
  store: ActivityStatsStore,
): Promise<BrokerResponse> {
  // Aggregate counts are public: any client, with or without an Origin, may read them.
  if (!config) return failure(503, 'not_configured')
  if (request.method === 'OPTIONS') return admitted(request, config, ['GET']) ?? failure(405, 'method_not_allowed')
  if (request.method !== 'GET') return failure(405, 'method_not_allowed')
  try {
    return { ...json(200, await store.get()), headers: publicCacheHeaders }
  } catch {
    return failure(503, 'storage_unavailable')
  }
}

export async function incrementActivity(
  request: ActivityRequest,
  config: BrokerConfig | null,
  fetcher: Fetch,
  store: ActivityStatsStore,
): Promise<BrokerResponse> {
  const rejected = admitted(request, config, ['POST'])
  if (rejected) return rejected
  if (!isKind(request.kind) || request.kind === 'shared') return failure(404, 'not_found')
  if (request.body !== '') return failure(400, 'unexpected_body')
  const authenticated = await authenticatedLogin(request, fetcher)
  if ('error' in authenticated) return authenticated.error
  try {
    return json(200, { count: await store.increment(request.kind) })
  } catch {
    return failure(503, 'storage_unavailable')
  }
}
