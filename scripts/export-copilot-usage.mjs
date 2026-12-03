#!/usr/bin/env node
/**
 * GitHub Wrapped: Copilot CLI usage exporter.
 *
 * Reads the Copilot CLI's local session store (a SQLite file on YOUR machine, opened read-only) and writes a small
 * JSON file of AGGREGATE numbers: counts, totals, per-day activity, a weekday x hour histogram, model names and
 * tool counts. You then drop that file onto the Copilot CLI card on the GitHub Wrapped site, where it is read
 * entirely in your browser. Nothing is uploaded and no network request is made by this script.
 *
 * Never exported (unless you opt in to repository NAMES with --include-repos): prompts, replies, session titles or
 * summaries, file paths, working directories, branch names, commands, tokens or credentials.
 *
 * Needs Node.js 22.13+ (Node 24 LTS recommended) for the built-in `node:sqlite` module. No npm packages.
 *
 *   node scripts/export-copilot-usage.mjs [--year 2026] [--out copilot-cli-usage.json] [--db <path>]
 *                                         [--tz <IANA zone>] [--include-repos] [--dry-run]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const SCHEMA = 'github-wrapped.copilot-cli/1'

export const EXIT = Object.freeze({ ok: 0, failed: 1, usage: 2, database: 3, empty: 4, environment: 5 })

/** Gaps between events longer than this are idle time and are not counted as session time. */
const IDLE_GAP_SECONDS = 30 * 60
/** Events are bucketed by UTC quarter hour so every real-world UTC offset converts exactly to a local hour. */
const BUCKET_SECONDS = 15 * 60
const MAX_REPOS = 25
const REPO_NAME = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+){1,2}$/

export class ExportError extends Error {
  constructor(message, exitCode = EXIT.failed) {
    super(message)
    this.name = 'ExportError'
    this.exitCode = exitCode
  }
}

// ───────── Arguments and paths ─────────

export const HELP = `Export your Copilot CLI usage as a small, private JSON summary for GitHub Wrapped.

Usage:
  node export-copilot-usage.mjs [options]

Options:
  --year <yyyy>     Calendar year to summarise (default: the current year)
  --out <file>      Where to write the JSON (default: ./copilot-cli-usage.json)
  --db <file>       Path to the session store (default: $COPILOT_HOME/session-store.db,
                    or ~/.copilot/session-store.db)
  --tz <zone>       IANA time zone used for days and hours, e.g. America/Los_Angeles
                    (default: this computer's time zone; the zone is not written to the file)
  --include-repos   Also list repository NAMES with session counts (never paths). Off by default.
  --dry-run         Print the summary and write nothing
  -h, --help        Show this help

Reads the database read-only. Makes no network requests. Needs Node.js 22.13 or newer.`

export function parseArgs(argv, now = new Date()) {
  const options = {
    year: now.getFullYear(),
    out: 'copilot-cli-usage.json',
    db: null,
    timeZone: null,
    includeRepos: false,
    dryRun: false,
    help: false,
  }
  const takesValue = new Set(['--year', '--out', '--db', '--tz'])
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
    else options.timeZone = value
  }
  return options
}

/** Where the Copilot CLI keeps its session store: `--db`, else `$COPILOT_HOME`, else `~/.copilot`. */
export function resolveDbPath({ db, env = process.env, home = os.homedir() } = {}) {
  if (db) return path.resolve(db)
  const base = env.COPILOT_HOME ? path.resolve(env.COPILOT_HOME) : path.join(home, '.copilot')
  return path.join(base, 'session-store.db')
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

export function openReadOnly(Database, dbPath) {
  let stat
  try {
    stat = fs.statSync(dbPath)
  } catch {
    throw new ExportError(
      `Could not find the Copilot CLI session store at:\n  ${dbPath}\n` +
        'Use the Copilot CLI at least once first, or point to the file with --db <path>\n' +
        '(if you moved the CLI folder, set the COPILOT_HOME environment variable).',
      EXIT.database,
    )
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
        'Close any running Copilot CLI sessions and try again. If it keeps happening, copy session-store.db\n' +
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

// ───────── Aggregation ─────────

/**
 * Reads aggregates only. Every query below is a GROUP BY / SUM / COUNT; no prompt, reply, summary, path, branch or
 * command column is ever selected. Returns the JSON document (a plain object).
 */
export function aggregateUsage(db, { year, timeZone, includeRepos = false, now = new Date() }) {
  const zone = resolveTimeZone(timeZone)
  const { start, end } = yearBounds(year, zone)
  const turnsCols = columnsOf(db, 'turns')
  const usageCols = columnsOf(db, 'assistant_usage_events')
  const filesCols = columnsOf(db, 'session_files')
  const hasTurns = Boolean(turnsCols?.has('timestamp') && turnsCols.has('session_id'))
  const hasUsage = Boolean(usageCols?.has('created_at') && usageCols.has('session_id') && usageCols.has('model'))
  if (!hasTurns && !hasUsage) {
    throw new ExportError(
      'This file does not look like a Copilot CLI session store (no "turns" or "assistant_usage_events" table).\n' +
        'Check the path, or use --db to point at session-store.db.',
      EXIT.database,
    )
  }

  const days = new Map()
  const day = (date) => {
    let entry = days.get(date)
    if (!entry) days.set(date, (entry = { sessions: 0, turns: 0, tokens: 0 }))
    return entry
  }
  const hours = Array.from({ length: 7 }, () => new Array(24).fill(0))
  const totals = {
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
  }
  const models = new Map()
  const model = (name) => {
    let entry = models.get(name)
    if (!entry) models.set(name, (entry = { requests: 0, tokens: 0, premiumRequests: 0 }))
    return entry
  }
  const tools = new Map()
  const initiators = { user: 0, agent: 0, subAgent: 0, other: 0 }
  const sessionRows = []

  db.exec('BEGIN')
  try {
    if (hasTurns) {
      const t = `CAST(strftime('%s', timestamp) AS INTEGER)`
      const rows = db
        .prepare(
          `SELECT ${t} / ${BUCKET_SECONDS} AS q, COUNT(*) AS n,
                  SUM(CASE WHEN ${turnsCols.has('assistant_response') ? "assistant_response IS NOT NULL AND assistant_response <> ''" : '0'} THEN 1 ELSE 0 END) AS r
             FROM turns WHERE timestamp IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end} GROUP BY q`,
        )
        .all()
      for (const row of rows) {
        const local = localDay(row.q * BUCKET_SECONDS, zone)
        day(local.date).turns += num(row.n)
        hours[local.weekday][local.hour] += num(row.n)
        totals.turns += num(row.n)
        totals.responses += num(row.r)
      }
    }

    if (hasUsage) {
      const t = `CAST(strftime('%s', created_at) AS INTEGER)`
      const col = (name) => (usageCols.has(name) ? `COALESCE(${name}, 0)` : '0')
      const inRange = `created_at IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end}`

      const perModel = db
        .prepare(
          `SELECT model, COUNT(*) AS requests, SUM(${col('input_tokens')}) AS i, SUM(${col('output_tokens')}) AS o,
                  SUM(${col('cache_read_tokens')}) AS cr, SUM(${col('cache_write_tokens')}) AS cw, SUM(${col('reasoning_tokens')}) AS rs
             FROM assistant_usage_events WHERE ${inRange} GROUP BY model`,
        )
        .all()
      for (const row of perModel) {
        const entry = model(label(row.model, 'unknown'))
        entry.requests += num(row.requests)
        entry.tokens += num(row.i) + num(row.o)
        totals.modelCalls += num(row.requests)
        totals.inputTokens += num(row.i)
        totals.outputTokens += num(row.o)
        totals.cacheReadTokens += num(row.cr)
        totals.cacheWriteTokens += num(row.cw)
        totals.reasoningTokens += num(row.rs)
      }

      const perBucket = db
        .prepare(
          `SELECT ${t} / ${BUCKET_SECONDS} AS q, SUM(${col('input_tokens')} + ${col('output_tokens')}) AS tokens
             FROM assistant_usage_events WHERE ${inRange} GROUP BY q`,
        )
        .all()
      for (const row of perBucket) day(localDay(row.q * BUCKET_SECONDS, zone).date).tokens += num(row.tokens)

      if (usageCols.has('initiator')) {
        const mix = db.prepare(`SELECT initiator, COUNT(*) AS n FROM assistant_usage_events WHERE ${inRange} GROUP BY initiator`).all()
        for (const row of mix) {
          const key = row.initiator === 'user' ? 'user' : row.initiator === 'agent' ? 'agent' : row.initiator === 'sub-agent' ? 'subAgent' : 'other'
          initiators[key] += num(row.n)
        }
      } else initiators.other = totals.modelCalls

      // A premium request is one per prompt at the model's multiplier: the first top-level model call of each turn.
      if (usageCols.has('request_multiplier')) {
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
               SELECT model, COALESCE(request_multiplier, 0) AS m, ${t} AS t,
                      ROW_NUMBER() OVER (PARTITION BY ${partition} ORDER BY ${order}) AS rn
                 FROM assistant_usage_events WHERE ${topLevel})
             SELECT model, SUM(m) AS premium FROM ranked WHERE rn = 1 AND t >= ${start} AND t < ${end} GROUP BY model`,
          )
          .all()
        for (const row of premium) {
          const value = num(row.premium)
          model(label(row.model, 'unknown')).premiumRequests += value
          totals.premiumRequests += value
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
    for (const row of sessions) {
      const local = localDay(row.first_t, zone)
      day(local.date).sessions++
      totals.sessions++
      totals.sessionMinutes += num(row.active_s) / 60
      sessionRows.push({ id: String(row.sid), date: local.date, turns: num(row.turns), seconds: num(row.active_s) })
    }

    if (filesCols?.has('tool_name') && filesCols.has('first_seen_at')) {
      const t = `CAST(strftime('%s', first_seen_at) AS INTEGER)`
      const rows = db
        .prepare(`SELECT tool_name, COUNT(*) AS n FROM session_files WHERE first_seen_at IS NOT NULL AND ${t} >= ${start} AND ${t} < ${end} GROUP BY tool_name`)
        .all()
      for (const row of rows) {
        const name = /^[A-Za-z0-9_.:-]{1,40}$/.test(String(row.tool_name ?? '')) ? String(row.tool_name) : 'other'
        tools.set(name, (tools.get(name) ?? 0) + num(row.n))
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

    for (const [date, entry] of days) if (!entry.sessions && !entry.turns && !entry.tokens) days.delete(date)
    totals.activeDays = days.size
    totals.premiumRequests = Math.round(totals.premiumRequests * 100) / 100
    totals.sessionMinutes = Math.round(totals.sessionMinutes)

    const dates = [...days.keys()].sort()
    const longest = sessionRows.reduce((best, s) => (!best || s.seconds > best.seconds || (s.seconds === best.seconds && s.turns > best.turns) ? s : best), null)
    const busiest = dates.reduce((best, date) => {
      const d = days.get(date)
      return !best || d.turns > best.turns || (d.turns === best.turns && d.tokens > best.tokens) ? { date, sessions: d.sessions, turns: d.turns, tokens: d.tokens } : best
    }, null)

    const byCountDesc = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)
    const result = {
      schema: SCHEMA,
      year,
      generatedAt: now.toISOString(),
      totals,
      days: Object.fromEntries(dates.map((date) => [date, days.get(date)])),
      hours,
      models: Object.fromEntries(
        [...models].sort((a, b) => b[1].requests - a[1].requests || (a[0] < b[0] ? -1 : 1)).map(([name, m]) => [name, { ...m, premiumRequests: Math.round(m.premiumRequests * 100) / 100 }]),
      ),
      tools: Object.fromEntries([...tools].sort(byCountDesc)),
      initiators,
      longestSession: longest && longest.seconds >= 60 ? { minutes: Math.round(longest.seconds / 60), turns: longest.turns, date: longest.date } : null,
      longestStreak: longestStreak(dates),
      busiestDay: busiest && busiest.turns + busiest.tokens + busiest.sessions > 0 ? { date: busiest.date, turns: busiest.turns, sessions: busiest.sessions } : null,
    }
    if (repos) result.repos = Object.fromEntries([...repos].sort(byCountDesc).slice(0, MAX_REPOS))
    return result
  } finally {
    try {
      db.exec('ROLLBACK')
    } catch {
      // Nothing to roll back: the read transaction already ended.
    }
  }
}

export function isEmptyYear(usage) {
  return usage.totals.turns === 0 && usage.totals.modelCalls === 0 && usage.totals.sessions === 0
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
  const t = usage.totals
  const topModels = Object.entries(usage.models).slice(0, 3).map(([name, m]) => `${name} (${fmt(m.requests)})`)
  const rows = [
    ['Sessions', fmt(t.sessions)],
    ['Prompts', fmt(t.turns)],
    ['Model calls', fmt(t.modelCalls)],
    ['Active days', fmt(t.activeDays)],
    ['Tokens (in + out)', `${compact(t.inputTokens + t.outputTokens)}  (${compact(t.cacheReadTokens)} read from cache)`],
    ['Premium requests (est.)', `about ${fmt(t.premiumRequests)}`],
    ['Time in sessions', duration(t.sessionMinutes)],
  ]
  if (topModels.length) rows.push(['Top models', topModels.join(', ')])
  if (usage.longestStreak) rows.push(['Longest streak', `${usage.longestStreak.days} days (${usage.longestStreak.start} to ${usage.longestStreak.end})`])
  if (usage.busiestDay) rows.push(['Busiest day', `${usage.busiestDay.date} (${fmt(usage.busiestDay.turns)} prompts)`])
  if (usage.longestSession) rows.push(['Longest session', `${duration(usage.longestSession.minutes)}, ${fmt(usage.longestSession.turns)} prompts`])
  if (usage.repos) rows.push(['Repositories listed', fmt(Object.keys(usage.repos).length)])
  const width = Math.max(...rows.map(([k]) => k.length))
  return [`Copilot CLI in ${usage.year}`, ...rows.map(([k, v]) => `  ${k.padEnd(width)}  ${v}`)]
}

export function privacyNotice(includeRepos) {
  const lines = [
    'What this file contains:',
    '  Counts and totals only: sessions, prompts, tokens, premium-request estimate, activity per day,',
    '  a weekday-by-hour histogram (in this computer\'s local time; the time zone itself is not saved),',
    '  model names with their counts, file-edit tool counts, and your longest streak, session and busiest day.',
    'What it does NOT contain:',
    '  Your prompts, Copilot\'s replies, session titles or summaries, file names or paths, working folders,',
    '  branch names, shell commands, tokens or credentials' + (includeRepos ? ', or repository paths.' : ', or repository names.'),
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
  let db = null
  try {
    const options = parseArgs(argv, now)
    if (options.help) {
      out(HELP)
      return EXIT.ok
    }
    const timeZone = resolveTimeZone(options.timeZone)
    const dbPath = resolveDbPath({ db: options.db, env, home: io.home ?? os.homedir() })
    const outPath = path.resolve(cwd, options.out)
    if (!options.dryRun && fs.existsSync(outPath) && fs.statSync(outPath).isDirectory()) {
      throw new ExportError(`${outPath} is a folder. Give --out a file name, such as ${path.join(outPath, 'copilot-cli-usage.json')}.`, EXIT.usage)
    }

    const Database = io.Database ?? (await loadSqlite())
    out(`Reading ${dbPath} (read-only) for ${options.year}...`)
    db = openReadOnly(Database, dbPath)
    let usage
    try {
      usage = aggregateUsage(db, { year: options.year, timeZone, includeRepos: options.includeRepos, now })
    } catch (error) {
      throw friendlyDatabaseError(error, dbPath)
    }

    if (isEmptyYear(usage)) {
      const years = yearsWithActivity(db)
      const hint = years.length ? `\nThis session store has activity in: ${years.join(', ')}. Try --year ${years[years.length - 1]}.` : ''
      throw new ExportError(`No Copilot CLI activity found for ${options.year}, so nothing was written.${hint}`, EXIT.empty)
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
      fs.mkdirSync(path.dirname(outPath), { recursive: true })
      fs.writeFileSync(outPath, `${JSON.stringify(usage, null, 2)}\n`)
    } catch (error) {
      throw new ExportError(`Could not write ${outPath}: ${error?.message ?? error}`, EXIT.failed)
    }
    out(`Wrote ${outPath}`)
    out('Next: open GitHub Wrapped, find "Your Copilot CLI year" and drop this file on it.')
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
