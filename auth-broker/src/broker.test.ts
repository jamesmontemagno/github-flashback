import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exchangeCode, readConfig, revokeToken, type BrokerRequest, type Fetch } from './broker.js'
import { incrementActivity, readActivityStats, type ActivityCounts, type ActivityKind, type ActivityStatsStore } from './activityStats.js'
import { ShardedActivityStatsStore, SHARD_COUNT, shardPartition, type CounterTable } from './activityStatsStore.js'
import { admitShareRoute, deleteShare, PUBLIC_CACHE_CONTROL, readShare, writeShare, type PublicSnapshot, type PublicSnapshotV1, type PublicSnapshotV2, type ShareStore } from './shares.js'
import { decodeSnapshot, encodeSnapshot } from './shareStore.js'

const ORIGIN = 'https://jamesmontemagno.github.io'
const REDIRECT = 'https://jamesmontemagno.github.io/wrapped/'
const config = readConfig({
  GITHUB_CLIENT_ID: 'Iv23liClient',
  GITHUB_CLIENT_SECRET: 'shh-secret',
  ALLOWED_ORIGINS: `${ORIGIN}, http://localhost:5173`,
  ALLOWED_REDIRECT_URIS: REDIRECT,
})
const VERIFIER = 'a'.repeat(43)

const post = (payload: unknown, overrides: Partial<BrokerRequest> = {}): BrokerRequest => ({
  method: 'POST',
  origin: ORIGIN,
  contentType: 'application/json',
  body: JSON.stringify(payload),
  ...overrides,
})

function fakeFetch(status: number, payload: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetcher: Fetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(payload === undefined ? null : JSON.stringify(payload), { status })
  }
  return { fetcher, calls }
}

const neverFetch: Fetch = async () => {
  throw new Error('should not reach GitHub')
}

const publicSnapshot: PublicSnapshotV1 = {
  schemaVersion: 1,
  username: 'monalisa',
  year: 2025,
  generatedAt: '2025-12-01T00:00:00.000Z',
  displayName: 'Mona Lisa',
  avatarUrl: 'https://avatars.githubusercontent.com/u/1',
  totals: {
    contributions: 100,
    commits: 60,
    pullRequests: 20,
    issuesOpened: 5,
    activeDays: 40,
    longestStreakDays: 8,
  },
  languages: [{ name: 'TypeScript', share: 0.8, color: '#3178c6' }],
  archetype: { title: 'The Builder', tagline: 'Steady and curious.' },
}

function memoryStore() {
  const rows = new Map<string, PublicSnapshot>()
  const store: ShareStore = {
    get: async (username, year) => rows.get(`${username.toLowerCase()}:${year}`) ?? null,
    put: async (username, year, snapshot) => {
      const key = `${username.toLowerCase()}:${year}`
      const created = !rows.has(key)
      rows.set(key, snapshot)
      return created
    },
    delete: async (username, year) => {
      rows.delete(`${username.toLowerCase()}:${year}`)
    },
  }

  return { store, rows }
}

const authenticatedFetch: Fetch = async () => new Response(JSON.stringify({ login: 'monalisa' }), { status: 200 })

const shareRequest = (
  overrides: Partial<BrokerRequest> & {
    authorization?: string | null
    username?: string
    year?: string
  } = {},
) => ({
  method: 'POST',
  origin: ORIGIN,
  contentType: 'application/json',
  body: JSON.stringify(publicSnapshot),
  authorization: 'Bearer ghu_abcdefghijklmnopqrstuvwxyz',
  username: 'monalisa',
  year: '2025',
  ...overrides,
})

test('activity counters are public to read, authenticated to increment, and reject shared writes', async () => {
  const counts: ActivityCounts = { wrapped: 0, compare: 0, repo: 0, shared: 0 }
  const store: ActivityStatsStore = {
    get: async () => ({ ...counts }),
    increment: async (kind: ActivityKind) => ++counts[kind],
  }
  const request = {
    method: 'POST',
    origin: ORIGIN,
    contentType: 'application/json',
    body: '',
    authorization: 'Bearer ghu_abcdefghijklmnopqrstuvwxyz',
    kind: 'wrapped',
  }
  const read = await readActivityStats({ method: 'GET', origin: ORIGIN }, config, store)
  assert.equal(read.status, 200)
  assert.deepEqual(JSON.parse(read.body!), counts)
  assert.equal(read.headers['Cache-Control'], PUBLIC_CACHE_CONTROL)
  const failedRead = await readActivityStats({ method: 'GET', origin: ORIGIN }, config, {
    ...store,
    get: async () => {
      throw new Error('down')
    },
  })
  assert.equal(failedRead.status, 503)
  assert.equal(failedRead.headers['Cache-Control'], 'no-store')
  assert.equal((await readActivityStats({ method: 'GET', origin: null }, config, store)).status, 200)
  assert.equal((await readActivityStats({ method: 'GET', origin: 'https://other.example' }, config, store)).status, 200)
  assert.equal((await readActivityStats({ method: 'OPTIONS', origin: 'https://other.example' }, config, store)).status, 403)
  assert.equal((await readActivityStats({ method: 'POST', origin: null }, config, store)).status, 405)
  assert.equal((await incrementActivity({ ...request, authorization: null }, config, neverFetch, store)).status, 401)
  assert.equal((await incrementActivity({ ...request, kind: 'shared' }, config, neverFetch, store)).status, 404)
  assert.equal((await incrementActivity({ ...request, body: '{}' }, config, neverFetch, store)).status, 400)
  assert.equal((await incrementActivity(request, config, authenticatedFetch, store)).status, 200)
  assert.equal(counts.wrapped, 1)
  assert.equal((await incrementActivity({ ...request, origin: 'https://evil.example' }, config, neverFetch, store)).status, 403)
})

function memoryCounterTable() {
  const rows = new Map<string, { partitionKey: string; rowKey: string; count: number; etag: string }>()
  let version = 0
  const notFound = () => Object.assign(new Error('not found'), { statusCode: 404 })
  const conflictsOn = new Set<string>()
  const table: CounterTable = {
    createTable: async () => undefined,
    getEntity: async <T extends object>(partitionKey: string, rowKey: string) => {
      const row = rows.get(`${partitionKey}|${rowKey}`)
      if (!row) throw notFound()
      return { ...row } as unknown as T & { etag: string }
    },
    createEntity: async (entity) => {
      const row = entity as unknown as { partitionKey: string; rowKey: string; count: number }
      const key = `${row.partitionKey}|${row.rowKey}`
      if (rows.has(key)) throw Object.assign(new Error('exists'), { statusCode: 409 })
      rows.set(key, { ...row, etag: String(++version) })
    },
    updateEntity: async (entity, _mode, { etag }) => {
      const row = entity as unknown as { partitionKey: string; rowKey: string; count: number }
      const key = `${row.partitionKey}|${row.rowKey}`
      if (conflictsOn.delete(row.partitionKey) || rows.get(key)?.etag !== etag) {
        throw Object.assign(new Error('precondition'), { statusCode: 412 })
      }
      rows.set(key, { ...row, etag: String(++version) })
    },
    listEntities: <T extends object>() =>
      (async function* () {
        for (const row of rows.values()) yield row as unknown as T
      })(),
  }
  return { table, rows, conflictsOn }
}

test('sharded counters sum every shard plus legacy rows and retry conflicts on another shard', async () => {
  const { table, rows, conflictsOn } = memoryCounterTable()
  rows.set('counters|wrapped', { partitionKey: 'counters', rowKey: 'wrapped', count: 40, etag: 'legacy' })
  rows.set('shard-03|wrapped', { partitionKey: 'shard-03', rowKey: 'wrapped', count: 2, etag: 'x' })
  rows.set('shard-03|not-a-kind', { partitionKey: 'shard-03', rowKey: 'not-a-kind', count: 99, etag: 'y' })
  const picks = [3 / SHARD_COUNT, 5 / SHARD_COUNT, 3 / SHARD_COUNT]
  let clock = 0
  const store = new ShardedActivityStatsStore(table, () => picks.shift() ?? 0, () => clock)

  assert.deepEqual(await store.get(), { wrapped: 42, compare: 0, repo: 0, shared: 0 })

  conflictsOn.add(shardPartition(3))
  assert.equal(await store.increment('wrapped'), 43)
  assert.equal(rows.get('shard-03|wrapped')!.count, 2)
  assert.equal(rows.get('shard-05|wrapped')!.count, 1)

  assert.equal(await store.increment('wrapped'), 44)
  assert.equal(rows.get('shard-03|wrapped')!.count, 3)

  rows.set('shard-07|compare', { partitionKey: 'shard-07', rowKey: 'compare', count: 5, etag: 'z' })
  assert.equal((await store.get()).compare, 0, 'totals are cached per instance')
  clock = 10_000
  assert.deepEqual(await store.get(), { wrapped: 44, compare: 5, repo: 0, shared: 0 })
})

test('public share reads are edge-cacheable but misses are not', async () => {
  const { store } = memoryStore()
  const stats: ActivityStatsStore = { get: async () => ({ wrapped: 0, compare: 0, repo: 0, shared: 0 }), increment: async () => 1 }
  const read = () => readShare({ ...shareRequest({ method: 'GET', body: '' }), authorization: null }, config, store)
  const missing = await read()
  assert.equal(missing.status, 404)
  assert.equal(missing.headers['Cache-Control'], 'no-store')
  await writeShare(shareRequest(), config, authenticatedFetch, store, stats)
  const found = await read()
  assert.equal(found.status, 200)
  assert.equal(found.headers['Cache-Control'], PUBLIC_CACHE_CONTROL)
})

test('publishing increments shared only when a new account/year row is created', async () => {
  const { store } = memoryStore()
  let shared = 0
  const stats: ActivityStatsStore = {
    get: async () => ({ wrapped: 0, compare: 0, repo: 0, shared }),
    increment: async () => ++shared,
  }
  const request = shareRequest()
  assert.equal((await writeShare(request, config, authenticatedFetch, store, stats)).status, 200)
  assert.equal(shared, 1)
  assert.equal((await writeShare(request, config, authenticatedFetch, store, stats)).status, 200)
  assert.equal(shared, 1)
  await deleteShare({ ...request, method: 'DELETE' }, config, authenticatedFetch, store)
  assert.equal((await writeShare(request, config, authenticatedFetch, store, stats)).status, 200)
  assert.equal(shared, 2)
})

test('a failed aggregate counter update does not fail a successfully published share', async () => {
  const { store } = memoryStore()
  const stats: ActivityStatsStore = {
    get: async () => ({ wrapped: 0, compare: 0, repo: 0, shared: 0 }),
    increment: async () => {
      throw new Error('storage unavailable')
    },
  }
  const response = await writeShare(shareRequest(), config, authenticatedFetch, store, stats)
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(response.body!), { ok: true, created: true })
})

test('readConfig rejects missing settings and unresolved Key Vault references', () => {
  assert.equal(readConfig({}), null)
  assert.equal(
    readConfig({
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: '@Microsoft.KeyVault(SecretUri=https://kv/secrets/x)',
      ALLOWED_ORIGINS: ORIGIN,
      ALLOWED_REDIRECT_URIS: REDIRECT,
    }),
    null,
  )
  assert.deepEqual([...config!.allowedOrigins], [ORIGIN, 'http://localhost:5173'])
})

test('unconfigured broker answers 503', async () => {
  const response = await exchangeCode(post({}), null, neverFetch)
  assert.equal(response.status, 503)
})

test('unknown origins get 403 before any GitHub call', async () => {
  const response = await exchangeCode(post({}, { origin: 'https://evil.example' }), config, neverFetch)
  assert.equal(response.status, 403)
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined)
})

test('preflight from an allowed origin answers 204, leaving CORS headers to the platform', async () => {
  const response = await exchangeCode(post({}, { method: 'OPTIONS', body: '' }), config, neverFetch)
  assert.equal(response.status, 204)
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined)
  assert.equal(response.headers.Vary, 'Origin')
})

test('rejects bad content type, oversized, and malformed bodies', async () => {
  assert.equal((await exchangeCode(post({}, { contentType: 'text/plain' }), config, neverFetch)).status, 415)
  assert.equal((await exchangeCode(post({}, { body: 'x'.repeat(5000) }), config, neverFetch)).status, 413)
  assert.equal((await exchangeCode(post({}, { body: '{nope' }), config, neverFetch)).status, 400)
  assert.equal((await exchangeCode(post({}, { body: '[]' }), config, neverFetch)).status, 400)
})

test('requires a valid code, PKCE verifier, and allow-listed redirect', async () => {
  const base = {
    code: 'abc123def456',
    code_verifier: VERIFIER,
    redirect_uri: REDIRECT,
  }
  const check = async (payload: object, error: string) => {
    const response = await exchangeCode(post(payload), config, neverFetch)
    assert.equal(response.status, 400)
    assert.equal(JSON.parse(response.body!).error, error)
  }
  await check({ ...base, code: 'bad code!' }, 'invalid_code')
  await check({ ...base, code_verifier: undefined }, 'invalid_code_verifier')
  await check({ ...base, code_verifier: 'short' }, 'invalid_code_verifier')
  await check({ ...base, redirect_uri: 'https://evil.example/' }, 'redirect_uri_not_allowed')
})

test('exchanges the code and returns only the access token fields', async () => {
  const { fetcher, calls } = fakeFetch(200, {
    access_token: 'ghu_token',
    token_type: 'bearer',
    expires_in: 28800,
    refresh_token: 'ghr_refresh',
    refresh_token_expires_in: 15897600,
    scope: '',
  })
  const response = await exchangeCode(
    post({
      code: 'abc123def456',
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT,
    }),
    config,
    fetcher,
  )
  assert.equal(response.status, 200)
  assert.equal(response.headers['Cache-Control'], 'no-store')
  assert.deepEqual(JSON.parse(response.body!), {
    access_token: 'ghu_token',
    token_type: 'bearer',
    expires_in: 28800,
  })
  const sent = new URLSearchParams(String(calls[0].init.body))
  assert.equal(calls[0].url, 'https://github.com/login/oauth/access_token')
  assert.equal(sent.get('client_secret'), 'shh-secret')
  assert.equal(sent.get('code_verifier'), VERIFIER)
  assert.equal(sent.get('redirect_uri'), REDIRECT)
})

test('passes GitHub exchange error codes through without descriptions', async () => {
  const { fetcher } = fakeFetch(200, {
    error: 'bad_verification_code',
    error_description: 'The code is wrong <b>',
  })
  const response = await exchangeCode(
    post({
      code: 'abc123def456',
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT,
    }),
    config,
    fetcher,
  )
  assert.equal(response.status, 400)
  assert.deepEqual(JSON.parse(response.body!), {
    error: 'bad_verification_code',
  })
})

test('reports GitHub outages as 502', async () => {
  const response = await exchangeCode(
    post({
      code: 'abc123def456',
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT,
    }),
    config,
    async () => {
      throw new Error('network down')
    },
  )
  assert.equal(response.status, 502)
})

test('revoke calls GitHub with app basic auth and treats 404 as done', async () => {
  const { fetcher, calls } = fakeFetch(404, undefined)
  const response = await revokeToken(post({ access_token: 'ghu_abcdefghijklmnopqrstuvwxyz' }), config, fetcher)
  assert.equal(response.status, 204)
  assert.equal(calls[0].url, 'https://api.github.com/applications/Iv23liClient/token')
  assert.equal(calls[0].init.method, 'DELETE')
  const auth = (calls[0].init.headers as Record<string, string>).Authorization
  assert.equal(auth, `Basic ${Buffer.from('Iv23liClient:shh-secret').toString('base64')}`)
})

test('revoke rejects malformed tokens before calling GitHub', async () => {
  const response = await revokeToken(post({ access_token: 'not a token' }), config, neverFetch)
  assert.equal(response.status, 400)
})

test('only an explicit true opens snapshot reads and mutations; turning the route off does not disable preflight', () => {
  for (const method of ['GET', 'POST', 'DELETE']) {
    const request = { method, origin: ORIGIN }
    for (const off of [undefined, 'false', '1']) {
      const result = admitShareRoute(request, config, off)
      assert.equal(result?.status, 404)
      assert.equal(result.headers['Cache-Control'], 'no-store')
      assert.deepEqual(JSON.parse(result.body!), { error: 'public_sharing_disabled' })
    }
    assert.equal(admitShareRoute(request, config, 'true'), null)
  }
  assert.equal(admitShareRoute({ method: 'OPTIONS', origin: ORIGIN }, config, undefined)?.status, 204)
  assert.equal(admitShareRoute({ method: 'OPTIONS', origin: 'https://other.example' }, config, undefined)?.status, 403)
})

test('public shares are readable without GitHub authentication and disappear when unpublished', async () => {
  const { store } = memoryStore()
  await store.put('monalisa', 2025, publicSnapshot)
  const request = {
    ...shareRequest(),
    method: 'GET',
    authorization: null,
    body: '',
  }
  const read = await readShare(request, config, store)
  assert.equal(read.status, 200)
  assert.deepEqual(JSON.parse(read.body!), publicSnapshot)
  await store.delete('monalisa', 2025)
  assert.equal((await readShare(request, config, store)).status, 404)
})

test('publish verifies the GitHub identity and replaces the owner/year snapshot', async () => {
  const { store, rows } = memoryStore()
  const response = await writeShare(shareRequest(), config, authenticatedFetch, store)
  assert.equal(response.status, 200)
  assert.equal((rows.get('monalisa:2025') as PublicSnapshotV1 | undefined)?.totals.commits, 60)
  assert.equal(JSON.parse(response.body!).ok, true)
})

test('rejects unauthenticated writes, non-owner writes, and non-public payload fields', async () => {
  const { store } = memoryStore()
  assert.equal((await writeShare(shareRequest({ authorization: null }), config, authenticatedFetch, store)).status, 401)
  const wrongOwner = await writeShare(shareRequest({ username: 'octocat' }), config, authenticatedFetch, store)
  assert.equal(wrongOwner.status, 400)
  const privatePayload = {
    ...publicSnapshot,
    totals: { ...publicSnapshot.totals, privateContributions: 12 },
  }
  assert.equal((await writeShare(shareRequest({ body: JSON.stringify(privatePayload) }), config, authenticatedFetch, store)).status, 400)
  const mismatchedIdentity = await writeShare(
    shareRequest({
      username: 'octocat',
      body: JSON.stringify({ ...publicSnapshot, username: 'octocat' }),
    }),
    config,
    authenticatedFetch,
    store,
  )
  assert.equal(mismatchedIdentity.status, 403)
})

test('unpublish is restricted to the authenticated owner', async () => {
  const { store, rows } = memoryStore()
  await store.put('monalisa', 2025, publicSnapshot)
  const request = { ...shareRequest(), method: 'DELETE', body: '' }
  assert.equal((await deleteShare({ ...request, authorization: null }, config, authenticatedFetch, store)).status, 401)
  assert.equal((await deleteShare(request, config, authenticatedFetch, store)).status, 204)
  assert.equal(rows.size, 0)
})

const v2Snapshot = (): PublicSnapshotV2 => ({
  schemaVersion: 2,
  username: 'monalisa',
  year: 2025,
  generatedAt: '2025-12-01T00:00:00.000Z',
  stats: {
    schemaVersion: 1,
    username: 'monalisa',
    year: 2025,
    mode: 'public',
    boost: null,
    notes: [],
    profile: { login: 'monalisa', avatarUrl: 'https://avatars.githubusercontent.com/u/1', htmlUrl: 'https://github.com/monalisa' },
    totals: { commits: 60 },
    calendar: { days: [{ date: '2025-01-01', count: 3 }] },
    languages: [{ name: 'TypeScript' }],
    archetype: { title: 'The Builder' },
    copilot: { premium: null },
    topRepos: [{ name: 'feat: ship it', url: 'https://github.com/monalisa/app' }],
  },
})

test('accepts full public-only stats so the shared page can play the whole video', async () => {
  const { store, rows } = memoryStore()
  const response = await writeShare(shareRequest({ body: JSON.stringify(v2Snapshot()) }), config, authenticatedFetch, store)
  assert.equal(response.status, 200)
  assert.equal((rows.get('monalisa:2025') as PublicSnapshotV2).stats.username, 'monalisa')
})

test('rejects full snapshots with private data, foreign links, or another owner', async () => {
  const { store } = memoryStore()
  const base = v2Snapshot()
  const bad: unknown[] = [
    { ...base, stats: { ...base.stats, mode: 'boost' } },
    { ...base, stats: { ...base.stats, boost: { includesPrivate: true } } },
    { ...base, stats: { ...base.stats, localCopilot: {} } },
    { ...base, stats: { ...base.stats, copilot: { premium: { totalRequests: 1 } } } },
    { ...base, stats: { ...base.stats, profile: { ...(base.stats.profile as object), htmlUrl: 'javascript:alert(1)' } } },
    { ...base, stats: { ...base.stats, username: 'octocat' } },
    { ...base, extra: true },
  ]
  for (const payload of bad) {
    const response = await writeShare(shareRequest({ body: JSON.stringify(payload) }), config, neverFetch, store)
    assert.equal(response.status, 400, JSON.stringify(payload).slice(0, 120))
  }
})

test('stores snapshots gzipped and still reads earlier plain rows', () => {
  const snapshot: PublicSnapshot = v2Snapshot()
  const encoded = encodeSnapshot(snapshot)
  assert.ok(encoded.startsWith('gz:'))
  assert.deepEqual(decodeSnapshot(encoded), snapshot)
  assert.deepEqual(decodeSnapshot(JSON.stringify(publicSnapshot)), publicSnapshot)
})
