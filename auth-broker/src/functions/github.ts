import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions'
import { exchangeCode, readConfig, revokeToken, type BrokerRequest, type BrokerResponse } from '../broker.js'
import { AzureTableShareStore } from '../shareStore.js'
import { deleteShare, MAX_SNAPSHOT_BYTES, readShare, writeShare } from '../shares.js'

async function boundedBody(request: HttpRequest, limit: number): Promise<string> {
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) return 'x'.repeat(limit + 1)
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return 'x'.repeat(limit + 1)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

async function toBrokerRequest(request: HttpRequest, bodyLimit = 4096): Promise<BrokerRequest> {
  return {
    method: request.method.toUpperCase(),
    origin: request.headers.get('origin'),
    contentType: request.headers.get('content-type'),
    body: request.method.toUpperCase() === 'POST' ? await boundedBody(request, bodyLimit) : '',
  }
}

const toResponse = (response: BrokerResponse): HttpResponseInit => ({
  status: response.status,
  headers: response.headers,
  body: response.body,
})

let store: AzureTableShareStore | null = null
function shareStore(): AzureTableShareStore {
  store ??= new AzureTableShareStore(process.env)
  return store
}

async function toShareRequest(request: HttpRequest) {
  // Full-video snapshots are tens of KB; reading less would truncate them into invalid JSON.
  const broker = await toBrokerRequest(request, MAX_SNAPSHOT_BYTES)
  return {
    ...broker,
    authorization: request.headers.get('authorization'),
    username: request.params.username ?? '',
    year: request.params.year ?? '',
  }
}

app.http('githubToken', {
  route: 'github/token',
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (request) => toResponse(await exchangeCode(await toBrokerRequest(request), readConfig(process.env), fetch)),
})

app.http('githubRevoke', {
  route: 'github/revoke',
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (request) => toResponse(await revokeToken(await toBrokerRequest(request), readConfig(process.env), fetch)),
})

app.http('wrappedShare', {
  route: 'shares/{username}/{year}',
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    try {
      const shareRequest = await toShareRequest(request)
      const config = readConfig(process.env)
      const response =
        request.method.toUpperCase() === 'GET'
          ? await readShare(shareRequest, config, shareStore())
          : request.method.toUpperCase() === 'DELETE'
            ? await deleteShare(shareRequest, config, fetch, shareStore())
            : await writeShare(shareRequest, config, fetch, shareStore())
      return toResponse(response)
    } catch (error) {
      // e.g. TABLE_ENDPOINT missing: answer with a stable JSON error instead of an unhandled 500.
      context.error('wrappedShare failed', error instanceof Error ? error.message : 'unknown error')
      return { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'storage_unavailable' }) }
    }
  },
})
