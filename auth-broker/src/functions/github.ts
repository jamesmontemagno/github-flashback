import { app, type HttpRequest, type HttpResponseInit } from '@azure/functions'
import { exchangeCode, readConfig, revokeToken, type BrokerRequest, type BrokerResponse } from '../broker.js'

async function toBrokerRequest(request: HttpRequest): Promise<BrokerRequest> {
  return {
    method: request.method.toUpperCase(),
    origin: request.headers.get('origin'),
    contentType: request.headers.get('content-type'),
    body: request.method.toUpperCase() === 'POST' ? await request.text() : '',
  }
}

const toResponse = (response: BrokerResponse): HttpResponseInit => ({
  status: response.status,
  headers: response.headers,
  body: response.body,
})

app.http('githubToken', {
  route: 'github/token',
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (request) =>
    toResponse(await exchangeCode(await toBrokerRequest(request), readConfig(process.env), fetch)),
})

app.http('githubRevoke', {
  route: 'github/revoke',
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  handler: async (request) =>
    toResponse(await revokeToken(await toBrokerRequest(request), readConfig(process.env), fetch)),
})
