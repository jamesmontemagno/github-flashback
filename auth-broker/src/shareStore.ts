import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity'
import { TableClient } from '@azure/data-tables'
import type { PublicSnapshot, ShareStore } from './shares.js'

const TABLE = 'wrappedshares'

interface ShareEntity {
  partitionKey: string
  rowKey: string
  snapshot: string
}

export class AzureTableShareStore implements ShareStore {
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
        if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 409) return
        this.ready = null
        throw error
      },
    )
    return this.ready
  }

  async get(username: string, year: number): Promise<PublicSnapshot | null> {
    await this.ensureTable()
    try {
      const entity = await this.table.getEntity<ShareEntity>(username.toLowerCase(), String(year))
      return JSON.parse(entity.snapshot) as PublicSnapshot
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) return null
      throw error
    }
  }

  async put(username: string, year: number, snapshot: PublicSnapshot): Promise<void> {
    await this.ensureTable()
    await this.table.upsertEntity<ShareEntity>(
      {
        partitionKey: username.toLowerCase(),
        rowKey: String(year),
        snapshot: JSON.stringify(snapshot),
      },
      'Replace',
    )
  }

  async delete(username: string, year: number): Promise<void> {
    await this.ensureTable()
    try {
      await this.table.deleteEntity(username.toLowerCase(), String(year))
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) return
      throw error
    }
  }
}
