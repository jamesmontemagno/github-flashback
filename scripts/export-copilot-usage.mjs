#!/usr/bin/env node
/**
 * GitHub Flashback: Copilot usage exporter (Copilot app, Copilot CLI, and VS Code).
 *
 * Reads the Copilot session store (a SQLite file on YOUR machine, opened read-only; the Copilot app and the CLI
 * both write to it) and, if you use VS Code, the chat logs VS Code keeps in its own user folder. It writes a small
 * JSON file of AGGREGATE numbers per surface: counts, totals, per-day activity, a weekday x hour histogram, model
 * names, and tool counts. You then drop that file on the GitHub Flashback site, where it is read entirely in your
 * browser. Nothing is uploaded and no network request is made by this script.
 *
 * Never exported (unless you opt in to repository NAMES with --include-repos): prompts, replies, session titles or
 * summaries, file paths, working directories, branch names, commands, tokens, or credentials. To tell the app from
 * the CLI it reads ONE line (client_name) of each session's workspace.yaml and keeps nothing else from that file
 * (sessions without one: only the `origin` field of vscode.metadata.json).  For HydraFusion, Copilot Fusion, and Auto it
  * scans each session's events.jsonl for lines that start with a Fusion or Auto event and keeps only their time, tier id,
  * and model-call count.
 *
 * Needs Node.js 22.13+ (Node 24 LTS recommended) for the built-in `node:sqlite` module. No npm packages.
 *
 *   node scripts/export-copilot-usage.mjs [--year 2026] [--out copilot-usage.json] [--db <path>]
 *                                         [--vscode-dir <path>] [--no-vscode] [--tz <IANA zone>]
 *                                         [--include-repos] [--dry-run]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const SCHEMA = 'github-wrapped.copilot/2'

export const EXIT = Object.freeze({ ok: 0, failed: 1, usage: 2, database: 3, empty: 4, environment: 5 })

export const SURFACE_ORDER = Object.freeze(['app', 'cli', 'vscode', 'unlabeled', 'other'])
export const SURFACE_LABELS = Object.freeze({
  app: 'Copilot app',
  cli: 'Copilot CLI',
  vscode: 'VS Code',
  unlabeled: 'App or CLI (unlabeled)',
  other: 'SDK & other',
})

/** Gaps between events longer than this are idle time and are not counted as session time. */
const IDLE_GAP_SECONDS = 30 * 60
/** Events are bucketed by UTC quarter hour so every real-world UTC offset converts exactly to a local hour. */
const BUCKET_SECONDS = 15 * 60
const MAX_REPOS = 25
const REPO_NAME = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+){1,2}$/
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
/** VS Code chat logs larger than this are skipped rather than loaded into memory. */
const MAX_CHAT_BYTES = 256 * 1024 * 1024

export class ExportError extends Error {
  constructor(message, exitCode = EXIT.failed) {
    super(message)
    this.name = 'ExportError'
    this.exitCode = exitCode
  }
}

// ───────── Arguments and paths ─────────

export const HELP = `Export your GitHub Copilot usage (app, CLI, and VS Code) as a small, private JSON summary for GitHub Flashback.

Usage:
  node export-copilot-usage.mjs [options]

Options:
  --year <yyyy>        Calendar year to summarise (default: the current year)
  --out <file>         Where to write the JSON (default: ./copilot-usage.json)
  --db <file>          Path to the Copilot session store, used by the Copilot app and the CLI
                       (default: $COPILOT_HOME/session-store.db, or ~/.copilot/session-store.db)
  --vscode-dir <dir>   A VS Code "User" folder to read chat logs from. Repeat it for more than one.
                       (default: the standard Code and Code - Insiders folders for this computer)
  --no-vscode          Do not look for VS Code chat logs
  --tz <zone>          IANA time zone used for days and hours, e.g. America/Los_Angeles
                       (default: this computer's time zone; the zone is not written to the file)
  --include-repos      Also list repository NAMES with session counts (never paths). Off by default.
  --dry-run            Print the summary and write nothing
  -h, --help           Show this help

Reads everything read-only. Makes no network requests. Needs Node.js 22.13 or newer.`

export function parseArgs(argv, now = new Date()) {
  const options = {
    year: now.getFullYear(),
    out: 'copilot-usage.json',
    db: null,
    vscodeDirs: [],
    vscode: true,
    timeZone: null,
    includeRepos: false,
    dryRun: false,
    help: false,
  }
  const takesValue = new Set(['--year', '--out', '--db', '--tz', '--vscode-dir'])
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i]
    if (raw === '-h' || raw === '--help') {
      options.help = true
      continue
    }
    if (raw === '--include-repos') {
      options.includeRepos = true
      continue
    }
    if (raw === '--dry-run') {
      options.dryRun = true
      continue
    }
    if (raw === '--no-vscode') {
      options.vscode = false
      continue
    }
    const eq = raw.startsWith('--') ? raw.indexOf('=') : -1
    const flag = eq === -1 ? raw : raw.slice(0, eq)
    if (!takesValue.has(flag)) throw new ExportError(`Unknown option "${raw}". Run with --help to see what is available.`, EXIT.usage)
    let value
    if (eq !== -1) value = raw.slice(eq + 1)
    else {
      value = argv[++i]
      if (value === undefined || value.startsWith('--')) throw new ExportError(`${flag} needs a value.`, EXIT.usage)
    }
    if (value === '') throw new ExportError(`${flag} needs a value.`, EXIT.usage)
    if (flag === '--year') {
      if (!/^\d{4}$/.test(value) || Number(value) < 2000 || Number(value) > 2100) {
        throw new ExportError(`--year must be a four-digit year such as ${now.getFullYear()} (got "${value}").`, EXIT.usage)
      }
      options.year = Number(value)
    } else if (flag === '--out') options.out = value
    else if (flag === '--db') options.db = value
    else if (flag === '--vscode-dir') options.vscodeDirs.push(value)
    else options.timeZone = value
  }
  return options
}

/** Where the Copilot app and CLI keep their session store: `--db`, else `$COPILOT_HOME`, else `~/.copilot`. */
export function resolveDbPath({ db, env = process.env, home = os.homedir() } = {}) {
  if (db) return path.resolve(db)
  const base = env.COPILOT_HOME ? path.resolve(env.COPILOT_HOME) : path.join(home, '.copilot')
  return path.join(base, 'session-store.db')
}

/** The "User" folders VS Code (stable and Insiders) keeps workspace storage in, for this operating system. */
export function defaultVsCodeDirs({ env = process.env, home = os.homedir(), platform = process.platform } = {}) {
  const names = ['Code', 'Code - Insiders']
  let base
  if (platform === 'win32') base = env.APPDATA || path.join(home, 'AppData', 'Roaming')
  else if (platform === 'darwin') base = path.join(home, 'Library', 'Application Support')
  else base = env.XDG_CONFIG_HOME || path.join(home, '.config')
  return names.map((name) => path.join(base, name, 'User'))
}

export function resolveTimeZone(timeZone) {
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch {
    throw new ExportError(`"${zone}" is not a time zone this computer knows. Try something like America/New_York or Europe/Berlin.`, EXIT.usage)
  }
  return zone
}

// ───────── Time ─────────

const formatters = new Map()

function zonedParts(epochSeconds, timeZone) {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timeZone, format)
  }
  const out = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 }
  for (const part of format.formatToParts(epochSeconds * 1000)) {
    if (part.type in out) out[part.type] = Number(part.value)
  }
  out.hour %= 24
  return out
}

function offsetSeconds(epochSeconds, timeZone) {
  const p = zonedParts(epochSeconds, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000 - epochSeconds
}

function localMidnight(year, month0, day, timeZone) {
  const wall = Date.UTC(year, month0, day) / 1000
  const first = wall - offsetSeconds(wall, timeZone)
  return wall - offsetSeconds(first, timeZone)
}

/** [start, end) of a local calendar year, in epoch seconds. */
export function yearBounds(year, timeZone) {
  return { start: localMidnight(year, 0, 1, timeZone), end: localMidnight(year + 1, 0, 1, timeZone) }
}

const pad2 = (n) => String(n).padStart(2, '0')

function localDay(epochSeconds, timeZone) {
  const p = zonedParts(epochSeconds, timeZone)
  return {
    date: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
    weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
    hour: p.hour,
  }
}

const dayNumber = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000)

function longestStreak(dates) {
  let best = null
  let runStart = null
  let prev = null
  let length = 0
  for (const date of [...dates].sort()) {
    if (prev !== null && dayNumber(date) === dayNumber(prev) + 1) length++
    else {
      runStart = date
      length = 1
    }
    if (!best || length > best.days) best = { days: length, start: runStart, end: date }
    prev = date
  }
  return best
}

// ───────── Database ─────────

/** Loads `node:sqlite` quietly, with a plain-language message when this Node cannot do it. */
export async function loadSqlite() {
  const emitWarning = process.emitWarning
  process.emitWarning = function patched(warning, ...rest) {
    const type = typeof rest[0] === 'string' ? rest[0] : rest[0]?.type
    if (type === 'ExperimentalWarning' && /sqlite/i.test(String(warning))) return
    return emitWarning.call(process, warning, ...rest)
  }
  try {
    const mod = await import('node:sqlite')
    const Database = mod.Database ?? mod.DatabaseSync
    if (typeof Database !== 'function') throw new Error('missing')
    return Database
  } catch {
    throw new ExportError(
      `This script needs Node.js 22.13 or newer for its built-in SQLite support (you have ${process.versions.node}).\n` +
        'Node 24 LTS works out of the box. Get it at https://nodejs.org, then run the command again.',
      EXIT.environment,
    )
  } finally {
    process.emitWarning = emitWarning
  }
}

export function missingDatabaseError(dbPath) {
  return new ExportError(
    `Could not find the Copilot session store at:\n  ${dbPath}\n` +
      'Use the Copilot app or CLI at least once first, or point to the file with --db <path>\n' +
      '(if you moved the Copilot folder, set the COPILOT_HOME environment variable).',
    EXIT.database,
  )
}

export function openReadOnly(Database, dbPath) {
  let stat
  try {
    stat = fs.statSync(dbPath)
  } catch {
    throw missingDatabaseError(dbPath)
  }
  if (!stat.isFile()) throw new ExportError(`${dbPath} is not a file. Pass the session-store.db file itself with --db.`, EXIT.database)
  try {
    const db = new Database(dbPath, { readOnly: true })
    db.exec('PRAGMA busy_timeout = 4000')
    db.exec('PRAGMA query_only = ON')
    return db
  } catch (error) {
    throw friendlyDatabaseError(error, dbPath)
  }
}

export function friendlyDatabaseError(error, dbPath = 'the session store') {
  if (error instanceof ExportError) return error
  const text = `${error?.message ?? error}`.toLowerCase()
  if (/locked|busy/.test(text)) {
    return new ExportError(
      'The session store is locked by another program right now.\n' +
        'Close any running Copilot sessions and try again. If it keeps happening, copy session-store.db\n' +
        '(together with session-store.db-wal and session-store.db-shm, if present) to another folder and pass that copy with --db.',
      EXIT.database,
    )
  }
  if (/not a database|malformed|encrypted/.test(text)) {
    return new ExportError(`${dbPath} does not look like a readable SQLite database, so nothing was exported.`, EXIT.database)
  }
  if (/unable to open|cannot open|permission|denied/.test(text)) {
    return new ExportError(`Could not open ${dbPath} for reading. Check that you can read the file (${error?.message ?? 'unknown error'}).`, EXIT.database)
  }
  return new ExportError(`Reading the session store failed: ${error?.message ?? error}`, EXIT.failed)
}

function columnsOf(db, table) {
  const rows = db.prepare(`PRAGMA table_info("${table}")`).all()
  return rows.length ? new Set(rows.map((r) => r.name)) : null
}

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)
const round2 = (value) => Math.round(value * 100) / 100

function label(value, fallback) {
  const text = String(value ?? '')
    .normalize('NFKC')
    .replace(/[^\w.:/@+ -]/g, '')
    .trim()
    .slice(0, 64)
  return text || fallback
}

/** Years (UTC) that contain any activity, for a helpful hint when the requested year is empty. */
export function yearsWithActivity(db) {
  const years = new Set()
  for (const [table, column] of [
    ['turns', 'timestamp'],
    ['assistant_usage_events', 'created_at'],
  ]) {
    if (!columnsOf(db, table)?.has(column)) continue
    for (const row of db.prepare(`SELECT DISTINCT substr(${column}, 1, 4) AS y FROM ${table} WHERE ${column} IS NOT NULL`).all()) {
      if (/^\d{4}$/.test(row.y)) years.add(Number(row.y))
    }
  }
  return [...years].sort()
}

// ───────── Which surface a session came from ─────────

/**
 * The session store has no "surface" column, but every session folder records which program started it as
 * `client_name:` in workspace.yaml. Older sessions have none; those whose `vscode.metadata.json` says
 * `"origin": "vscode"` came from VS Code. VS Code also writes that file, with `"origin": "other"`, into sessions
 * it only discovered (app and CLI ones), so the file alone proves nothing. The rest, and sessions whose folder is
 * gone, could be the app or the CLI; the app's own session list (see `readAppSessionTypes`) settles many of them,
 * and the rest are counted as "unlabeled" rather than guessed.
 */
export function surfaceForClient(client, hasVscodeMarker = false) {
  const name = String(client ?? '').trim().toLowerCase()
  if (!name) return hasVscodeMarker ? 'vscode' : 'unlabeled'
  if (name === 'github/autopilot' || name.startsWith('github-copilot-app')) return 'app'
  if (name === 'github/cli') return 'cli'
  if (name.startsWith('vscode')) return 'vscode'
  return 'other'
}

/** Reads only the `client_name` line, from the first few KB of the file. Nothing else from the file is kept. */
function readClientName(file) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const buffer = Buffer.alloc(8192)
    const bytes = fs.readSync(fd, buffer, 0, buffer.length, 0)
    const match = /^client_name:[ \t]*(.*)$/m.exec(buffer.toString('utf8', 0, bytes))
    return match ? match[1].trim().replace(/^["']|["']$/g, '') : ''
  } catch {
    return ''
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {
        // Already closed.
      }
    }
  }
}

/** Whether `vscode.metadata.json` says VS Code created the session. Only its `origin` field is kept. */
function createdByVsCode(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))?.origin === 'vscode'
  } catch {
    return false
  }
}

/**
 * The Copilot app keeps its own `data.db` next to the session store, listing every session it ran by `session_type`.
 * `cli_session` means a CLI session the app picked up; every other type was started by the app. Only `id` and
 * `session_type` are read. A missing, locked, or unexpected database yields an empty map, so nothing is guessed.
 */
export function readAppSessionTypes(Database, appDbPath) {
  const types = new Map()
  let db
  try {
    if (!Database || !appDbPath || !fs.statSync(appDbPath).isFile()) return types
    db = new Database(appDbPath, { readOnly: true })
    db.exec('PRAGMA busy_timeout = 2000')
    db.exec('PRAGMA query_only = ON')
    if (!columnsOf(db, 'sessions')?.has('session_type')) return types
    for (const row of db.prepare('SELECT id, session_type FROM sessions').all()) {
      if (typeof row.id === 'string' && typeof row.session_type === 'string') types.set(row.id, row.session_type)
    }
  } catch {
    types.clear()
  } finally {
    try {
      db?.close()
    } catch {
      // Already closed.
    }
  }
  return types
}

/** The surface for a session the app's database lists, or null when it does not list it. */
export function surfaceForAppSessionType(type) {
  if (!type) return null
  return type === 'cli_session' ? 'cli' : 'app'
}

/**
 * A cached `(sessionId) => surface` lookup over `<stateDir>/<sessionId>/workspace.yaml`. A recorded `client_name`
 * always wins; sessions without one fall back to the app's own list of sessions, then to "unlabeled".
 */
export function createSurfaceResolver(stateDir, appSessionTypes = null) {
  const cache = new Map()
  return (sessionId) => {
    const sid = String(sessionId ?? '')
    const cached = cache.get(sid)
    if (cached) return cached
    let surface = 'unlabeled'
    if (SESSION_ID.test(sid)) {
      if (stateDir) {
        const folder = path.join(stateDir, sid)
        const client = readClientName(path.join(folder, 'workspace.yaml'))
        surface = surfaceForClient(client, !client && createdByVsCode(path.join(folder, 'vscode.metadata.json')))
      }
      if (surface === 'unlabeled') surface = surfaceForAppSessionType(appSessionTypes?.get(sid)) ?? surface
    }
    cache.set(sid, surface)
    return surface
  }
}

// ───────── Accumulators ─────────

export function createSurfaceAccumulator() {
  return {
    days: new Map(),
    hours: Array.from({ length: 7 }, () => new Array(24).fill(0)),
    totals: {
      sessions: 0,
      turns: 0,
      responses: 0,
      activeDays: 0,
      modelCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      premiumRequests: 0,
      sessionMinutes: 0,
    },
    models: new Map(),
    tools: new Map(),
    initiators: { user: 0, agent: 0, subAgent: 0, other: 0 },
    sessionRows: [],
    premiumTracked: true,
    hydraFusion: { prompts: 0, modelCalls: 0, tiers: new Map() },
    autoRouting: { auto: 0, fusion: 0, fusionTiers: new Map() },
  }
}

export function createAccumulators() {
  return { surfaces: new Map(), sessionIds: new Set() }
}

/** A surface's premium-request count is only complete if every source feeding it records premium requests. */
function accumulatorFor(accs, id, premiumTracked) {
  let acc = accs.surfaces.get(id)
  if (!acc) accs.surfaces.set(id, (acc = createSurfaceAccumulator()))
  if (!premiumTracked) acc.premiumTracked = false
  return acc
}

function dayOf(acc, date) {
  let entry = acc.days.get(date)
  if (!entry) acc.days.set(date, (entry = { sessions: 0, turns: 0, tokens: 0 }))
  return entry
}

function modelOf(acc, name) {
  let entry = acc.models.get(name)
  if (!entry) acc.models.set(name, (entry = { requests: 0, tokens: 0, premiumRequests: 0 }))
  return entry
}

const byCountDesc = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)

/** Turns one accumulator into the exported shape, or null when the surface had no activity at all. */
export function finalizeSurface(acc) {
  const { days, totals, models, tools, initiators, sessionRows } = acc
  for (const [date, entry] of days) if (!entry.sessions && !entry.turns && !entry.tokens) days.delete(date)
  if (totals.turns + totals.modelCalls + totals.sessions === 0) return null

  const dates = [...days.keys()].sort()
  const longest = sessionRows.reduce((best, s) => (!best || s.seconds > best.seconds || (s.seconds === best.seconds && s.turns > best.turns) ? s : best), null)
  const busiest = dates.reduce((best, date) => {
    const d = days.get(date)
    return !best || d.turns > best.turns || (d.turns === best.turns && d.tokens > best.tokens) ? { date, sessions: d.sessions, turns: d.turns, tokens: d.tokens } : best
  }, null)

  return {
    totals: { ...totals, activeDays: days.size, premiumRequests: round2(totals.premiumRequests), sessionMinutes: Math.round(totals.sessionMinutes) },
    days: Object.fromEntries(dates.map((date) => [date, days.get(date)])),
    hours: acc.hours,
    models: Object.fromEntries(
      [...models].sort((a, b) => b[1].requests - a[1].requests || (a[0] < b[0] ? -1 : 1)).map(([name, m]) => [name, { ...m, premiumRequests: round2(m.premiumRequests) }]),
    ),
    tools: Object.fromEntries([...tools].sort(byCountDesc)),
    initiators,
    longestSession: longest && longest.seconds >= 60 ? { minutes: Math.round(longest.seconds / 60), turns: longest.turns, date: longest.date } : null,
    longestStreak: longestStreak(dates),
    busiestDay: busiest && busiest.turns + busiest.tokens + busiest.sessions > 0 ? { date: busiest.date, turns: busiest.turns, sessions: busiest.sessions } : null,
    premiumTracked: acc.premiumTracked,
    ...(acc.hydraFusion?.prompts > 0
      ? { hydraFusion: { prompts: acc.hydraFusion.prompts, modelCalls: acc.hydraFusion.modelCalls, tiers: Object.fromEntries([...acc.hydraFusion.tiers].sort(byCountDesc)) } }
      : {}),
    ...(acc.autoRouting && acc.autoRouting.auto + acc.autoRouting.fusion > 0
      ? { autoRouting: { auto: acc.autoRouting.auto, fusion: acc.autoRouting.fusion, fusionTiers: Object.fromEntries([...acc.autoRouting.fusionTiers].sort(byCountDesc)) } }
      : {}),
  }
}

/** The exported document: only surfaces that had activity, busiest-first ordering is left to the page. */
export function buildDocument(accs, { year, now = new Date(), repos = null }) {
  const surfaces = {}
  for (const id of SURFACE_ORDER) {
    const acc = accs.surfaces.get(id)
    const body = acc ? finalizeSurface(acc) : null
    if (body) surfaces[id] = body
  }
  const result = { schema: SCHEMA, year, generatedAt: now.toISOString(), surfaces }
  if (repos) result.repos = Object.fromEntries([...repos].sort(byCountDesc).slice(0, MAX_REPOS))
  return result
}

// ───────── Aggregation: HydraFusion, Copilot Fusion, and Auto (session-state/<id>/events.jsonl) ─────────

const FUSION_LINE = '{"type":"session.fusion_'
const AUTO_LINE = '{"type":"session.auto_mode_resolved"'
const FUSION_TIER = /^[a-z0-9][a-z0-9._-]{0,39}$/
/** Auto tiers that make an Auto pick a Copilot Fusion pick. Other tiers (balance, efficiency, ...) are plain Auto. */
const COPILOT_FUSION_TIER = /^hydrafusion/

/**
 * Counts, from each session's event log, HydraFusion runs (session.fusion_*: several models draft, critique, and
 * revise one prompt) and Auto picks (session.auto_mode_resolved: one model chosen per prompt, a Copilot Fusion pick
 * when its tier is a hydrafusion tier). Only lines that start with one of those event types are parsed (everything
 * else, prompts and replies included, is skipped unread), and only the event's time, tier id, and model-call count are
 * kept. The model calls themselves are already in the session store under the real models.
 */
export async function collectRouting(stateDir, { year, timeZone, surfaceOf = () => 'cli' }, accs) {
  const zone = resolveTimeZone(timeZone)
  const { start, end } = yearBounds(year, zone)
  let sessions
  try {
    sessions = fs.readdirSync(stateDir, { withFileTypes: true })
  } catch {
    return { skipped: 0 }
  }
  const { createInterface } = await import('node:readline')
  let skipped = 0
  for (const entry of sessions) {
    if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue
    const file = path.join(stateDir, entry.name, 'events.jsonl')
    try {
      if (fs.statSync(file).mtimeMs / 1000 < start) continue
    } catch {
      continue
    }
    const found = []
    try {
      const lines = createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
      for await (const line of lines) {
        const auto = line.startsWith(AUTO_LINE)
        if (!auto && !line.startsWith(FUSION_LINE)) continue
        let event
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        const at = Date.parse(event?.timestamp) / 1000
        if (!Number.isFinite(at) || at < start || at >= end) continue
        if (auto) {
          const autoTier = typeof event?.data?.autoTier === 'string' ? event.data.autoTier : ''
          if (!COPILOT_FUSION_TIER.test(autoTier)) found.push({ kind: 'auto' })
          else found.push({ kind: 'fusionPick', tier: FUSION_TIER.test(autoTier) ? autoTier : 'other' })
          continue
        }
        const tier = typeof event?.data?.syntheticModel === 'string' && FUSION_TIER.test(event.data.syntheticModel) ? event.data.syntheticModel : 'other'
        if (event.type === 'session.fusion_resolved') found.push({ kind: 'prompt', tier })
        else if (event.type === 'session.fusion_completed') found.push({ kind: 'calls', calls: Math.max(0, Math.round(num(event?.data?.requestCount))) })
      }
    } catch {
      skipped++
      continue
    }
    if (found.length === 0) continue
    const { hydraFusion, autoRouting } = accumulatorFor(accs, surfaceOf(entry.name), true)
    for (const f of found) {
      if (f.kind === 'prompt') {
        hydraFusion.prompts++
        hydraFusion.tiers.set(f.tier, (hydraFusion.tiers.get(f.tier) ?? 0) + 1)
      } else if (f.kind === 'calls') hydraFusion.modelCalls += f.calls
      else if (f.kind === 'auto') autoRouting.auto++
      else {
        autoRouting.fusion++
        autoRouting.fusionTiers.set(f.tier, (autoRouting.fusionTiers.get(f.tier) ?? 0) + 1)
      }
    }
  }
  return { skipped }
}

// ───────── Aggregation: the session store (app + CLI + VS Code agent sessions) ─────────

/**
 * Reads aggregates only. Every query below is a GROUP BY / SUM / COUNT; no prompt, reply, summary, path, branch, or
 * command column is ever selected. Rows carry the session id so each can be routed to the surface that started it.
 * Returns the repository-name counts (a Map) when asked for them, else null.
 */
export function collectFromDatabase(db, { year, timeZone, includeRepos = false, surfaceOf = () => 'cli' }, accs) {
  const zone = resolveTimeZone(timeZone)
  const { start, end } = yearBounds(year, zone)
  const turnsCols = columnsOf(db, 'turns')
  const usageCols = columnsOf(db, 'assistant_usage_events')
  const filesCols = columnsOf(db, 'session_files')
  const hasTurns = Boolean(turnsCols?.has('timestamp') && turnsCols.has('session_id'))
  const hasUsage = Boolean(usageCols?.has('created_at') && usageCols.has('session_id') && usageCols.has('model'))
  if (!hasTurns && !hasUsage) {
    throw new ExportError(
      'This file does not look like a Copilot session store (no "turns" or "assistant_usage_events" table).\n' +
        'Check the path, or use --db to point at session-store.db.',
      EXIT.database,
    )
  }
  const hasMultiplier = Boolean(hasUsage && usageCols.has('request_multiplier'))
  const accFor = (sid) => accumulatorFor(accs, surfaceOf(sid), hasMultiplier)

  db.exec('BEGIN')
  try {
    if (hasTurns) {
      const t = `CAST(strftime('%s', timestamp) AS INTEGER)`
      const rows = db
        .prepare(
          `SELECT session_id AS sid, ${t} / ${BUCKET_SECONDS} AS q, COUNT(*) AS n,
                  SUM(CASE WHEN ${turnsCols.has('assistant_response') ? "assistant_response IS NOT NULL AND assistant_response <> ''" : '0'} THEN 1 ELSE 0 END) AS r
             FROM turns WHERE timestamp IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end} GROUP BY sid, q`,
        )
        .all()
      for (const row of rows) {
        const acc = accFor(row.sid)
        const local = localDay(row.q * BUCKET_SECONDS, zone)
        dayOf(acc, local.date).turns += num(row.n)
        acc.hours[local.weekday][local.hour] += num(row.n)
        acc.totals.turns += num(row.n)
        acc.totals.responses += num(row.r)
      }
    }

    if (hasUsage) {
      const t = `CAST(strftime('%s', created_at) AS INTEGER)`
      const col = (name) => (usageCols.has(name) ? `COALESCE(${name}, 0)` : '0')
      const inRange = `created_at IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end}`

      const perModel = db
        .prepare(
          `SELECT session_id AS sid, model, COUNT(*) AS requests, SUM(${col('input_tokens')}) AS i, SUM(${col('output_tokens')}) AS o,
                  SUM(${col('cache_read_tokens')}) AS cr, SUM(${col('cache_write_tokens')}) AS cw, SUM(${col('reasoning_tokens')}) AS rs
             FROM assistant_usage_events WHERE ${inRange} GROUP BY sid, model`,
        )
        .all()
      for (const row of perModel) {
        const acc = accFor(row.sid)
        const entry = modelOf(acc, label(row.model, 'unknown'))
        entry.requests += num(row.requests)
        entry.tokens += num(row.i) + num(row.o)
        acc.totals.modelCalls += num(row.requests)
        acc.totals.inputTokens += num(row.i)
        acc.totals.outputTokens += num(row.o)
        acc.totals.cacheReadTokens += num(row.cr)
        acc.totals.cacheWriteTokens += num(row.cw)
        acc.totals.reasoningTokens += num(row.rs)
        if (!usageCols.has('initiator')) acc.initiators.other += num(row.requests)
      }

      const perBucket = db
        .prepare(
          `SELECT session_id AS sid, ${t} / ${BUCKET_SECONDS} AS q, SUM(${col('input_tokens')} + ${col('output_tokens')}) AS tokens
             FROM assistant_usage_events WHERE ${inRange} GROUP BY sid, q`,
        )
        .all()
      for (const row of perBucket) dayOf(accFor(row.sid), localDay(row.q * BUCKET_SECONDS, zone).date).tokens += num(row.tokens)

      if (usageCols.has('initiator')) {
        const mix = db.prepare(`SELECT session_id AS sid, initiator, COUNT(*) AS n FROM assistant_usage_events WHERE ${inRange} GROUP BY sid, initiator`).all()
        for (const row of mix) {
          const key = row.initiator === 'user' ? 'user' : row.initiator === 'agent' ? 'agent' : row.initiator === 'sub-agent' ? 'subAgent' : 'other'
          accFor(row.sid).initiators[key] += num(row.n)
        }
      }

      // A premium request is one per prompt at the model's multiplier: the first top-level model call of each turn.
      if (hasMultiplier) {
        const topLevel = [
          usageCols.has('parent_tool_call_id') ? 'parent_tool_call_id IS NULL' : null,
          usageCols.has('initiator') ? "COALESCE(initiator, '') NOT IN ('sub-agent', 'compaction')" : null,
          'created_at IS NOT NULL',
        ]
          .filter(Boolean)
          .join(' AND ')
        const partition = usageCols.has('turn_index') ? 'session_id, turn_index' : 'session_id'
        const order = usageCols.has('id') ? 'id' : 'created_at'
        const premium = db
          .prepare(
            `WITH ranked AS (
               SELECT session_id AS sid, model, COALESCE(request_multiplier, 0) AS m, ${t} AS t,
                      ROW_NUMBER() OVER (PARTITION BY ${partition} ORDER BY ${order}) AS rn
                 FROM assistant_usage_events WHERE ${topLevel})
             SELECT sid, model, SUM(m) AS premium FROM ranked WHERE rn = 1 AND t >= ${start} AND t < ${end} GROUP BY sid, model`,
          )
          .all()
        for (const row of premium) {
          const acc = accFor(row.sid)
          const value = num(row.premium)
          modelOf(acc, label(row.model, 'unknown')).premiumRequests += value
          acc.totals.premiumRequests += value
        }
      }
    }

    // One row per session: when it started, and how long it was actually active (idle gaps over 30 minutes are skipped).
    const events = []
    if (hasTurns) events.push(`SELECT session_id AS sid, CAST(strftime('%s', timestamp) AS INTEGER) AS t, 1 AS is_turn FROM turns WHERE timestamp IS NOT NULL`)
    if (hasUsage) events.push(`SELECT session_id, CAST(strftime('%s', created_at) AS INTEGER), 0 FROM assistant_usage_events WHERE created_at IS NOT NULL`)
    const sessions = db
      .prepare(
        `WITH ev AS (${events.join(' UNION ALL ')}),
              gaps AS (SELECT sid, t, is_turn, t - LAG(t) OVER (PARTITION BY sid ORDER BY t) AS gap FROM ev WHERE t IS NOT NULL)
         SELECT sid, MIN(t) AS first_t, SUM(is_turn) AS turns,
                SUM(CASE WHEN gap <= ${IDLE_GAP_SECONDS} THEN gap ELSE 0 END) AS active_s
           FROM gaps GROUP BY sid HAVING MIN(t) >= ${start} AND MIN(t) < ${end}`,
      )
      .all()
    const sessionRows = []
    for (const row of sessions) {
      const acc = accFor(row.sid)
      const local = localDay(row.first_t, zone)
      dayOf(acc, local.date).sessions++
      acc.totals.sessions++
      acc.totals.sessionMinutes += num(row.active_s) / 60
      const entry = { id: String(row.sid), date: local.date, turns: num(row.turns), seconds: num(row.active_s) }
      acc.sessionRows.push(entry)
      sessionRows.push(entry)
      accs.sessionIds.add(entry.id)
    }

    if (filesCols?.has('tool_name') && filesCols.has('first_seen_at')) {
      const t = `CAST(strftime('%s', first_seen_at) AS INTEGER)`
      const sid = filesCols.has('session_id') ? 'session_id' : "''"
      const rows = db
        .prepare(
          `SELECT ${sid} AS sid, tool_name, COUNT(*) AS n FROM session_files
            WHERE first_seen_at IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end} GROUP BY sid, tool_name`,
        )
        .all()
      for (const row of rows) {
        const name = /^[A-Za-z0-9_.:-]{1,40}$/.test(String(row.tool_name ?? '')) ? String(row.tool_name) : 'other'
        const acc = accFor(row.sid)
        acc.tools.set(name, (acc.tools.get(name) ?? 0) + num(row.n))
      }
    }

    // Opt-in only: repository NAMES (never paths or branches) with how many sessions started in each.
    let repos = null
    if (includeRepos) {
      repos = new Map()
      const sessionsCols = columnsOf(db, 'sessions')
      if (sessionsCols?.has('id') && sessionsCols.has('repository')) {
        const names = new Map(db.prepare('SELECT id, repository FROM sessions WHERE repository IS NOT NULL').all().map((r) => [String(r.id), String(r.repository)]))
        for (const session of sessionRows) {
          const name = names.get(session.id)
          if (name && REPO_NAME.test(name)) repos.set(name, (repos.get(name) ?? 0) + 1)
        }
      }
    }
    return repos
  } finally {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Nothing to roll back: the read transaction already ended.
    }
  }
}

/** The one-database convenience used by tests and simple callers: collect, then build the document. */
export function aggregateUsage(db, { year, timeZone, includeRepos = false, now = new Date(), surfaceOf } = {}) {
  const accs = createAccumulators()
  const repos = collectFromDatabase(db, { year, timeZone, includeRepos, surfaceOf }, accs)
  return buildDocument(accs, { year, now, repos })
}

// ───────── Aggregation: VS Code chat logs ─────────

const posNumber = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

function modelName(id) {
  return label(String(id ?? '').split('/').filter(Boolean).pop(), 'unknown')
}

/** Keeps only the light fields of a chat request. The prompt, the reply, and everything else are never touched. */
function lightRequest(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    ts: typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp) ? raw.timestamp : null,
    model: modelName(raw.modelId),
    prompt: posNumber(raw.promptTokens),
    completion: posNumber(raw.completionTokens),
    elapsed: posNumber(raw.elapsedMs),
  }
}

/**
 * Reads one VS Code chat log. The `.jsonl` files are a log of patches (`kind` 0 = a snapshot, 1 = set a value at a
 * path, 2 = append to an array); older `.json` files are a single snapshot. Returns the session id, its creation
 * time, and one light record per request (time in ms, model name, token counts, elapsed ms).
 */
export function parseChatLog(text, { json = false } = {}) {
  let sessionId = null
  let creation = null
  let requests = []

  const snapshot = (value) => {
    if (!value || typeof value !== 'object') return
    if (typeof value.sessionId === 'string') sessionId = value.sessionId
    if (typeof value.creationDate === 'number' && Number.isFinite(value.creationDate)) creation = value.creationDate
    if (Array.isArray(value.requests)) requests = value.requests.map(lightRequest)
  }

  const apply = (op) => {
    if (!op || typeof op !== 'object') return
    const { kind, k, v } = op
    if (kind === 0) return snapshot(v)
    if (!Array.isArray(k) || k[0] !== 'requests') return
    if (kind === 1) {
      if (k.length === 1) {
        if (Array.isArray(v)) requests = v.map(lightRequest)
        return
      }
      const index = k[1]
      if (!Number.isInteger(index) || index < 0 || index >= requests.length) return
      if (k.length === 2) {
        requests[index] = lightRequest(v)
        return
      }
      const entry = requests[index]
      if (!entry || k.length !== 3) return
      if (k[2] === 'promptTokens') entry.prompt = posNumber(v)
      else if (k[2] === 'completionTokens') entry.completion = posNumber(v)
      else if (k[2] === 'elapsedMs') entry.elapsed = posNumber(v)
      else if (k[2] === 'timestamp') entry.ts = typeof v === 'number' && Number.isFinite(v) ? v : entry.ts
      else if (k[2] === 'modelId') entry.model = modelName(v)
    } else if (kind === 2 && k.length === 1 && Array.isArray(v)) {
      if (Number.isInteger(op.i) && op.i >= 0) requests.length = Math.min(requests.length, op.i)
      for (const item of v) requests.push(lightRequest(item))
    }
  }

  if (json) {
    try {
      snapshot(JSON.parse(text))
    } catch {
      // Not a readable snapshot: report no requests.
    }
  } else {
    let from = 0
    while (from < text.length) {
      let to = text.indexOf('\n', from)
      if (to === -1) to = text.length
      const line = text.slice(from, to).trim()
      from = to + 1
      if (!line) continue
      try {
        apply(JSON.parse(line))
      } catch {
        // A damaged line only loses that one change.
      }
    }
  }
  return { sessionId, creation, requests: requests.filter(Boolean) }
}

/** Every chat log under each VS Code "User" folder (workspace chats and chats opened without a folder). */
export function findChatFiles(userDirs) {
  const files = []
  const list = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return []
    }
  }
  const addFrom = (dir) => {
    for (const entry of list(dir)) if (entry.isFile() && /\.jsonl?$/i.test(entry.name)) files.push(path.join(dir, entry.name))
  }
  for (const userDir of userDirs) {
    for (const entry of list(path.join(userDir, 'workspaceStorage'))) {
      if (entry.isDirectory()) addFrom(path.join(userDir, 'workspaceStorage', entry.name, 'chatSessions'))
    }
    addFrom(path.join(userDir, 'globalStorage', 'emptyWindowChatSessions'))
  }
  return files
}

/**
 * Adds the VS Code chat requests of one year to the "vscode" surface. Each request is a prompt; its time, model,
 * and token counts are the only things read. VS Code records AI credits rather than premium requests, so premium
 * requests are not known for these. Returns how many chat sessions were counted and how many files were skipped.
 */
export function collectFromVsCode(files, { year, timeZone }, accs) {
  const zone = resolveTimeZone(timeZone)
  const { start, end } = yearBounds(year, zone)
  let sessionsCounted = 0
  let skipped = 0

  for (const file of files) {
    let parsed
    try {
      const stat = fs.statSync(file)
      if (stat.mtimeMs / 1000 < start) continue
      if (stat.size > MAX_CHAT_BYTES) {
        skipped++
        continue
      }
      parsed = parseChatLog(fs.readFileSync(file, 'utf8'), { json: /\.json$/i.test(file) })
    } catch {
      skipped++
      continue
    }

    const id = parsed.sessionId ?? `file:${path.basename(file)}`
    if (accs.sessionIds.has(id)) continue
    const all = parsed.requests
      .map((r) => ({ ...r, ts: r.ts ?? parsed.creation }))
      .filter((r) => typeof r.ts === 'number' && Number.isFinite(r.ts))
      .sort((a, b) => a.ts - b.ts)
    const inYear = all.filter((r) => r.ts / 1000 >= start && r.ts / 1000 < end)
    if (inYear.length === 0) continue

    accs.sessionIds.add(id)
    sessionsCounted++
    const acc = accumulatorFor(accs, 'vscode', false)
    let seconds = 0
    inYear.forEach((request, index) => {
      const local = localDay(request.ts / 1000, zone)
      const tokens = request.prompt + request.completion
      const day = dayOf(acc, local.date)
      day.turns++
      day.tokens += tokens
      acc.hours[local.weekday][local.hour]++
      acc.totals.turns++
      acc.totals.modelCalls++
      if (request.completion > 0) acc.totals.responses++
      acc.totals.inputTokens += request.prompt
      acc.totals.outputTokens += request.completion
      const model = modelOf(acc, request.model)
      model.requests++
      model.tokens += tokens
      acc.initiators.user++
      const next = inYear[index + 1]
      const gap = next ? (next.ts - request.ts) / 1000 : Math.min(request.elapsed / 1000, IDLE_GAP_SECONDS)
      if (gap <= IDLE_GAP_SECONDS) seconds += gap
    })

    const first = localDay(inYear[0].ts / 1000, zone)
    if (all[0] === inYear[0] || all[0].ts === inYear[0].ts) {
      dayOf(acc, first.date).sessions++
      acc.totals.sessions++
    }
    acc.totals.sessionMinutes += seconds / 60
    acc.sessionRows.push({ id, date: first.date, turns: inYear.length, seconds })
  }
  return { sessionsCounted, skipped }
}

export function isEmptyYear(usage) {
  return Object.keys(usage.surfaces).length === 0
}

// ───────── Presentation ─────────

const int = new Intl.NumberFormat('en-US')
const fmt = (n) => int.format(Math.round(n))

function compact(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e4) return `${(n / 1e3).toFixed(1)}K`
  return fmt(n)
}

function duration(minutes) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

export function summarize(usage) {
  const ids = SURFACE_ORDER.filter((id) => usage.surfaces[id])
  const all = ids.map((id) => usage.surfaces[id])
  const sum = (pick) => all.reduce((n, s) => n + pick(s), 0)

  const days = new Map()
  const models = new Map()
  for (const s of all) {
    for (const [date, d] of Object.entries(s.days)) {
      const prior = days.get(date) ?? { turns: 0, tokens: 0 }
      days.set(date, { turns: prior.turns + d.turns, tokens: prior.tokens + d.tokens })
    }
    for (const [name, m] of Object.entries(s.models)) models.set(name, (models.get(name) ?? 0) + m.requests)
  }
  const dates = [...days.keys()].sort()
  const streak = longestStreak(dates)
  const busiest = dates.reduce((best, date) => {
    const d = days.get(date)
    return !best || d.turns > best.turns || (d.turns === best.turns && d.tokens > best.tokens) ? { date, turns: d.turns, tokens: d.tokens } : best
  }, null)
  const longest = all.reduce((best, s) => (s.longestSession && (!best || s.longestSession.minutes > best.minutes) ? s.longestSession : best), null)
  const untracked = ids.filter((id) => !usage.surfaces[id].premiumTracked)
  const topModels = [...models].sort(byCountDesc).slice(0, 3).map(([name, n]) => `${name} (${fmt(n)})`)

  const rows = [
    ['Sessions', fmt(sum((s) => s.totals.sessions))],
    ['Prompts', fmt(sum((s) => s.totals.turns))],
    ['Active days', fmt(dates.length)],
    ['Tokens (in + out)', `${compact(sum((s) => s.totals.inputTokens + s.totals.outputTokens))}  (${compact(sum((s) => s.totals.cacheReadTokens))} read from cache)`],
    [
      'Premium requests (est.)',
      `about ${fmt(sum((s) => s.totals.premiumRequests))}` + (untracked.length ? `  (not recorded by ${untracked.map((id) => SURFACE_LABELS[id]).join(', ')})` : ''),
    ],
    ['Time in sessions', duration(sum((s) => s.totals.sessionMinutes))],
  ]
  if (topModels.length) rows.push(['Top models', topModels.join(', ')])
  const hydraPrompts = sum((s) => s.hydraFusion?.prompts ?? 0)
  if (hydraPrompts > 0) rows.push(['HydraFusion', `${fmt(hydraPrompts)} multi-model runs (${fmt(sum((s) => s.hydraFusion?.modelCalls ?? 0))} model calls)`])
  const fusionPicks = sum((s) => s.autoRouting?.fusion ?? 0)
  if (fusionPicks > 0) rows.push(['Copilot Fusion', `${fmt(fusionPicks)} prompts routed to a model`])
  const autoPicks = sum((s) => s.autoRouting?.auto ?? 0)
  if (autoPicks > 0) rows.push(['Auto', `${fmt(autoPicks)} prompts routed to a model`])
  if (streak) rows.push(['Longest streak', `${streak.days} days (${streak.start} to ${streak.end})`])
  if (busiest) rows.push(['Busiest day', `${busiest.date} (${fmt(busiest.turns)} prompts)`])
  if (longest) rows.push(['Longest session', `${duration(longest.minutes)}, ${fmt(longest.turns)} prompts`])
  if (usage.repos) rows.push(['Repositories listed', fmt(Object.keys(usage.repos).length)])
  const width = Math.max(...rows.map(([k]) => k.length))

  const lines = [`GitHub Copilot in ${usage.year}`, ...rows.map(([k, v]) => `  ${k.padEnd(width)}  ${v}`), '', 'By surface']
  const labelWidth = Math.max(...ids.map((id) => SURFACE_LABELS[id].length))
  for (const id of ids) {
    const s = usage.surfaces[id]
    lines.push(`  ${SURFACE_LABELS[id].padEnd(labelWidth)}  ${fmt(s.totals.turns)} prompts, ${fmt(s.totals.sessions)} sessions, ${fmt(s.totals.activeDays)} active days`)
  }
  return lines
}

export function privacyNotice(includeRepos) {
  const lines = [
    'What this file contains:',
    '  Counts and totals only, split by Copilot app, Copilot CLI, VS Code, and unlabeled app-or-CLI sessions: sessions, prompts, tokens, a premium-request',
    '  estimate, activity per day, a weekday-by-hour histogram (in this computer\'s local time; the time zone itself is',
    '  not saved), model names with their counts, file-edit tool counts, your longest streak, session, and busiest day,',
    '  and how many prompts HydraFusion, Copilot Fusion, and Auto handled (per tier).',
    'What it does NOT contain:',
    '  Your prompts, Copilot\'s replies, session titles or summaries, file names or paths, working folders,',
    '  branch names, shell commands, tokens, credentials' + (includeRepos ? ', or repository paths.' : ', or repository names.'),
    'How the surfaces are told apart: one line (client_name) of each session\'s workspace.yaml (or, if missing, the',
    '"origin" field of vscode.metadata.json, then the id and session_type of the Copilot app\'s own data.db),',
    'and from VS Code chat logs',
    'only each request\'s time, model name, and token counts. Nothing else in those files is read.',
    'HydraFusion, Copilot Fusion, and Auto: only lines of each session\'s events.jsonl that start with a Fusion or',
    'Auto event are parsed, keeping just their time, tier, and model-call count. Every other line (prompts and replies',
    'included) is skipped unparsed.',
    'It is only a file on your disk. This script makes no network requests. Open it in any text editor to check.',
  ]
  if (includeRepos) {
    lines.push(
      '',
      'WARNING: --include-repos adds repository NAMES (owner/name, no paths) with session counts.',
      'Look at the "repos" section of the file before you share it with anyone.',
    )
  }
  return lines
}

// ───────── Entry point ─────────

export async function main(argv = process.argv.slice(2), io = {}) {
  const out = io.stdout ?? ((line) => process.stdout.write(`${line}\n`))
  const err = io.stderr ?? ((line) => process.stderr.write(`${line}\n`))
  const env = io.env ?? process.env
  const now = io.now ?? new Date()
  const cwd = io.cwd ?? process.cwd()
  const home = io.home ?? os.homedir()
  let db = null
  try {
    const options = parseArgs(argv, now)
    if (options.help) {
      out(HELP)
      return EXIT.ok
    }
    const timeZone = resolveTimeZone(options.timeZone)
    const dbPath = resolveDbPath({ db: options.db, env, home })
    const outPath = path.resolve(cwd, options.out)
    if (!options.dryRun && fs.existsSync(outPath) && fs.statSync(outPath).isDirectory()) {
      throw new ExportError(`${outPath} is a folder. Give --out a file name, such as ${path.join(outPath, 'copilot-usage.json')}.`, EXIT.usage)
    }

    const vsDirs = options.vscodeDirs.length ? options.vscodeDirs.map((dir) => path.resolve(cwd, dir)) : defaultVsCodeDirs({ env, home, platform: io.platform })
    const chatFiles = options.vscode ? (io.chatFiles ?? findChatFiles(vsDirs)) : []
    const dbExists = fs.existsSync(dbPath)
    if (!dbExists && (options.db || chatFiles.length === 0)) throw missingDatabaseError(dbPath)

    const accs = createAccumulators()
    let repos = null
    if (dbExists) {
      const Database = io.Database ?? (await loadSqlite())
      out(`Reading ${dbPath} (read-only) for ${options.year}...`)
      db = openReadOnly(Database, dbPath)
      const copilotHome = path.dirname(dbPath)
      const stateDir = path.join(copilotHome, 'session-state')
      const surfaceOf = io.surfaceOf ?? createSurfaceResolver(stateDir, readAppSessionTypes(Database, path.join(copilotHome, 'data.db')))
      try {
        repos = collectFromDatabase(db, { year: options.year, timeZone, includeRepos: options.includeRepos, surfaceOf }, accs)
      } catch (error) {
        throw friendlyDatabaseError(error, dbPath)
      }
      await collectRouting(stateDir, { year: options.year, timeZone, surfaceOf }, accs)
    }
    if (chatFiles.length > 0) {
      out(`Reading ${fmt(chatFiles.length)} VS Code chat ${chatFiles.length === 1 ? 'log' : 'logs'} (read-only)...`)
      const { skipped } = collectFromVsCode(chatFiles, { year: options.year, timeZone }, accs)
      if (skipped > 0) out(`Skipped ${fmt(skipped)} chat ${skipped === 1 ? 'log' : 'logs'} that could not be read.`)
    }

    const usage = buildDocument(accs, { year: options.year, now, repos })
    if (isEmptyYear(usage)) {
      const years = db ? yearsWithActivity(db) : []
      const hint = years.length ? `\nThe session store has activity in: ${years.join(', ')}. Try --year ${years[years.length - 1]}.` : ''
      throw new ExportError(`No Copilot activity found for ${options.year}, so nothing was written.${hint}`, EXIT.empty)
    }

    out('')
    for (const line of summarize(usage)) out(line)
    out('')
    for (const line of privacyNotice(options.includeRepos)) out(line)
    out('')

    if (options.dryRun) {
      out('Dry run: nothing was written.')
      return EXIT.ok
    }
    try {
      // mkdirSync(recursive) on a Windows drive root such as G:\ throws EPERM even though the root exists.
      const outDir = path.dirname(outPath)
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })
      fs.writeFileSync(outPath, `${JSON.stringify(usage, null, 2)}\n`)
    } catch (error) {
      const denied = error?.code === 'EACCES' || error?.code === 'EPERM'
      const hint = denied ? `\nRun it from a folder you can write to, such as your home folder (cd ~), or pass --out with a path there.` : ''
      throw new ExportError(`Could not write ${outPath}: ${error?.message ?? error}${hint}`, EXIT.failed)
    }
    out(`Wrote ${outPath}`)
    out('Next: open GitHub Flashback and drop this file on the "Add AI usage (optional)" drop zone under the username box.')
    return EXIT.ok
  } catch (error) {
    if (error instanceof ExportError) {
      err(`Error: ${error.message}`)
      return error.exitCode
    }
    err(`Unexpected error: ${error?.message ?? error}`)
    return EXIT.failed
  } finally {
    try {
      db?.close()
    } catch {
      // Already closed.
    }
  }
}

function isMainModule() {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    if (import.meta.url === pathToFileURL(entry).href) return true
    const a = fs.realpathSync(fileURLToPath(import.meta.url))
    const b = fs.realpathSync(entry)
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
  } catch {
    return false
  }
}

if (isMainModule()) {
  process.exitCode = await main()
}
