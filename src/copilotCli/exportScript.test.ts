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
  main,
  parseArgs,
  privacyNotice,
  resolveDbPath,
} from '../../scripts/export-copilot-usage.mjs'
import type { SqliteConstructor, SqliteLike } from '../../scripts/export-copilot-usage.mjs'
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
    const usage = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW })
    db.close()

    expect(usage.schema).toBe(SCHEMA)
    expect(usage.year).toBe(2025)
    expect(usage.generatedAt).toBe(NOW.toISOString())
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
    const { hours, totals } = aggregateUsage(db, { year: 2025, timeZone: 'UTC', now: NOW })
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
    const tokyo = aggregateUsage(db, { year: 2025, timeZone: 'Asia/Tokyo', now: NOW })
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

  it('only lists repository names when asked, and never paths, branches or summaries', () => {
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
    expect(result.usage.repos?.map((r) => r.name)).toEqual(['octo/hello', 'octo/other'])
  })

  it('reports an empty year as empty', () => {
    const db = inMemory()
    const usage = aggregateUsage(db, { year: 2019, timeZone: 'UTC', now: NOW })
    db.close()
    expect(usage.totals.turns + usage.totals.modelCalls + usage.totals.sessions).toBe(0)
    expect(usage.longestStreak).toBeNull()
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
    expect(JSON.parse(text).totals.sessions).toBe(3)
    expect(out).toContain('What this file contains')
    expect(out).toContain('does NOT contain')
    expect(out).toContain(file)
    expect(out).not.toContain('WARNING')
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
    expect(missing.err).toMatch(/Could not find the Copilot CLI session store/)

    const empty = await run(['--year', '2019', '--tz', 'UTC', '--db', dbFile, '--dry-run'])
    expect(empty.code).toBe(EXIT.empty)
    expect(empty.err).toMatch(/No Copilot CLI activity found for 2019/)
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
      out: 'copilot-cli-usage.json',
      db: null,
      includeRepos: false,
      dryRun: false,
    })
  })

  it('reads flags in both --flag value and --flag=value forms', () => {
    expect(parseArgs(['--year=2024', '--out', 'x.json', '--include-repos', '--dry-run', '--tz', 'UTC', '--db=a.db'], NOW)).toMatchObject({
      year: 2024,
      out: 'x.json',
      includeRepos: true,
      dryRun: true,
      timeZone: 'UTC',
      db: 'a.db',
    })
  })

  it('rejects bad arguments with a usage error', () => {
    for (const argv of [['--year', 'abc'], ['--year', '1850'], ['--year'], ['--out', '--dry-run'], ['--bogus'], ['stray']]) {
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
