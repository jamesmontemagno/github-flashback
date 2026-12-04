# Export your agent usage for GitHub Wrapped

Copy everything between the two lines below into the coding agent you use (Claude Code, Codex, OpenClaw, GitHub
Copilot, Cursor, Gemini CLI, or anything else that keeps local history). The agent reads **only its own** history on
your machine and writes `agent-usage.<harness>.jsonl` (for example `agent-usage.claude-code.jsonl`): one line per
session per day, counts only. Drop that file on GitHub Wrapped in the same place as `copilot-usage.json`. The site adds
up the totals, streaks and charts in your browser.

**Use several agents?** Run this same prompt in each one. Each agent reads only its own history, so no single agent
goes looking through the others' folders, and each writes its own file. Then either drop all the
`agent-usage.*.jsonl` files on the page at once, or give any one agent the [merge prompt](#merge-prompt) at the end of
this page to combine them into one `agent-usage.jsonl`.

If you only use GitHub Copilot, the [export script](../docs/copilot-export.md) is faster and exact.

---

You are going to export privacy-safe usage statistics about **this coding agent** (the harness you are running in) for
GitHub Wrapped. Follow every rule below exactly. The output is a single JSON Lines file. Do not do anything else.

## Year

Summarise calendar year **YEAR** (if I did not replace `YEAR` with a number, use the current year) in **this computer's
local time zone**.

## Privacy rules (these override everything else)

1. Read local log files **read-only**. Never modify, move or delete them. Make **no network requests** of any kind.
2. The output may contain **only** the fields defined in the schema below. Never write, print, summarise or quote:
   prompts, replies, reasoning, session titles or summaries, file names or paths, folder or project names, repository
   names, branch names, shell commands, URLs, environment variables, user or machine names, email addresses, API keys,
   tokens, credentials, or the real session ids from the logs.
3. Do not paste raw log contents into this conversation. Write a small local script (Python, Node or PowerShell,
   whichever is installed) that streams the logs and prints only aggregates, run it, then delete the script. Read only
   the keys you need: timestamps, roles or event types, model names, token-count fields and tool **names**.
4. When you show me progress, show counts only (for example "found 412 session files"), never contents, and no paths
   beyond the top-level folder you searched.
5. If something is unknown, write `null` or leave the field out. **Never guess or estimate a number.**

## Step 1: find **your own** history, and nothing else

Work out which harness you are (the program running you right now, not one you know about), and confirm where **you**
keep your session history on this computer. Export only that history. Do **not** search for, open or include any other
harness's logs, even if you know where they are or happen to see them: the user runs this prompt separately in each
agent they want included.

The table gives hints, not facts. Use only the row for the harness you are. Check that the location exists and has the
expected shape before you rely on it, and consult your own docs or config (for example a `*_HOME` environment
variable) if it does not.

| If you are | `harness` id | Look for your history here (hint) |
| --- | --- | --- |
| Claude Code | `claude-code` | `~/.claude/projects/*/*.jsonl`. One JSON object per line; `type` is `user` or `assistant`; assistant lines carry `message.model` and `message.usage` (`input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`); `timestamp` is UTC ISO 8601. One assistant message can span several lines with the same `message.id`: count each id once. A `user` line that holds only `tool_result` blocks is not a prompt. Claude Code deletes transcripts older than `cleanupPeriodDays` (30 by default), so the year may be incomplete. |
| Codex CLI | `codex` | `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl` (default `~/.codex/sessions`). Lines have `type` (`session_meta`, `turn_context`, `response_item`, `event_msg`) and `payload`. `turn_context` payloads name the `model`; `event_msg` payloads of type `token_count` carry a cumulative `info.total_token_usage` (`input_tokens`, `cached_input_tokens`, `output_tokens`, `reasoning_output_tokens`) and a per-call `info.last_token_usage`. |
| OpenClaw | `openclaw` | Unverified. Older versions: `~/.openclaw/agents/<agentId>/sessions/*.jsonl`. Newer versions keep state in SQLite under `$OPENCLAW_STATE_DIR/state/`. Confirm before reading. |
| Gemini CLI | `gemini-cli` | `~/.gemini/tmp/<project_hash>/chats/` |
| GitHub Copilot CLI or app | `copilot-cli` or `copilot-app` | `~/.copilot/session-store.db` (SQLite) and `~/.copilot/session-state/`. The CLI and the app share this store, so export it once and give each session `surface: "copilot-cli"` or `"copilot-app"`. The export script is better for Copilot. |
| Copilot in VS Code | `copilot-vscode` | VS Code's `User/workspaceStorage/*/chatSessions/` and `User/globalStorage/emptyWindowChatSessions/`. The export script is better for Copilot. |
| Cursor, OpenCode, Aider, Cline, Windsurf | `cursor`, `opencode`, `aider`, `cline`, `windsurf` | Find it in the tool's docs. |
| Anything else | `other:<name>` | `<name>` is lowercase letters, digits, `.`, `_` or `-`, up to 32 characters, for example `other:my-harness`. |

If you cannot find your history, stop and ask me where it is. Do not look in other harnesses' folders instead, and do
not invent data.

## Step 2: what to count

A **session** is one conversation or agent run, as the harness defines it. Group each session's activity by **local
calendar day** and write one line per session per day it was active.

- `prompts`: messages a human typed. Not tool results, not system or injected messages, not sub-agent prompts.
- `responses`: assistant messages shown to the human.
- `modelCalls`: model API calls, each request once, including tool-use turns and sub-agents.
- Tokens: summed per model call. If the log stores running totals, use the differences (or the final total) so nothing
  is counted twice.
- `minutes`: active time that day: first to last event, skipping idle gaps longer than 30 minutes.
- `start`: local time of the session's first event **that day**, as `YYYY-MM-DDTHH:MM`, with **no `Z` and no offset**.
- `tools`: only tools that **edit or create files**, keyed by the harness's own built-in tool name (for example `Edit`,
  `Write`, `MultiEdit`, `apply_patch`, `edit`, `create`). Never MCP server names or anything a user named.
- `models`: the model name exactly as the log records it (for example `claude-sonnet-4-5`, `gpt-5-codex`), with its
  calls and input + output tokens. Use `"unknown"` when a call has no model name.
- `premiumRequests`: only GitHub Copilot records these. Everything else writes `null`.

## Step 3: write the file

Write `agent-usage.<harness>.jsonl` in the current folder, using your `harness` id with any `:` replaced by `-` (for
example `agent-usage.claude-code.jsonl` or `agent-usage.other-my-harness.jsonl`). Do not overwrite another agent's
`agent-usage.*.jsonl` file. The file is UTF-8, UTF-8, one compact JSON object per line, no comments, no blank lines.
The first line is the header; every other line is one session on one day. Number sessions `1, 2, 3, …` in the order
you find them. The number only tells sessions apart; use the same number on every day of one session.

```ts
// Line 1
type Header = {
  type: 'header'
  schema: 'github-wrapped.agent-usage/1'
  year: number                      // e.g. 2026
  generatedAt: string               // UTC ISO 8601, e.g. "2026-12-04T23:30:00Z"
  harness: string                   // the harness running this prompt, from the table above
}

// Every other line: one session on one local day
type SessionDay = {
  type: 'session'
  surface?: string                  // leave out; only Copilot uses it, to tell its CLI and app sessions apart
  session: number                   // 1, 2, 3, ... never the real id
  start: string                     // local "YYYY-MM-DDTHH:MM", first event that day, inside `year`
  minutes: number | null            // active minutes that day, 0 to 1440
  prompts: number                   // required, 0 if none
  responses?: number | null
  modelCalls?: number | null
  inputTokens?: number | null
  outputTokens?: number | null
  cacheReadTokens?: number | null
  cacheWriteTokens?: number | null
  reasoningTokens?: number | null
  premiumRequests?: number | null   // null unless the harness records Copilot premium requests
  models?: { [modelName: string]: { requests: number; tokens: number } }
  tools?: { [fileEditToolName: string]: number }
}
```

Counts are whole numbers, 0 or more. Use `null`, or leave the field out, for anything the logs do not record. Do not
add any other field. [`agent-usage.schema.json`](./agent-usage.schema.json) is the same thing as a JSON Schema.

Example:

```jsonl
{"type":"header","schema":"github-wrapped.agent-usage/1","year":2026,"generatedAt":"2026-12-04T23:30:00Z","harness":"claude-code"}
{"type":"session","session":1,"start":"2026-03-04T09:12","minutes":48,"prompts":14,"responses":14,"modelCalls":61,"inputTokens":182000,"outputTokens":24100,"cacheReadTokens":2400000,"cacheWriteTokens":96000,"reasoningTokens":null,"premiumRequests":null,"models":{"claude-sonnet-4-5":{"requests":61,"tokens":206100}},"tools":{"Edit":9,"Write":2}}
{"type":"session","session":2,"start":"2026-03-05T22:40","minutes":12,"prompts":3,"modelCalls":9,"inputTokens":40000,"outputTokens":3100,"cacheReadTokens":31000,"premiumRequests":null,"models":{"claude-opus-4-1":{"requests":9,"tokens":43100}},"tools":{"Edit":4}}
```

## Step 4: check and report

1. Re-read the file and check: the first line is the header; every line parses as JSON; every key is in the schema;
   no value contains a path separator, `@`, a URL, or any text other than model names, tool names and timestamps.
2. Show me a short summary: your harness, sessions, active days, prompts, model calls, total tokens, top three
   models and the date range. Then show me the first three lines of the file so I can see what it holds.
3. Tell me where the file is, and that I can drop it on GitHub Wrapped (the "Use Copilot in the app, CLI or VS Code?"
   drop zone on the landing page accepts it).
4. End with this tip, word for word: "To include all your agents, run this same prompt in each one (Claude Code, Codex,
   Copilot, …). Each writes its own `agent-usage.<harness>.jsonl`. Then drop them all on GitHub Wrapped at once, or ask
   any one agent to merge them with the merge prompt."

---

## Merge prompt

Optional: the page also accepts several `agent-usage.*.jsonl` files dropped at once. To get one file instead, copy this
into any one agent, in the folder that holds the files:

> Merge my GitHub Wrapped agent-usage exports. Use **only** the `agent-usage.*.jsonl` files in this folder (ignore
> `agent-usage.jsonl` itself). Do not read any agent logs or any other files, and make no network requests. For each
> file, check that its first line is a header with `"schema":"github-wrapped.agent-usage/1"`. Skip files that fail,
> files for a different `year` than the others, and a second file for a `harness` you already have (keep the one
> with the newest `generatedAt`), and tell me which you skipped and why. Then write `agent-usage.jsonl` by joining the
> kept files unchanged, one after another, each starting with its own header line, with no blank lines. Do not edit,
> renumber or reorder any line. Show me the harnesses, session-line counts and date range, never line contents.

A merged file is just the per-agent files joined, for example:

```jsonl
{"type":"header","schema":"github-wrapped.agent-usage/1","year":2026,"generatedAt":"2026-12-04T23:30:00Z","harness":"codex"}
{"type":"session","session":1,"start":"2026-03-05T22:40","minutes":12,"prompts":3,"modelCalls":9,"inputTokens":40000,"outputTokens":3100,"cacheReadTokens":31000,"reasoningTokens":2200,"premiumRequests":null,"models":{"gpt-5-codex":{"requests":9,"tokens":43100}},"tools":{"apply_patch":4}}
```
