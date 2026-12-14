# Copilot export (app, CLI, and VS Code)

GitHub's public data can't see how you use Copilot day to day. Your own computer can: the **Copilot app**, the
**Copilot CLI**, and **Copilot in VS Code** all keep local history. This optional step turns that history into a small
JSON file of aggregate numbers, which you drop on GitHub Flashback. It is blended into your stats, dashboard, video, and
cards, and it unlocks a few Copilot-only downloads.

Nothing leaves your machine. The script makes no network requests, and the site reads the file in your browser.

## Make the file

Choose **AI usage** and expand **Export your usage**, then choose **PowerShell** or **Bash** to copy the command for your selected year.
Both use Node.js 22.13 or newer (Node 24 LTS recommended); no npm packages are needed.

```bash
# macOS / Linux
curl -fsSLO https://raw.githubusercontent.com/jamesmontemagno/github-flashback/main/scripts/export-copilot-usage.mjs && node export-copilot-usage.mjs --year 2026
```

```powershell
# PowerShell
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/jamesmontemagno/github-flashback/main/scripts/export-copilot-usage.mjs' -OutFile 'export-copilot-usage.mjs' -UseBasicParsing -ErrorAction Stop; if ($?) { node export-copilot-usage.mjs --year 2026 }
```

Working from a clone of this repo, run `node scripts/export-copilot-usage.mjs --year 2026` instead.

It writes `copilot-usage.json` in the current folder, about 60 KB for a busy year. Add `--dry-run` first to see the
summary and write nothing. The file is plain text: open it in any editor to check it.

### Options

| Option | What it does |
| --- | --- |
| `--year <yyyy>` | Calendar year to summarise. Defaults to the current year. |
| `--out <file>` | Where to write the JSON. Defaults to `./copilot-usage.json`. |
| `--db <file>` | The Copilot session store. The Copilot app and the CLI share it. Defaults to `$COPILOT_HOME/session-store.db`, or `~/.copilot/session-store.db`. |
| `--vscode-dir <dir>` | A VS Code `User` folder to read chat logs from. Repeat it for more than one. Defaults to the standard Code and Code - Insiders folders. |
| `--no-vscode` | Skip VS Code completely. |
| `--tz <zone>` | IANA time zone for days and hours, such as `America/Los_Angeles`. Defaults to this computer's zone; the zone itself is not written to the file. |
| `--include-repos` | Also list repository **names** with session counts (never paths). Off by default. |
| `--dry-run` | Print the summary and write nothing. |

### What it reads

| Surface | Where it comes from | What is read |
| --- | --- | --- |
| Copilot app | The session store | Per-session counts, models, tool names, and token totals. One line (`client_name`) of each session's `workspace.yaml` tells the app and the CLI apart. When that line is missing, the app's own `data.db` (next to the session store) settles it: only each session's **id and `session_type`** are read. |
| Copilot CLI | The same session store | The same numbers, attributed to the CLI. CLI sessions the app picked up (`session_type` `cli_session`) count here too. |
| VS Code | Chat logs in VS Code's own `User` folder | Only each request's **time, model name, token counts, and elapsed time**. Prompts and replies are never read. |
| App or CLI (unlabeled) | The same session store | Sessions with no `client_name` (older versions did not write one) that the app's database does not list either, for example CLI sessions from before `client_name` existed or app sessions you deleted. They are not guessed. |
| SDK and other | The same session store | Sessions from other clients, grouped together. |

**HydraFusion, Copilot Fusion, and Auto.** The session store only records the model that actually ran, so the script
also scans each session's `session-state/<id>/events.jsonl`. Only lines that start with a `session.fusion_*` event
(HydraFusion: several models draft, critique, and revise one prompt) or a `session.auto_mode_resolved` event (Auto
picks one model; when the pick's tier is `hydrafusion` or `hydrafusion-max` it counts as a Copilot Fusion pick) are
parsed, and only their time, tier id, and model-call count are kept. Every other line, prompts and replies included,
is skipped without being parsed. The report adds all three into one "Copilot Fusion & Auto" stat.

The database is opened read-only. The script exits with code `0` on success, `2` for a bad option, `3` for a database
problem, `4` if there was no activity in the year, and `5` if Node is too old.

### What is never exported

Prompts, replies, session titles or summaries, file names or paths, working folders, branch names, shell commands, tokens,
and credentials. Repository names are included only if you pass `--include-repos`.

## Not using Copilot? Use the prompt

Claude Code, Codex, OpenClaw, Gemini CLI, and most other coding agents also keep local history, in their own formats.
Choose **Prompt** under **AI usage** → **Export your usage**, copy the prompt for your selected year, and paste it into the coding
agent on your computer. Review any permissions the agent requests. You can also copy the text between the lines in
[`prompts/export-agent-usage.md`](../prompts/export-agent-usage.md), replacing `YEAR` with the year you want.
The prompt asks the agent to read **only its own** history (never another tool's folders), read-only with a small local script,
and writes `agent-usage.<harness>.jsonl`, such as `agent-usage.claude-code.jsonl`: a header line, then one line per session per local day with counts only (prompts, model
calls, tokens, models, file-edit tool counts, active minutes, and the local start time with no time zone). It asks for
no prompts, replies, titles, paths, repository names, commands, or credentials in the export, and no network requests.
Your agent may use a cloud model, so review its permissions and privacy settings before running the prompt.

To include several agents, run the same prompt in each one, including Copilot if desired, then select all the same-year
`agent-usage.*.jsonl` files on the drop zone at once. Copilot app and CLI share a history, so run the prompt in only one
of them. A new import replaces the previous selection. Or give any one agent the merge prompt at the end of the same
page: it joins the exported files (and
nothing else) into one `agent-usage.jsonl`, keeping each agent's header. The page refuses a merge that would double
count: two exports from the same harness, exports for different years, or the same surface in two exports. A
`copilot-usage.json` from the script must be loaded on its own; it cannot be combined with agent JSONL files. The page
adds the selected export up in your browser (totals, streaks, busiest day, and weekday-by-hour rhythm) and shows each
harness by name, such as Claude Code or Codex, next to any Copilot surfaces.
The line format is `github-wrapped.agent-usage/1`; [`prompts/agent-usage.schema.json`](../prompts/agent-usage.schema.json)
is its JSON Schema. Its `$id` is a permanent identifier, not a download link, so it retains the original repository name.
Fields outside the schema are ignored, never read.

An agent following a prompt is less exact than the script, so for Copilot the script is still the better choice.

## One caveat: premium requests

The Copilot app and the CLI record premium requests, so their numbers are exact. **VS Code does not record them.**
When your file includes VS Code, the premium-request figure is a floor, shown as "at least about N", and the VS Code
card and scenes lead with prompts, models, and tokens instead.

## Add it to GitHub Flashback

1. On a computer, select **Developer profile**, sign in with GitHub, and leave your own username in the form.
2. Expand **Add AI usage (optional)** and drop your export there, or click to choose the file. The year switches to match the export.
3. Select **Start my flashback**. Your local export is only included on your own live profile, never someone else’s.

To see your AI usage without signing in, including on builds without GitHub sign-in, choose **AI usage**. Expand **Export your usage** for instructions or **Paste an export instead**
to use the text directly. Press Escape to close a section without clearing the pasted text. Loading an export opens its own
report at `#/copilot/report?year=`.

No file handy? Choose **AI usage** and then **View sample** to explore a made-up report.

The file is held in this tab only. **Remember on this device** is off by default; turn it on to keep the totals in this
browser's `localStorage` (key `github-wrapped.copilot.v2`). **Remove** deletes it again.

## What it changes

- **Dashboard:** a Copilot section with a per-surface split, model leaderboard, weekday-by-hour rhythm, and your longest
  streak, session, and busiest day.
- **Archetype and rhythm:** your Copilot habits shape the Copilot archetype. Your main archetype and rhythm are not
  changed by the file.
- **Video:** your full-year video keeps the same ride and route. The sky turns violet for AI tracks, which can show your surfaces, models, and prompt rhythm. The AI-only cut keeps the classic coupe.
- **Cards:** the Copilot card shows your blended numbers.

## New downloads with a Copilot export

| Download | Where |
| --- | --- |
| **AI-only video** | Developer profile > Video > **AI usage only** |
| **Copilot card set** (ZIP of landscape, square, portrait, and story PNGs) | Developer profile > Share > **Copilot set (all sizes)** |
| **Per-surface cards**: Copilot app, Copilot CLI, and Copilot in VS Code | Share gallery. Each appears only if that surface has activity. |
| **Model leaderboard card** | Share gallery, when the export includes model calls |

The gallery defaults to Sunset. AI cards always use Pearl, a violet sunset edition. The per-surface and model cards are in the separate AI set, not the main card ZIP.

## Privacy

- The file is parsed in your browser. It is never uploaded and is not part of any URL.
- The **offline save** ZIP and the main card ZIP **never contain your Copilot export**. Copilot cards have their own ZIP.
- If you turn on "Remember on this device", only the aggregate totals are stored, and only in this browser.

## Troubleshooting

| You see | What to do |
| --- | --- |
| `node: command not found` or exit code `5` | Install Node.js 22.13 or newer from nodejs.org. |
| "does not look like a readable SQLite database" (exit `3`) | Pass the session store with `--db <path to session-store.db>`. |
| "No Copilot activity found for 2026" (exit `4`) | Pick another year with `--year`, or check `--db`. |
| VS Code isn't listed | VS Code may keep its data elsewhere. Pass the `User` folder with `--vscode-dir`. |
| "Access … is denied" or `EPERM` when run from `C:\` | Windows doesn't let normal users create files in the root of the system drive. Run `cd ~` first, then the command. |
| "This does not look like a GitHub Flashback Copilot export" | The site accepts `copilot-usage.json` from this script (and older `copilot-cli-usage.json` files). |
| "larger than 8 MB" | A real export is tens of kilobytes. This is probably the wrong file. |

## Schema reference

`copilot-usage.json` has the schema `github-wrapped.copilot/2`. Older files with the schema
`github-wrapped.copilot-cli/1` (CLI only) are still accepted.

```jsonc
{
  "schema": "github-wrapped.copilot/2",
  "year": 2026,
  "generatedAt": "2026-12-03T22:52:22.048Z",
  "surfaces": {
    "app": { /* body, see below */ },
    "cli": { /* body */ },
    "vscode": { /* body */ },
    "unlabeled": { /* body */ },
    "other": { /* body */ }
  },
  "repos": { "owner/name": 12 }          // only with --include-repos
}
```

Each surface body holds:

| Field | Meaning |
| --- | --- |
| `totals` | `sessions`, `turns` (prompts), `responses`, `activeDays`, `modelCalls`, `inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens`, `premiumRequests`, `sessionMinutes` |
| `days` | `{ "YYYY-MM-DD": { sessions, turns, tokens } }` |
| `hours` | 7 x 24 histogram of activity, weekday by hour, in local time |
| `models` | `{ name: { requests, tokens, premiumRequests } }` |
| `tools` | `{ toolName: count }` |
| `initiators` | Who started model calls: `user`, `agent`, `subAgent`, `other` |
| `longestSession`, `longestStreak`, `busiestDay` | Single records with their date |
| `premiumTracked` | `false` for VS Code, where premium requests are not recorded |
| `hydraFusion` | Optional. Present only when HydraFusion ran at least one prompt: `{ prompts, modelCalls, tiers: { "hydrafusion": n, "hydrafusion-max": n } }` (`hydrafusion` is the High tier, `hydrafusion-max` is Max). Its model calls are already counted under the real models in `models`. |
| `autoRouting` | Optional. Present only when Auto picked a model at least once: `{ auto, fusion, fusionTiers: { "hydrafusion": n, ... } }`. `fusion` counts picks made under a Copilot Fusion tier, `auto` the rest. The picked models are already counted in `models`. |

The browser validates every field: unknown keys are ignored, numbers are range-checked, and files over 8 MB are rejected.
