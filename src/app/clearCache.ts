import { CACHE_STORES, clearCache } from '../data/cache.ts'

/**
 * Removes everything Unwrapped keeps in the browser: the IndexedDB cache created by `src/data/cache.ts` (API
 * responses, saved public and Boost results, repository reports) plus the data layer's in-memory fallback
 * (via its `clearCache()`). Resolves `true` when an IndexedDB cache was found and emptied.
 */
const DB_NAME = 'github-wrapped'
const STORES: readonly string[] = CACHE_STORES

export async function clearCachedData(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<boolean> {
  const cleared = await clearIndexedDb(factory)
  await clearCache()
  return cleared
}

async function clearIndexedDb(factory: IDBFactory | undefined): Promise<boolean> {
  if (!factory) return false
  const db = await new Promise<IDBDatabase | null>((resolve) => {
    const request = factory.open(DB_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
  if (!db) return false
  const present = STORES.filter((name) => db.objectStoreNames.contains(name))
  if (present.length === 0) {
    // Opening an unknown database creates an empty one; remove it so the data layer can still create its stores.
    db.close()
    factory.deleteDatabase(DB_NAME)
    return false
  }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(present, 'readwrite')
      for (const name of present) tx.objectStore(name).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  } finally {
    db.close()
  }
}
