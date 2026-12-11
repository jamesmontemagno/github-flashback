// @vitest-environment node
/// <reference types="node" />
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  EXIT,
  SCHEMA,
  aggregateUsage,
  collectFromVsCode,
  createAccumulators,
  createSurfaceResolver,
  defaultVsCodeDirs,
  main,
  parseArgs,
  parseChatLog,
  privacyNotice,
  readAppSessionTypes,
  resolveDbPath,
  surfaceForClient,
} from '../../scripts/export-copilot-usage.mjs'
import type { SqliteConstructor, SqliteLike, SurfaceId } from '../../scripts/export-copilot-usage.mjs'
import { parseCopilotCliUsage } from './parse.ts'

// `node:sqlite` needs Node 22.13+. Where it is missing these tests skip instead of failing.
const specifier = 'node:sqlite'
const sqlite = (await import(/* @vite-ignore */ specifier).catch(() => null)) as { DatabaseSync?: SqliteConstructor; Database?: SqliteConstructor } | null
const Database = sqlite?.Database ?? sqlite?.DatabaseSync
const NOW = new Date('2026-12-31T12:00:00Z')

/** Words that must never reach the exported file. Every free-text column of the synthetic database carries one. */
const SENTINELS = [
  'SECRET_PROMPT_TEXT',
  'SECRET_RESPONSE_TEXT',
  'SECRET_SUMMARY',
  'SECRET_CWD',
  'SECRET_BRANCH',
  'SECRET_FILE_PATH',
  'SECRET_TOOL_NAME',
  'SECRET_AGENT_ID',
  'SECRET_TOKEN_DETAILS',
  'SECRET_ENDPOINT',
]

// Same tables and columns as the Copilot CLI session store, filled with invented rows.
const SCHEMA_SQL = `
CREATE TABLE sessions (id TEXT PRIMARY KEY, cwd TEXT, repository TEXT, host_type TEXT, branch TEXT, summary TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE turns (id INTEGER PRIMARY KEY, session_id TEXT, turn_index INTEGER, user_message TEXT, assistant_response TEXT, timestamp TEXT);
CREATE TABLE assistant_usage_events (
  id INTEGER PRIMARY KEY, session_id TEXT, turn_index INTEGER, agent_id TEXT, parent_tool_call_id TEXT, model TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, reasoning_tokens INTEGER,
  total_nano_aiu INTEGER, request_multiplier REAL, duration_ms INTEGER, time_to_first_token_ms INTEGER, inter_token_latency_ms INTEGER,
  initiator TEXT, api_endpoint TEXT, reasoning_effort TEXT, finish_reason TEXT, content_filter_triggered INTEGER, token_details_json TEXT,
  created_at TEXT, output_ttft_ms REAL, copilot_usage_model TEXT, event_id TEXT);
CREATE TABLE session_files (id INTEGER PRIMARY KEY, session_id TEXT, file_path TEXT, tool_name TEXT, turn_index INTEGER, first_seen_at TEXT);
`

type Row = Array<string | number | null>

function insert(db: SqliteLike, table: string, columns: string[], rows: Row[]) {
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
  for (const row of rows) (db.prepare(sql) as unknown as { run(...p: unknown[]): unknown }).run(...row)
}

function seed(db: SqliteLike) {
  db.exec(SCHEMA_SQL)
  insert(db, 'sessions', ['id', 'cwd', 'repository', 'branch', 'summary', 'created_at'], [
    ['s1', 'C:\\Users\\someone\\SECRET_CWD', 'octo/hello', 'SECRET_BRANCH', 'SECRET_SUMMARY one', '2025-03-03T10:00:00Z'],
    ['s2', '/home/someone/SECRET_CWD', 'octo/hello', 'SECRET_BRANCH', 'SECRET_SUMMARY two', '2025-03-04T22:30:00Z'],
    ['s3', '/home/someone/SECRET_CWD', 'octo/other', 'SECRET_BRANCH', 'SECRET_SUMMARY three', '2025-07-01T09:00:00Z'],
    ['s_old', '/x/SECRET_CWD', 'octo/old', 'SECRET_BRANCH', 'SECRET_SUMMARY old', '2024-12-31T23:59:00Z'],
    ['s_new', '/x/SECRET_CWD', 'octo/new', 'SECRET_BRANCH', 'SECRET_SUMMARY new', '2026-01-01T00:00:00Z'],
  ])
  insert(db, 'turns', ['session_id', 'turn_index', 'user_message', 'assistant_response', 'timestamp'], [
    ['s1', 0, 'SECRET_PROMPT_TEXT one', 'SECRET_RESPONSE_TEXT', '2025-03-03T10:00:00Z'],
    ['s1', 1, 'SECRET_PROMPT_TEXT two', null, '2025-03-03T10:20:00Z'],
    ['s2', 0, 'SECRET_PROMPT_TEXT three', 'SECRET_RESPONSE_TEXT', '2025-03-04T22:30:00Z'],
    ['s2', 1, 'SECRET_PROMPT_TEXT four', 'ok', '2025-03-04T22:40:00Z'],
    ['s2', 2, 'SECRET_PROMPT_TEXT five', 'ok', '2025-03-05T00:10:00Z'],
    ['s3', 0, 'SECRET_PROMPT_TEXT six', '', '2025-07-01T09:00:00Z'],
    ['s_old', 0, 'SECRET_PROMPT_TEXT old', 'ok', '2024-12-31T23:59:00Z'],
    ['s_new', 0, 'SECRET_PROMPT_TEXT new', 'ok', '2026-01-01T00:00:00Z'],
  ])
  const usage = [
    'session_id', 'turn_index', 'agent_id', 'parent_tool_call_id', 'model', 'input_tokens', 'output_tokens', 'cache_read_tokens',
    'cache_write_tokens', 'reasoning_tokens', 'request_multiplier', 'initiator', 'api_endpoint', 'token_details_json', 'created_at',
  ]
  const extra = ['SECRET_AGENT_ID', 'SECRET_ENDPOINT', 'SECRET_TOKEN_DETAILS']
  const event = (
    session: string, turn: number, parent: string | null, model: string,
    input: number, output: number, read: number, write: number, reasoning: number,
    multiplier: number, initiator: string, at: string,
  ): Row => [session, turn, extra[0] as string, parent, model, input, output, read, write, reasoning, multiplier, initiator, extra[1] as string, extra[2] as string, at]
  insert(db, 'assistant_usage_events', usage, [
    event('s1', 0, null, 'gpt-5', 100, 50, 10, 5, 20, 1, 'user', '2025-03-03T10:00:05Z'),
    event('s1', 0, null, 'gpt-5', 200, 80, 40, 0, 10, 1, 'agent', '2025-03-03T10:00:30Z'),
    event('s1', 1, null, 'claude-sonnet-4.5', 300, 100, 0, 0, 0, 0.33, 'user', '2025-03-03T10:20:05Z'),
    event('s2', 0, null, 'gpt-5-mini', 10, 5, 0, 0, 0, 0, 'user', '2025-03-04T22:30:05Z'),
    event('s2', 0, 'call_1', 'gpt-5', 50, 50, 0, 0, 0, 1, 'sub-agent', '2025-03-04T22:30:20Z'),
    event('s3', 0, null, 'gpt-5', 1000, 500, 100, 0, 50, 1, 'user', '2025-07-01T09:00:05Z'),
    event('s_old', 0, null, 'gpt-5', 9999, 9999, 9999, 9999, 9999, 9, 'user', '2024-12-31T23:59:30Z'),
  ])
  insert(db, 'session_files', ['session_id', 'file_path', 'tool_name', 'turn_index', 'first_seen_at'], [
    ['s1', '/SECRET_FILE_PATH/a.ts', 'edit', 0, '2025-03-03T10:01:00Z'],
    ['s1', '/SECRET_FILE_PATH/b.ts', 'create', 0, '2025-03-03T10:02:00Z'],
    ['s1', '/SECRET_FILE_PATH/c.ts', 'edit', 1, '2025-03-03T10:21:00Z'],
    ['s3', '/SECRET_FILE_PATH/d.ts', 'apply_patch', 0, '2025-07-01T09:01:00Z'],
    ['s3', '/SECRET_FILE_PATH/e.ts', 'SECRET_TOOL_NAME!', 0, '2025-07-01T09:02:00Z'],
    ['s_old', '/SECRET_FILE_PATH/old.ts', 'edit', 0, '2024-06-01T00:00:00Z'],
  ])
}

function assertNoSentinels(text: string) {
  for (const word of SENTINELS) expect(text, `output leaked ${word}`).not.toContain(word)
}

describe.skipIf(!Database)('aggregateUsage on a synthetic session store', () => {
  function inMemory() {
    const db = new (Database as SqliteConstructor)(':memory:')
    seed(db)
    return db
  }

  it('computes the aggregates for the requested year in the requested time zone', () => {
    const db = inMemory()
    const doc = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW })
    db.close()

    expect(doc.schema).toBe(SCHEMA)
    expect(doc.year).toBe(2025)
    expect(doc.generatedAt).toBe(NOW.toISOString())
    // Without workspace.yaml files to say otherwise, every session counts as the CLI.
    expect(Object.keys(doc.surfaces)).toEqual(['cli'])
    const usage = doc.surfaces.cli!
    expect(usage.premiumTracked).toBe(true)
    expect(usage.totals).toEqual({
      sessions: 3,
      turns: 6,
      responses: 4,
      activeDays: 4,
      modelCalls: 6,
      inputTokens: 1660,
      outputTokens: 785,
      cacheReadTokens: 150,
      cacheWriteTokens: 5,
      reasoningTokens: 80,
      premiumRequests: 2.33,
      sessionMinutes: 30,
    })
    expect(usage.days).toEqual({
      '2025-03-03': { sessions: 1, turns: 2, tokens: 830 },
      '2025-03-04': { sessions: 1, turns: 2, tokens: 115 },
      '2025-03-05': { sessions: 0, turns: 1, tokens: 0 },
      '2025-07-01': { sessions: 1, turns: 1, tokens: 1500 },
    })
    expect(usage.models).toEqual({
      'gpt-5': { requests: 4, tokens: 2030, premiumRequests: 2 },
      'claude-sonnet-4.5': { requests: 1, tokens: 400, premiumRequests: 0.33 },
      'gpt-5-mini': { requests: 1, tokens: 15, premiumRequests: 0 },
    })
    expect(usage.tools).toEqual({ edit: 2, create: 1, apply_patch: 1, other: 1 })
    expect(usage.initiators).toEqual({ user: 4, agent: 1, subAgent: 1, other: 0 })
    expect(usage.longestStreak).toEqual({ days: 3, start: '2025-03-03', end: '2025-03-05' })
    expect(usage.busiestDay).toEqual({ date: '2025-03-03', turns: 2, sessions: 1 })
    expect(usage.longestSession).toEqual({ minutes: 20, turns: 2, date: '2025-03-03' })
  })

  it('builds a 7x24 weekday-by-hour histogram of prompts (Sunday first) that adds up to the turn total', () => {
    const db = inMemory()
    const { hours, totals } = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW }).surfaces.cli!
    db.close()
    expect(hours).toHaveLength(7)
    expect(hours.every((row) => row.length === 24)).toBe(true)
    expect(hours.flat().reduce((a, b) => a + b, 0)).toBe(totals.turns)
    expect(hours[1]?.[10]).toBe(2) // Monday 10:00
    expect(hours[2]?.[22]).toBe(2) // Tuesday 22:00
    expect(hours[3]?.[0]).toBe(1) // Wednesday 00:00
    expect(hours[2]?.[9]).toBe(1) // Tuesday 09:00, 1 July
  })

  it('buckets by local time: the same prompts land on different days and hours in another zone', () => {
    const db = inMemory()
    const tokyo = aggregateUsage(db, { year: 2025, timeZone: 'Asia/Tokyo', now: NOW }).surfaces.cli!
    db.close()
    // 22:30 UTC on Tuesday is 07:30 on Wednesday in Tokyo.
    expect(tokyo.hours[3]?.[7]).toBe(2)
    expect(tokyo.days['2025-03-05']).toMatchObject({ sessions: 1, turns: 3 })
  })

  it('keeps every free-text column of the store out of the output', () => {
    const db = inMemory()
    const text = JSON.stringify(aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW }))
    db.close()
    assertNoSentinels(text)
    expect(text).not.toMatch(/octo\//)
    expect(text).not.toContain('"repos"')
  })

  it('only lists repository names when asked, and never paths, branches, or summaries', () => {
    const db = inMemory()
    const off = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW })
    const on = aggregateUsage(db, { year: 2025, timeZone: 'UTC', includeRepos: true, now: NOW })
    db.close()
    expect(off.repos).toBeUndefined()
    expect(on.repos).toEqual({ 'octo/hello': 2, 'octo/other': 1 })
    assertNoSentinels(JSON.stringify(on))
  })

  it('writes output that the importer accepts', () => {
    const db = inMemory()
    const exported = aggregateUsage(db, { year: 2025, timeZone: 'UTC', includeRepos: true, now: NOW })
    db.close()
    const result = parseCopilotCliUsage(JSON.stringify(exported, null, 2))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.notes).toEqual([])
    expect(result.usage.totals.sessions).toBe(3)
    expect(result.usage.longestStreak?.days).toBe(3)
    expect(result.usage.surfaces.map((s) => s.id)).toEqual(['cli'])
    expect(result.usage.repos?.map((r) => r.name)).toEqual(['octo/hello', 'octo/other'])
  })

  it('reports an empty year as empty', () => {
    const db = inMemory()
    const doc = aggregateUsage(db, { year: 2019, timeZone: 'UTC', now: NOW })
    db.close()
    expect(doc.surfaces).toEqual({})
  })

  it('splits sessions by the surface that started them and keeps the totals consistent', () => {
    const db = inMemory()
    const surfaceOf = (sid: string): SurfaceId => (sid === 's1' ? 'app' : sid === 's3' ? 'vscode' : 'cli')
    const doc = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW, surfaceOf })
    db.close()

    expect(Object.keys(doc.surfaces)).toEqual(['app', 'cli', 'vscode'])
    const { app, cli, vscode } = doc.surfaces
    expect(app?.totals).toMatchObject({ sessions: 1, turns: 2, responses: 1, modelCalls: 3, inputTokens: 600, outputTokens: 230, premiumRequests: 1.33, sessionMinutes: 20 })
    expect(cli?.totals).toMatchObject({ sessions: 1, turns: 3, responses: 3, modelCalls: 2, inputTokens: 60, outputTokens: 55, premiumRequests: 0 })
    expect(vscode?.totals).toMatchObject({ sessions: 1, turns: 1, modelCalls: 1, premiumRequests: 1 })
    expect(Object.keys(app?.models ?? {})).toEqual(['gpt-5', 'claude-sonnet-4.5'])
    expect(app?.tools).toEqual({ edit: 2, create: 1 })
    expect(vscode?.tools).toEqual({ apply_patch: 1, other: 1 })

    const all = Object.values(doc.surfaces)
    expect(all.reduce((n, s) => n + s.totals.turns, 0)).toBe(6)
    expect(all.reduce((n, s) => n + s.totals.modelCalls, 0)).toBe(6)
    expect(all.reduce((n, s) => n + s.hours.flat().reduce((a, b) => a + b, 0), 0)).toBe(6)
  })
})

describe('which surface a session came from', () => {
  it('maps client names to surfaces', () => {
    expect(surfaceForClient('github/autopilot')).toBe('app')
    expect(surfaceForClient('GitHub-Copilot-App/1.2')).toBe('app')
    expect(surfaceForClient('github/cli')).toBe('cli')
    expect(surfaceForClient('vscode-agent-host')).toBe('vscode')
    expect(surfaceForClient('vscode')).toBe('vscode')
    expect(surfaceForClient('sdk')).toBe('other')
    expect(surfaceForClient('wta-master')).toBe('other')
    expect(surfaceForClient('')).toBe('unlabeled')
    expect(surfaceForClient(undefined, true)).toBe('vscode')
    expect(surfaceForClient('', true)).toBe('vscode')
  })

  describe('createSurfaceResolver', () => {
    const dir = path.join(process.cwd(), 'node_modules', '.tmp', `copilot-surfaces-${process.pid}`)
    const yaml = (client: string) => `id: x\ncwd: SECRET_CWD\nsummary: SECRET_SUMMARY\n${client}\nbranch: SECRET_BRANCH\n`

    beforeAll(() => {
      const make = (name: string, files: Record<string, string>) => {
        fs.mkdirSync(path.join(dir, name), { recursive: true })
        for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name, file), text)
      }
      make('app1', { 'workspace.yaml': yaml('client_name: github/autopilot') })
      make('app2', { 'workspace.yaml': yaml('client_name: "github/autopilot"') })
      make('cli1', { 'workspace.yaml': yaml('client_name: github/cli') })
      make('vs1', { 'workspace.yaml': yaml('client_name: vscode-agent-host') })
      make('other1', { 'workspace.yaml': yaml('client_name: wta-master') })
      make('marker', { 'vscode.metadata.json': '{"origin":"vscode","firstUserMessage":"SECRET"}' })
      make('seen', { 'vscode.metadata.json': '{"origin":"other"}' })
      make('emptyMarker', { 'vscode.metadata.json': '{}' })
      make('appSeen', { 'workspace.yaml': yaml('client_name: github/autopilot'), 'vscode.metadata.json': '{"origin":"other"}' })
      make('old', { 'workspace.yaml': yaml('# no client here') })
    })

    afterAll(() => {
      fs.rmSync(dir, { recursive: true, force: true })
    })

    it('reads client_name from each session folder, with sensible fallbacks', () => {
      const surfaceOf = createSurfaceResolver(dir)
      expect(surfaceOf('app1')).toBe('app')
      expect(surfaceOf('app2')).toBe('app')
      expect(surfaceOf('cli1')).toBe('cli')
      expect(surfaceOf('vs1')).toBe('vscode')
      expect(surfaceOf('other1')).toBe('other')
      expect(surfaceOf('marker')).toBe('vscode')
      expect(surfaceOf('seen')).toBe('unlabeled')
      expect(surfaceOf('emptyMarker')).toBe('unlabeled')
      expect(surfaceOf('appSeen')).toBe('app')
      expect(surfaceOf('old')).toBe('unlabeled')
      expect(surfaceOf('not-there')).toBe('unlabeled')
    })

    it('never leaves the state folder and copes with a missing one', () => {
      const surfaceOf = createSurfaceResolver(dir)
      expect(surfaceOf('../app1')).toBe('unlabeled')
      expect(surfaceOf('..\\app1')).toBe('unlabeled')
      expect(surfaceOf('')).toBe('unlabeled')
      expect(createSurfaceResolver(path.join(dir, 'missing'))('app1')).toBe('unlabeled')
      expect(createSurfaceResolver(null)('app1')).toBe('unlabeled')
    })

    it('falls back to the app session list only when no client is recorded', () => {
      const types = new Map([
        ['old', 'project'],
        ['seen', 'cli_session'],
        ['cli1', 'project'],
        ['gone', 'workflow_workspace'],
      ])
      const surfaceOf = createSurfaceResolver(dir, types)
      expect(surfaceOf('old')).toBe('app')
      expect(surfaceOf('seen')).toBe('cli')
      expect(surfaceOf('cli1')).toBe('cli')
      expect(surfaceOf('gone')).toBe('app')
      expect(surfaceOf('emptyMarker')).toBe('unlabeled')
      expect(createSurfaceResolver(null, types)('old')).toBe('app')
    })

    it.skipIf(!Database)('reads only session ids and types from the app database', () => {
      const file = path.join(dir, 'data.db')
      const db = new Database!(file)
      db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, session_type TEXT); INSERT INTO sessions VALUES ('a', 'SECRET_SUMMARY', 'project'), ('c', 'x', 'cli_session'), ('n', 'x', NULL)")
      db.close()
      expect([...readAppSessionTypes(Database, file)]).toEqual([
        ['a', 'project'],
        ['c', 'cli_session'],
      ])
      expect(readAppSessionTypes(Database, path.join(dir, 'missing.db')).size).toBe(0)
      expect(readAppSessionTypes(Database, path.join(dir, 'app1', 'workspace.yaml')).size).toBe(0)
    })
  })
})

describe('VS Code chat logs', () => {
  const T0 = Date.parse('2025-03-03T10:05:00Z')
  const request = (offsetSeconds: number, extra: Record<string, unknown> = {}) => ({
    requestId: 'r',
    timestamp: T0 + offsetSeconds * 1000,
    modelId: 'copilot/gpt-5.6-sol',
    promptTokens: 100,
    completionTokens: 20,
    message: { text: 'SECRET_PROMPT_TEXT' },
    response: [{ value: 'SECRET_RESPONSE_TEXT' }],
    ...extra,
  })
  const log = (...ops: unknown[]) => ops.map((op) => JSON.stringify(op)).join('\n')

  describe('parseChatLog', () => {
    it('replays snapshots, appends, and field updates, and keeps only the light fields', () => {
      const text = log(
        { kind: 0, v: { version: 3, creationDate: T0, sessionId: 'chat-1', requests: [request(0)] } },
        { kind: 2, k: ['requests'], v: [request(60, { modelId: 'openrouter/OpenRouter/openai/gpt-5.6-luna', promptTokens: 0, completionTokens: 0 })] },
        { kind: 1, k: ['requests', 1, 'promptTokens'], v: 300 },
        { kind: 1, k: ['requests', 1, 'completionTokens'], v: 40 },
        { kind: 1, k: ['requests', 1, 'elapsedMs'], v: 5000 },
        { kind: 2, k: ['requests', 1, 'response'], v: [{ value: 'SECRET_RESPONSE_TEXT' }] },
      )
      const parsed = parseChatLog(text)
      expect(parsed.sessionId).toBe('chat-1')
      expect(parsed.creation).toBe(T0)
      expect(parsed.requests).toEqual([
        { ts: T0, model: 'gpt-5.6-sol', prompt: 100, completion: 20, elapsed: 0 },
        { ts: T0 + 60_000, model: 'gpt-5.6-luna', prompt: 300, completion: 40, elapsed: 5000 },
      ])
      assertNoSentinels(JSON.stringify(parsed))
    })

    it('handles replaced arrays, replaced requests, and truncating appends', () => {
      const parsed = parseChatLog(
        log(
          { kind: 0, v: { sessionId: 'c', requests: [request(0), request(10)] } },
          { kind: 1, k: ['requests', 0], v: request(5, { promptTokens: 7 }) },
          { kind: 2, k: ['requests'], i: 1, v: [request(30, { promptTokens: 9 })] },
        ),
      )
      expect(parsed.requests.map((r) => [r.ts, r.prompt])).toEqual([[T0 + 5000, 7], [T0 + 30_000, 9]])

      const replaced = parseChatLog(log({ kind: 0, v: { requests: [request(0)] } }, { kind: 1, k: ['requests'], v: [request(1), request(2)] }))
      expect(replaced.requests).toHaveLength(2)
    })

    it('shrugs off damaged lines, hostile paths, and bad numbers', () => {
      const parsed = parseChatLog(
        [
          'not json at all',
          '',
          JSON.stringify({ kind: 0, v: { sessionId: 's', requests: [request(0, { promptTokens: -5, completionTokens: 'lots', timestamp: 'later' }), null] } }),
          JSON.stringify({ kind: 1, k: ['requests', 99, 'promptTokens'], v: 1 }),
          JSON.stringify({ kind: 1, k: ['__proto__', 'x'], v: 1 }),
          JSON.stringify({ kind: 2, k: ['requests'], v: 'nope' }),
          '{"kind": 2, "k": ["requests"], "v": [',
        ].join('\n'),
      )
      expect(parsed.requests).toEqual([{ ts: null, model: 'gpt-5.6-sol', prompt: 0, completion: 0, elapsed: 0 }])
    })

    it('reads an older single-snapshot .json file', () => {
      const parsed = parseChatLog(JSON.stringify({ sessionId: 'old', creationDate: T0, requests: [request(0), request(20)] }), { json: true })
      expect(parsed.sessionId).toBe('old')
      expect(parsed.requests).toHaveLength(2)
      expect(parseChatLog('{ broken', { json: true }).requests).toEqual([])
    })
  })

  describe('collectFromVsCode', () => {
    const dir = path.join(process.cwd(), 'node_modules', '.tmp', `copilot-chats-${process.pid}`)
    const write = (name: string, text: string) => {
      const file = path.join(dir, name)
      fs.writeFileSync(file, text)
      return file
    }

    beforeAll(() => fs.mkdirSync(dir, { recursive: true }))
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

    it('counts a chat as VS Code prompts with tokens, models, and active time, and never as premium requests', () => {
      const file = write(
        'one.jsonl',
        log(
          { kind: 0, v: { creationDate: T0, sessionId: 'chat-1', requests: [request(0), request(60, { modelId: 'copilot/auto', elapsedMs: 60_000 })] } },
          { kind: 1, k: ['requests', 1, 'elapsedMs'], v: 60_000 },
        ),
      )
      const accs = createAccumulators()
      const result = collectFromVsCode([file], { year: 2025, timeZone: 'UTC' }, accs)
      expect(result).toEqual({ sessionsCounted: 1, skipped: 0 })
      expect([...accs.sessionIds]).toEqual(['chat-1'])
      const surface = accs.surfaces.get('vscode')
      expect(surface?.premiumTracked).toBe(false)
      expect(accs.surfaces.has('cli')).toBe(false)
    })

    it('produces a document the importer accepts, and leaks nothing from the chat', async () => {
      const file = write(
        'two.jsonl',
        log({ kind: 0, v: { creationDate: T0, sessionId: 'chat-2', requests: [request(0), request(60, { modelId: 'copilot/auto', elapsedMs: 60_000 })] } }),
      )
      const out: string[] = []
      const target = path.join(dir, 'chat-only.json')
      const code = await main(['--year', '2025', '--tz', 'UTC', '--out', target], {
        stdout: (l) => out.push(l),
        stderr: (l) => out.push(l),
        now: NOW,
        cwd: dir,
        env: {},
        home: path.join(dir, 'no-home'),
        chatFiles: [file],
      })
      expect(code).toBe(EXIT.ok)
      const text = fs.readFileSync(target, 'utf8')
      assertNoSentinels(text)
      assertNoSentinels(out.join('\n'))
      const doc = JSON.parse(text)
      expect(Object.keys(doc.surfaces)).toEqual(['vscode'])
      expect(doc.surfaces.vscode).toMatchObject({
        premiumTracked: false,
        totals: { sessions: 1, turns: 2, responses: 2, activeDays: 1, modelCalls: 2, inputTokens: 200, outputTokens: 40, premiumRequests: 0, sessionMinutes: 2 },
        busiestDay: { date: '2025-03-03', turns: 2, sessions: 1 },
        longestSession: { minutes: 2, turns: 2, date: '2025-03-03' },
      })
      expect(Object.keys(doc.surfaces.vscode.models)).toEqual(['auto', 'gpt-5.6-sol'])
      expect(out.join('\n')).toMatch(/Reading 1 VS Code chat log/)
      expect(out.join('\n')).toMatch(/not recorded by VS Code/)

      const parsed = parseCopilotCliUsage(text)
      expect(parsed.ok).toBe(true)
    })

    it('counts a session that began last year only for the prompts that fall in the year', () => {
      const file = write(
        'spans.jsonl',
        log({
          kind: 0,
          v: {
            creationDate: Date.parse('2024-12-31T23:00:00Z'),
            sessionId: 'chat-3',
            requests: [request(0, { timestamp: Date.parse('2024-12-31T23:00:00Z') }), request(0, { timestamp: Date.parse('2025-01-01T01:00:00Z') })],
          },
        }),
      )
      const accs = createAccumulators()
      collectFromVsCode([file], { year: 2025, timeZone: 'UTC' }, accs)
      const surface = accs.surfaces.get('vscode')
      expect(surface?.totals).toMatchObject({ sessions: 0, turns: 1 })
      const none = createAccumulators()
      collectFromVsCode([file], { year: 2023, timeZone: 'UTC' }, none)
      expect(none.surfaces.size).toBe(0)
    })

    it('skips sessions the session store already counted, and unreadable files', () => {
      const file = write('dup.jsonl', log({ kind: 0, v: { creationDate: T0, sessionId: 'chat-4', requests: [request(0)] } }))
      const accs = createAccumulators()
      accs.sessionIds.add('chat-4')
      expect(collectFromVsCode([file, path.join(dir, 'missing.jsonl')], { year: 2025, timeZone: 'UTC' }, accs)).toEqual({ sessionsCounted: 0, skipped: 1 })
      expect(accs.surfaces.size).toBe(0)
    })
  })

  it('looks in the standard VS Code folders for each operating system', () => {
    const home = path.join(path.sep, 'home', 'me')
    expect(defaultVsCodeDirs({ env: { APPDATA: path.join('C:', 'Roaming') }, home, platform: 'win32' })).toEqual([
      path.join('C:', 'Roaming', 'Code', 'User'),
      path.join('C:', 'Roaming', 'Code - Insiders', 'User'),
    ])
    expect(defaultVsCodeDirs({ env: {}, home, platform: 'darwin' })[0]).toBe(path.join(home, 'Library', 'Application Support', 'Code', 'User'))
    expect(defaultVsCodeDirs({ env: {}, home, platform: 'linux' })[0]).toBe(path.join(home, '.config', 'Code', 'User'))
    expect(defaultVsCodeDirs({ env: { XDG_CONFIG_HOME: path.join(path.sep, 'cfg') }, home, platform: 'linux' })[1]).toBe(path.join(path.sep, 'cfg', 'Code - Insiders', 'User'))
  })
})

describe.skipIf(!Database)('main() with a database file', () => {
  const dir = path.join(process.cwd(), 'node_modules', '.tmp', `copilot-cli-export-${process.pid}`)
  const dbFile = path.join(dir, 'session-store.db')
  const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

  beforeAll(() => {
    fs.mkdirSync(dir, { recursive: true })
    const db = new (Database as SqliteConstructor)(dbFile)
    seed(db)
    db.close()
  })

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  async function run(args: string[], env: Record<string, string | undefined> = {}) {
    const out: string[] = []
    const err: string[] = []
    const code = await main(args, { stdout: (l) => out.push(l), stderr: (l) => err.push(l), now: NOW, cwd: dir, env, home: path.join(dir, 'no-home') })
    return { code, out: out.join('\n'), err: err.join('\n') }
  }

  it('writes an aggregate-only file, tells the person what it holds, and never modifies the database', async () => {
    const before = hash(dbFile)
    const file = path.join(dir, 'default.json')
    const { code, out } = await run(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file])
    expect(code).toBe(EXIT.ok)
    expect(hash(dbFile)).toBe(before)

    const text = fs.readFileSync(file, 'utf8')
    assertNoSentinels(text)
    expect(text).not.toContain('"repos"')
    expect(JSON.parse(text).surfaces.unlabeled.totals.sessions).toBe(3)
    expect(out).toContain('What this file contains')
    expect(out).toContain('does NOT contain')
    expect(out).toContain('By surface')
    expect(out).toContain(file)
    expect(out).not.toContain('WARNING')
  })

  it('tells the app, CLI, and VS Code apart using each session folder, and merges chat logs into VS Code', async () => {
    const stateDir = path.join(dir, 'session-state')
    const make = (name: string, client: string) => {
      fs.mkdirSync(path.join(stateDir, name), { recursive: true })
      fs.writeFileSync(path.join(stateDir, name, 'workspace.yaml'), `id: ${name}\ncwd: SECRET_CWD\nsummary: SECRET_SUMMARY\nclient_name: ${client}\n`)
    }
    make('s1', 'github/autopilot')
    make('s2', 'github/cli')
    make('s3', 'vscode-agent-host')
    const chat = path.join(dir, 'chat.jsonl')
    const T = Date.parse('2025-05-05T14:00:00Z')
    fs.writeFileSync(chat, JSON.stringify({ kind: 0, v: { creationDate: T, sessionId: 'vs-chat', requests: [{ timestamp: T, modelId: 'copilot/auto', promptTokens: 10, completionTokens: 5, message: { text: 'SECRET_PROMPT_TEXT' } }] } }))

    const file = path.join(dir, 'surfaces.json')
    const out: string[] = []
    const code = await main(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file], {
      stdout: (l) => out.push(l),
      stderr: (l) => out.push(l),
      now: NOW,
      cwd: dir,
      env: {},
      home: path.join(dir, 'no-home'),
      chatFiles: [chat],
    })
    expect(code).toBe(EXIT.ok)
    const text = fs.readFileSync(file, 'utf8')
    assertNoSentinels(text)
    assertNoSentinels(out.join('\n'))
    const doc = JSON.parse(text)
    expect(Object.keys(doc.surfaces)).toEqual(['app', 'cli', 'vscode'])
    expect(doc.surfaces.app.totals).toMatchObject({ sessions: 1, turns: 2 })
    expect(doc.surfaces.app.premiumTracked).toBe(true)
    expect(doc.surfaces.cli.totals).toMatchObject({ sessions: 1, turns: 3 })
    expect(doc.surfaces.vscode.totals).toMatchObject({ sessions: 2, turns: 2 })
    // One source of VS Code activity (the chat logs) does not record premium requests, so the surface is flagged.
    expect(doc.surfaces.vscode.premiumTracked).toBe(false)
    expect(out.join('\n')).toMatch(/Copilot app\s+2 prompts/)
    expect(out.join('\n')).toMatch(/not recorded by VS Code/)
    fs.rmSync(stateDir, { recursive: true, force: true })
  })

  it('counts HydraFusion runs and Copilot Fusion / Auto picks per surface from session event logs, reading nothing else', async () => {
    const stateDir = path.join(dir, 'session-state')
    const ev = (type: string, timestamp: string, data: Record<string, unknown>) => JSON.stringify({ type, data, id: 'x', timestamp })
    const make = (name: string, client: string, lines: string[]) => {
      fs.mkdirSync(path.join(stateDir, name), { recursive: true })
      fs.writeFileSync(path.join(stateDir, name, 'workspace.yaml'), `id: ${name}\nclient_name: ${client}\n`)
      fs.writeFileSync(path.join(stateDir, name, 'events.jsonl'), `${lines.join('\n')}\n`)
    }
    make('s1', 'github/autopilot', [
      ev('user.message', '2025-05-05T14:00:00Z', { content: 'SECRET_PROMPT_TEXT', syntheticModel: 'hydrafusion' }),
      ev('session.fusion_resolved', '2025-05-05T14:00:01Z', { syntheticModel: 'hydrafusion', primaryModel: 'SECRET_MODEL_NAME' }),
      ev('session.fusion_completed', '2025-05-05T14:02:00Z', { syntheticModel: 'hydrafusion', requestCount: 12 }),
      ev('session.fusion_resolved', '2025-05-06T14:00:01Z', { syntheticModel: 'hydrafusion-max' }),
      ev('session.fusion_resolved', '2024-12-31T12:00:00Z', { syntheticModel: 'hydrafusion' }),
      ev('session.auto_mode_resolved', '2025-05-05T15:00:00Z', { chosenModel: 'SECRET_MODEL_NAME', autoTier: 'hydrafusion', selectionReason: 'SECRET_RESPONSE_TEXT' }),
      ev('session.auto_mode_resolved', '2025-05-05T15:05:00Z', { chosenModel: 'gpt-5', autoTier: 'hydrafusion-max' }),
      ev('session.auto_mode_resolved', '2025-05-05T15:10:00Z', { chosenModel: 'gpt-5', autoTier: 'balance' }),
      ev('session.auto_mode_resolved', '2025-05-05T15:15:00Z', { chosenModel: 'gpt-5' }),
      ev('session.auto_mode_resolved', '2024-05-05T15:15:00Z', { chosenModel: 'gpt-5' }),
      '{"type":"session.fusion_resolved", broken',
    ])
    make('s2', 'github/cli', [ev('session.fusion_resolved', '2025-06-01T09:00:00Z', { syntheticModel: 'hydrafusion' })])
    make('s3', 'vscode-agent-host', [ev('assistant.message', '2025-05-05T14:00:00Z', { content: 'SECRET_RESPONSE_TEXT' })])

    const file = path.join(dir, 'fusion.json')
    const { code, out } = await run(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file])
    expect(code).toBe(EXIT.ok)
    const text = fs.readFileSync(file, 'utf8')
    assertNoSentinels(text)
    expect(text).not.toContain('SECRET_MODEL_NAME')
    const doc = JSON.parse(text)
    expect(doc.surfaces.app.hydraFusion).toEqual({ prompts: 2, modelCalls: 12, tiers: { hydrafusion: 1, 'hydrafusion-max': 1 } })
    expect(doc.surfaces.app.autoRouting).toEqual({ auto: 2, fusion: 2, fusionTiers: { hydrafusion: 1, 'hydrafusion-max': 1 } })
    expect(doc.surfaces.cli.autoRouting).toBeUndefined()
    expect(doc.surfaces.cli.hydraFusion).toEqual({ prompts: 1, modelCalls: 0, tiers: { hydrafusion: 1 } })
    expect(doc.surfaces.vscode.hydraFusion).toBeUndefined()
    expect(out).toMatch(/HydraFusion\s+3 multi-model runs \(12 model calls\)/)
    expect(out).toMatch(/Copilot Fusion\s+2 prompts routed to a model/)
    expect(out).toMatch(/Auto\s+2 prompts routed to a model/)

    const result = parseCopilotCliUsage(text)
    expect(result.ok && result.usage.autoRouting).toEqual({ auto: 2, fusion: 2, fusionTiers: [{ name: 'hydrafusion', count: 1 }, { name: 'hydrafusion-max', count: 1 }] })
    expect(result.ok && result.usage.hydraFusion).toEqual({ prompts: 3, modelCalls: 12, tiers: [{ name: 'hydrafusion', count: 2 }, { name: 'hydrafusion-max', count: 1 }] })
    fs.rmSync(stateDir, { recursive: true, force: true })
  })

  it('--no-vscode leaves the chat logs alone', async () => {
    const chat = path.join(dir, 'ignored.jsonl')
    fs.writeFileSync(chat, JSON.stringify({ kind: 0, v: { sessionId: 'ignored', requests: [{ timestamp: Date.parse('2025-05-05T14:00:00Z'), modelId: 'copilot/auto' }] } }))
    const out: string[] = []
    const file = path.join(dir, 'no-vscode.json')
    const code = await main(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file, '--no-vscode'], {
      stdout: (l) => out.push(l),
      stderr: (l) => out.push(l),
      now: NOW,
      cwd: dir,
      env: {},
      home: path.join(dir, 'no-home'),
      chatFiles: [chat],
    })
    expect(code).toBe(EXIT.ok)
    expect(out.join('\n')).not.toMatch(/Reading \d+ VS Code chat/)
    expect(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).surfaces)).toEqual(['unlabeled'])
  })

  it('--dry-run prints the summary and writes nothing', async () => {
    const file = path.join(dir, 'dry.json')
    const { code, out } = await run(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file, '--dry-run'])
    expect(code).toBe(EXIT.ok)
    expect(fs.existsSync(file)).toBe(false)
    expect(out).toMatch(/Dry run: nothing was written/)
    expect(out).toMatch(/Sessions\s+3/)
    assertNoSentinels(out)
  })

  it('--include-repos is opt-in, adds names only, and warns', async () => {
    const file = path.join(dir, 'repos.json')
    const { code, out } = await run(['--year', '2025', '--tz', 'UTC', '--db', dbFile, '--out', file, '--include-repos'])
    expect(code).toBe(EXIT.ok)
    expect(out).toContain('WARNING')
    const text = fs.readFileSync(file, 'utf8')
    expect(JSON.parse(text).repos).toEqual({ 'octo/hello': 2, 'octo/other': 1 })
    assertNoSentinels(text)
  })

  it('finds the database through COPILOT_HOME', async () => {
    const { code } = await run(['--year', '2025', '--tz', 'UTC', '--dry-run'], { COPILOT_HOME: dir })
    expect(code).toBe(EXIT.ok)
  })

  it('fails with friendly, distinct exit codes', async () => {
    const missing = await run(['--db', path.join(dir, 'nope.db'), '--dry-run'])
    expect(missing.code).toBe(EXIT.database)
    expect(missing.err).toMatch(/Could not find the Copilot session store/)

    const empty = await run(['--year', '2019', '--tz', 'UTC', '--db', dbFile, '--dry-run'])
    expect(empty.code).toBe(EXIT.empty)
    expect(empty.err).toMatch(/No Copilot activity found for 2019/)
    expect(empty.err).toMatch(/2025/)

    const badFlag = await run(['--nope'])
    expect(badFlag.code).toBe(EXIT.usage)
    expect(badFlag.err).toMatch(/Unknown option/)

    const notDb = path.join(dir, 'not-a-db.db')
    fs.writeFileSync(notDb, 'this is plainly not sqlite '.repeat(200))
    const garbage = await run(['--db', notDb, '--dry-run'])
    expect(garbage.code).toBe(EXIT.database)
  })

  it('refuses to write into a folder', async () => {
    const { code, err } = await run(['--db', dbFile, '--out', dir, '--year', '2025'])
    expect(code).toBe(EXIT.usage)
    expect(err).toMatch(/is a folder/)
  })
})

describe('argument and path handling', () => {
  it('has safe defaults: current year, a local file, no repos, a real write', () => {
    expect(parseArgs([], new Date('2027-05-01T00:00:00Z'))).toMatchObject({
      year: 2027,
      out: 'copilot-usage.json',
      db: null,
      vscode: true,
      vscodeDirs: [],
      includeRepos: false,
      dryRun: false,
    })
  })

  it('reads flags in both --flag value and --flag=value forms', () => {
    expect(parseArgs(['--year=2024', '--out', 'x.json', '--include-repos', '--dry-run', '--tz', 'UTC', '--db=a.db', '--no-vscode', '--vscode-dir', 'a', '--vscode-dir=b'], NOW)).toMatchObject({
      year: 2024,
      out: 'x.json',
      includeRepos: true,
      dryRun: true,
      timeZone: 'UTC',
      db: 'a.db',
      vscode: false,
      vscodeDirs: ['a', 'b'],
    })
  })

  it('rejects bad arguments with a usage error', () => {
    for (const argv of [['--year', 'abc'], ['--year', '1850'], ['--year'], ['--out', '--dry-run'], ['--vscode-dir'], ['--bogus'], ['stray']]) {
      expect(() => parseArgs(argv, NOW), argv.join(' ')).toThrow()
    }
  })

  it('finds the session store from --db, COPILOT_HOME, then the home folder', () => {
    const home = path.join(path.sep, 'home', 'me')
    expect(resolveDbPath({ db: 'x.db', env: {}, home })).toBe(path.resolve('x.db'))
    expect(resolveDbPath({ env: { COPILOT_HOME: path.join(path.sep, 'cli') }, home })).toBe(path.join(path.resolve(path.sep, 'cli'), 'session-store.db'))
    expect(resolveDbPath({ env: {}, home })).toBe(path.join(home, '.copilot', 'session-store.db'))
  })

  it('states the privacy promise, and adds a warning only for --include-repos', () => {
    expect(privacyNotice(false).join('\n')).not.toContain('WARNING')
    expect(privacyNotice(true).join('\n')).toContain('WARNING')
  })
})
