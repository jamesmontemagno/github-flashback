import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity'
import { TableClient } from '@azure/data-tables'
import { ACTIVITY_KINDS, type ActivityCounts, type ActivityKind, type ActivityStatsStore } from './activityStats.js'

const TABLE = 'wrappedstats'
/**
 * Each counter is split across SHARD_COUNT rows in separate partitions, so concurrent increments rarely touch the
 * same entity (one hot row serialises every write behind an ETag retry loop). Rows written before sharding live in
 * the `counters` partition and are still added to the totals.
 */
export const SHARD_COUNT = 16
const MAX_INCREMENT_ATTEMPTS = 10
/** Per-instance cache of the summed totals; the edge caches GET /api/stats as well. */
const TOTALS_TTL_MS = 10_000

interface CounterEntity {
  partitionKey: string
  rowKey: string
  count: number
  etag?: string
}

/** The subset of `TableClient` the store uses, so tests can supply an in-memory table. */
export interface CounterTable {
  createTable(): Promise<unknown>
  getEntity<T extends object>(partitionKey: string, rowKey: string): Promise<T & { etag: string }>
  createEntity<T extends object>(entity: T): Promise<unknown>
  updateEntity<T extends object>(entity: T, mode: 'Replace', options: { etag: string }): Promise<unknown>
  listEntities<T extends object>(): AsyncIterable<T>
}

function statusCode(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode
    : undefined
}

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

const isKind = (value: string): value is ActivityKind => (ACTIVITY_KINDS as readonly string[]).includes(value)
export const shardPartition = (shard: number): string => `shard-${String(shard).padStart(2, '0')}`

export class ShardedActivityStatsStore implements ActivityStatsStore {
  private ready: Promise<void> | null = null
  private totals: { counts: ActivityCounts; at: number } | null = null
  private loading: Promise<ActivityCounts> | null = null

  constructor(
    private readonly table: CounterTable,
    private readonly random: () => number = Math.random,
    private readonly now: () => number = Date.now,
  ) {}

  private ensureTable(): Promise<void> {
    this.ready ??= this.table.createTable().then(
      () => undefined,
      (error: unknown) => {
        if (statusCode(error) === 409) return
        this.ready = null
        throw error
      },
    )
    return this.ready
  }

  private async load(): Promise<ActivityCounts> {
    await this.ensureTable()
    const counts: ActivityCounts = { wrapped: 0, compare: 0, repo: 0, shared: 0 }
    // The table only holds counter rows (at most SHARD_COUNT + 1 per kind), so a full scan stays tiny.
    for await (const entity of this.table.listEntities<CounterEntity>()) {
      if (!isKind(entity.rowKey)) continue
      if (!isCounter(entity.count)) throw new Error('invalid_activity_counter')
      counts[entity.rowKey] += entity.count
    }
    this.totals = { counts, at: this.now() }
    return counts
  }

  async get(): Promise<ActivityCounts> {
    if (this.totals && this.now() - this.totals.at < TOTALS_TTL_MS) return { ...this.totals.counts }
    this.loading ??= this.load().finally(() => {
      this.loading = null
    })
    return { ...(await this.loading) }
  }

  private async incrementShard(partitionKey: string, kind: ActivityKind): Promise<boolean> {
    try {
      const current = await this.table.getEntity<CounterEntity>(partitionKey, kind)
      if (!isCounter(current.count) || current.count === Number.MAX_SAFE_INTEGER) throw new Error('invalid_activity_counter')
      await this.table.updateEntity({ partitionKey, rowKey: kind, count: current.count + 1 }, 'Replace', { etag: current.etag })
      return true
    } catch (error) {
      const status = statusCode(error)
      if (status === 404) {
        try {
          await this.table.createEntity<CounterEntity>({ partitionKey, rowKey: kind, count: 1 })
          return true
        } catch (createError) {
          if (statusCode(createError) === 409) return false
          throw createError
        }
      }
      if (status === 409 || status === 412) return false
      throw error
    }
  }

  /** Returns the new total for `kind` (exact on a cache refresh, otherwise this instance's best estimate). */
  async increment(kind: ActivityKind): Promise<number> {
    await this.ensureTable()
    let done = false
    for (let attempt = 0; attempt < MAX_INCREMENT_ATTEMPTS && !done; attempt++) {
      // A different random shard on each retry spreads contention instead of re-queuing on the same row.
      const shard = Math.min(SHARD_COUNT - 1, Math.floor(this.random() * SHARD_COUNT))
      done = await this.incrementShard(shardPartition(shard), kind)
    }
    if (!done) throw new Error('activity_counter_conflict_limit')
    if (this.totals && this.now() - this.totals.at < TOTALS_TTL_MS) {
      this.totals.counts[kind] += 1
      return this.totals.counts[kind]
    }
    return (await this.get())[kind]
  }
}

export function tableFromEnv(env: Record<string, string | undefined>): TableClient {
  const connectionString = env.TABLE_CONNECTION_STRING?.trim()
  const endpoint = env.TABLE_ENDPOINT?.trim()
  if (connectionString) return TableClient.fromConnectionString(connectionString, TABLE)
  if (!endpoint) throw new Error('TABLE_ENDPOINT must be configured')
  const credential = env.TABLE_CLIENT_ID?.trim() ? new ManagedIdentityCredential(env.TABLE_CLIENT_ID.trim()) : new DefaultAzureCredential()
  return new TableClient(endpoint, TABLE, credential)
}

export class AzureTableActivityStatsStore extends ShardedActivityStatsStore {
  constructor(env: Record<string, string | undefined>) {
    super(tableFromEnv(env) as unknown as CounterTable)
  }
}
