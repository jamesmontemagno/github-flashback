import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity'
import { TableClient } from '@azure/data-tables'
import type { ActivityCounts, ActivityKind, ActivityStatsStore } from './activityStats.js'

const TABLE = 'wrappedstats'
const PARTITION = 'counters'
const MAX_INCREMENT_ATTEMPTS = 10

interface CounterEntity {
  partitionKey: string
  rowKey: ActivityKind
  count: number
  etag?: string
}

function statusCode(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode
    : undefined
}

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export class AzureTableActivityStatsStore implements ActivityStatsStore {
  private readonly table: TableClient
  private ready: Promise<void> | null = null

  constructor(env: Record<string, string | undefined>) {
    const connectionString = env.TABLE_CONNECTION_STRING?.trim()
    const endpoint = env.TABLE_ENDPOINT?.trim()
    if (connectionString) this.table = TableClient.fromConnectionString(connectionString, TABLE)
    else if (endpoint) {
      const credential = env.TABLE_CLIENT_ID?.trim()
        ? new ManagedIdentityCredential(env.TABLE_CLIENT_ID.trim())
        : new DefaultAzureCredential()
      this.table = new TableClient(endpoint, TABLE, credential)
    } else throw new Error('TABLE_ENDPOINT must be configured')
  }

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

  private async getCount(kind: ActivityKind): Promise<number> {
    try {
      const entity = await this.table.getEntity<CounterEntity>(PARTITION, kind)
      if (!isCounter(entity.count)) throw new Error('invalid_activity_counter')
      return entity.count
    } catch (error) {
      if (statusCode(error) === 404) return 0
      throw error
    }
  }

  async get(): Promise<ActivityCounts> {
    await this.ensureTable()
    const [wrapped, compare, repo, shared] = await Promise.all([
      this.getCount('wrapped'),
      this.getCount('compare'),
      this.getCount('repo'),
      this.getCount('shared'),
    ])
    return { wrapped, compare, repo, shared }
  }

  async increment(kind: ActivityKind): Promise<number> {
    await this.ensureTable()
    for (let attempt = 0; attempt < MAX_INCREMENT_ATTEMPTS; attempt++) {
      try {
        const current = await this.table.getEntity<CounterEntity>(PARTITION, kind)
        if (!isCounter(current.count) || current.count === Number.MAX_SAFE_INTEGER) throw new Error('invalid_activity_counter')
        const count = current.count + 1
        await this.table.updateEntity(
          { partitionKey: PARTITION, rowKey: kind, count },
          'Replace',
          { etag: current.etag },
        )
        return count
      } catch (error) {
        const status = statusCode(error)
        if (status === 404) {
          try {
            await this.table.createEntity<CounterEntity>({ partitionKey: PARTITION, rowKey: kind, count: 1 })
            return 1
          } catch (createError) {
            if (statusCode(createError) === 409) continue
            throw createError
          }
        }
        if (status === 409 || status === 412) continue
        throw error
      }
    }
    throw new Error('activity_counter_conflict_limit')
  }
}
