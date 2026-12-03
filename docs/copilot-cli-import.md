# Copilot CLI import (optional, local-only)

GitHub's public APIs say very little about how you use the **Copilot CLI**. The CLI does, however,
keep a history on your own machine. This optional importer turns that history into a small,
**aggregate-only** JSON file that you can drop into GitHub Wrapped to see your year with the CLI.

- **Opt-in.** Nothing happens unless you run the script yourself and drop the file in.
- **Local-only.** The script makes no network calls. The page parses the file in your browser and
  never uploads it, never sends it anywhere and (by default) never stores it.
- **Aggregates only.** Counts, totals and histograms. No prompts, no responses, no file paths, no
  summaries, no branch names. Repository names are off unless you ask for them.

## Quick start

From a clone of this repository:

```sh
node scripts/export-copilot-usage.mjs --year 2026
```

No clone? The script is one self-contained file with no dependencies:

```sh
# macOS / Linux
curl -fsSLO https://raw.githubusercontent.com/jamesmontemagno/wrapped/main/scripts/export-copilot-usage.mjs && node export-copilot-usage.mjs --year 2026
```

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/jamesmontemagno/wrapped/main/scripts/export-copilot-usage.mjs -OutFile export-copilot-usage.mjs; node export-copilot-usage.mjs --year 2026
```

It writes `copilot-cli-usage.json` next to where you ran it. Open the **Copilot CLI** section of
your Wrapped page and drop the file on the card, pick it with the file chooser, or paste its
contents. You can also try it with the synthetic **Try an example** button first.

> Prefer to read before you run? The script is a single, commented file:
> [`scripts/export-copilot-usage.mjs`](../scripts/export-copilot-usage.mjs).

## Requirements

- **Node.js 24 or newer** is recommended. Node 22.13+ and 23.4+ also work (they ship the built-in
  `node:sqlite` module without a flag). Older versions print a friendly message and exit.
- No `npm install`, no native modules, no extra tools.
- Works on Windows, macOS and Linux.

## Options

| Flag | Default | What it does |
| --- | --- | --- |
| `--year <yyyy>` | current year | Calendar year to summarise. |
| `--out <file>` | `./copilot-cli-usage.json` | Where to write the JSON. |
| `--db <file>` | `$COPILOT_HOME/session-store.db`, else `~/.copilot/session-store.db` | Session store to read. |
| `--tz <zone>` | your system time zone | IANA zone used for days and hours, e.g. `America/Los_Angeles`. |
| `--include-repos` | off | Also include repository **names** (`owner/name`) with session counts. Prints a warning. |
| `--dry-run` | off | Print the human summary and write **nothing**. |
| `--help` | | Show usage. |

Use `--dry-run` first if you simply want to see the numbers.

## What the script reads

It opens `session-store.db` **strictly read-only** (the SQLite `readOnly` flag plus `query_only`),
inside a transaction that is always rolled back. It never writes to the database, and it never
touches any other file in the CLI's folder. Only four tables are read, and only through
`COUNT`, `SUM`, `MIN`, `MAX` and `GROUP BY` queries: rows are never loaded wholesale.

| Table | Used for |
| --- | --- |
| `sessions` | How many sessions started on each day (and, with `--include-repos`, the repository name). |
| `turns` | Prompt and response **counts** and their timestamps. The text columns (`user_message`, `assistant_response`) are never selected. |
| `assistant_usage_events` | Model name, token counts, request multipliers, request initiator, durations and timestamps. |
| `session_files` | The name of the edit tool (`create`, `edit`, `apply_patch`) and a count. The `file_path` column is never selected. |

## What the file contains

| Included | Details |
| --- | --- |
| Totals | Sessions, prompts (user turns), responses, active days, model calls, tokens (input, output, cache read, cache write, reasoning), premium-request estimate, active minutes. |
| Per-day counts | `YYYY-MM-DD` → sessions, prompts, tokens. |
| Hour-of-week histogram | 7 × 24 counts, Sunday first, in your local time. |
| Models | Model name → requests, tokens, premium requests. |
| Tools | File-edit tool name → count. |
| Initiators | How many model calls came from you, the agent, sub-agents, or other. |
| Highlights | Longest session (active minutes, prompts, date), longest streak, busiest day. |
| `generatedAt` | When you ran the script. |

## What the file never contains

- Prompts, responses, or any message text
- Session summaries or titles
- File paths, working directories, or commands
- Branch names or commit information
- Repository names or URLs (**unless** you pass `--include-repos`)
- Your name, username, e-mail, machine name or time zone
- Anything from tables other than the four above

### About `--include-repos`

With `--include-repos` the file gains a `repos` object: up to 25 `owner/name` entries with a session
count. Names are **not** paths, but a name can still be sensitive (private repositories, client
work). The script prints a warning and the importer shows them back to you. Leave the flag off if in
doubt, since nothing in the Wrapped page needs it.

## Inspect it before you drop it

The output is plain, pretty-printed JSON, around 20 KB for a busy year. Open it in any editor, or:

```sh
node scripts/export-copilot-usage.mjs --dry-run      # human-readable summary, writes nothing
node -e "console.log(Object.keys(JSON.parse(require('fs').readFileSync('copilot-cli-usage.json','utf8'))))"
```

If you can read every field in the [schema reference](#schema-reference) below and nothing else
appears, you are looking at exactly what the importer sees. The importer is also strict: it keeps
an allow-list of keys and drops everything else (it tells you if it left something out), clamps
numbers and strings, and refuses files over 2 MB, or with more than 366 days.

## How the page treats the file

- Parsed and validated **in your browser**. There is no upload, request or analytics call involved.
- Held **in memory only** by default. Reload the page and it is gone.
- **Remember on this device** is a checkbox that is **off** by default. If you turn it on, the
  validated aggregate (not the raw file) is saved to this browser's `localStorage` under the key
  `github-wrapped.copilot-cli.v1`. The **Forget** button removes it right away.
- The **Try an example** data is synthetic. It is generated in code and is never derived from
  anyone's real history, and it is never saved.

## How the numbers are worked out

- **Days and hours** use your system time zone (override with `--tz`). Events are grouped by UTC
  quarter-hour in SQL and then converted to local time, so daylight-saving changes are handled
  properly. The time zone is not written to the file.
- **Sessions** are counted on the local day of their first recorded activity.
- **Prompts** are rows in `turns`; **responses** are turns whose assistant reply is not empty (the
  script only tests that the column is non-empty, and never selects its text).
- **Active days** are days with at least one session, prompt or token recorded.
- **Premium requests** are an *estimate*: for each prompt, the multiplier of the first top-level
  model call is added up. Sub-agent and compaction calls, and calls made by tools, are excluded,
  because the CLI stores a multiplier on every call and a plain sum would count one prompt many
  times. Your GitHub billing page is the source of truth.
- **Active time** adds up the gaps between consecutive events that are 30 minutes or shorter.
  **Longest session** is the one with the most active time (reported only if it is at least a
  minute).
- **Longest streak** and **busiest day** come from the per-day counts.
- **Tools** only covers file-edit tools; the CLI does not record other tool names in a table the
  script reads.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| "This script needs Node.js 22.13 or newer" (exit 5) | Install Node 24 (LTS) from <https://nodejs.org> and re-run. Check with `node --version`. |
| "Could not find the Copilot CLI session store" (exit 3) | Use the Copilot CLI at least once. If you keep the CLI's folder elsewhere set `COPILOT_HOME`, or pass `--db <path to session-store.db>`. |
| "The session store is locked by another program" (exit 3) | A CLI session may be writing. Close it and retry, or copy `session-store.db` (plus `session-store.db-wal` and `session-store.db-shm` if present) to another folder and pass that copy with `--db`. The original is never modified. |
| "No Copilot CLI activity in 2026" (exit 4) | The message lists the years that do have activity. Re-run with `--year`. |
| `--out` is a folder | Give it a file name such as `--out usage.json`. |
| The page says the file is not recognised | Make sure it is the file the script wrote (`"schema": "github-wrapped.copilot-cli/1"`), unedited. The page lists exactly what it did not like. |
| Hours look off by a few hours | Re-run with `--tz <your zone>`, e.g. `--tz Europe/London`. |
| Windows path with spaces | Quote it: `--out "C:\Users\me\Desktop\usage.json"`. |

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success (including `--dry-run`). |
| `1` | Unexpected failure. |
| `2` | Bad arguments. |
| `3` | Database missing, unreadable, locked or not a Copilot CLI session store. |
| `4` | No activity in the requested year. Nothing is written. |
| `5` | Environment: Node is too old or lacks `node:sqlite`. |

## Schema reference

`schema` is `github-wrapped.copilot-cli/1`. Everything else:

```jsonc
{
  "schema": "github-wrapped.copilot-cli/1",
  "year": 2026,
  "generatedAt": "2026-12-03T10:15:00.000Z",
  "totals": {
    "sessions": 0, "turns": 0, "responses": 0, "activeDays": 0, "modelCalls": 0,
    "inputTokens": 0, "outputTokens": 0, "cacheReadTokens": 0, "cacheWriteTokens": 0,
    "reasoningTokens": 0, "premiumRequests": 0, "sessionMinutes": 0
  },
  "days":   { "2026-03-14": { "sessions": 2, "turns": 31, "tokens": 1200000 } },
  "hours":  [[0, 0, 0 /* ...24 values */] /* ...7 rows, Sunday first */],
  "models": { "model-name": { "requests": 0, "tokens": 0, "premiumRequests": 0 } },
  "tools":  { "edit": 0, "create": 0, "apply_patch": 0 },
  "initiators": { "user": 0, "agent": 0, "subAgent": 0, "other": 0 },
  "longestSession": { "minutes": 0, "turns": 0, "date": "2026-03-14" },   // or null
  "longestStreak": 0,
  "busiestDay": { "date": "2026-03-14", "turns": 0, "sessions": 0 },      // or null
  "repos": { "owner/name": 0 }                                            // only with --include-repos
}
```

Limits enforced by the importer: file ≤ 2 MB; ≤ 366 days; ≤ 200 models; ≤ 100 tools; ≤ 100 repos;
names ≤ 64 characters; counts are non-negative whole numbers (the premium estimate may be
fractional); years between 2020 and 2100; dates must be real calendar dates inside the stated
year. Unknown keys are dropped. Derived values (`activeDays`, `longestStreak`, `busiestDay`) are
recomputed from the per-day counts rather than trusted.

## Questions you might have

**Does this send my data to GitHub or to this site's server?** No. The script has no network code,
and the page parses the file in your browser. You can verify it in your browser's network tab.

**Can I edit the JSON?** Yes, it is your file. The importer validates whatever you drop.

**Will this change my Copilot CLI history?** No. The database is opened read-only and is never
written to.
