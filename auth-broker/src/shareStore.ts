import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity'
import { TableClient } from '@azure/data-tables'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { PublicSnapshot, ShareStore } from './shares.js'

const TABLE = 'wrappedshares'
const GZIP = 'gz:'
/** Table string properties hold at most 32K UTF-16 characters, so snapshots are stored gzipped. */
const MAX_STORED_CHARS = 32_000

function statusCode(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
    ? error.statusCode
    : undefined
}

export function encodeSnapshot(snapshot: PublicSnapshot): string {
  const encoded = GZIP + gzipSync(JSON.stringify(snapshot)).toString('base64')
  if (encoded.length > MAX_STORED_CHARS) throw new Error('snapshot_too_large')
  return encoded
}

export function decodeSnapshot(stored: string): PublicSnapshot {
  const text = stored.startsWith(GZIP) ? gunzipSync(Buffer.from(stored.slice(GZIP.length), 'base64')).toString('utf8') : stored
  return JSON.parse(text) as PublicSnapshot
}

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
      return decodeSnapshot(entity.snapshot)
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) return null
      throw error
    }
  }

  async put(username: string, year: number, snapshot: PublicSnapshot): Promise<boolean> {
    await this.ensureTable()
    const entity = {
      partitionKey: username.toLowerCase(),
      rowKey: String(year),
      snapshot: encodeSnapshot(snapshot),
    }
    try {
      await this.table.createEntity<ShareEntity>(entity)
      return true
    } catch (error) {
      if (statusCode(error) !== 409) throw error
      await this.table.upsertEntity<ShareEntity>(entity, 'Replace')
      return false
    }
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
