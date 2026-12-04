# Export your agent usage for GitHub Wrapped

Copy everything below the line into the coding agent you use (Claude Code, Codex, OpenClaw, GitHub Copilot, Cursor,
Gemini CLI, or anything else that keeps local history). It asks the agent to read that history on your machine and
write `agent-usage.jsonl`: one line per session per day, counts only. Drop that file on GitHub Wrapped in the same
place as `copilot-usage.json`. The site adds up the totals, streaks and charts in your browser.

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

## Step 1: find this harness's history

Work out which harness you are, and confirm where it keeps its session history on this computer. The table gives
hints, not facts: check that the location exists and has the expected shape before you rely on it, and consult the
harness's own docs or config (for example a `*_HOME` environment variable) if it does not.

| Harness | `harness` id | Likely location (hint) |
| --- | --- | --- |
| Claude Code | `claude-code` | `~/.claude/projects/*/*.jsonl`. One JSON object per line; `type` is `user` or `assistant`; assistant lines carry `message.model` and `message.usage` (`input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`); `timestamp` is UTC ISO 8601. One assistant message can span several lines with the same `message.id`: count each id once. A `user` line that holds only `tool_result` blocks is not a prompt. Claude Code deletes transcripts older than `cleanupPeriodDays` (30 by default), so the year may be incomplete. |
| Codex CLI | `codex` | `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl` (default `~/.codex/sessions`). Lines have `type` (`session_meta`, `turn_context`, `response_item`, `event_msg`) and `payload`. `turn_context` payloads name the `model`; `event_msg` payloads of type `token_count` carry a cumulative `info.total_token_usage` (`input_tokens`, `cached_input_tokens`, `output_tokens`, `reasoning_output_tokens`) and a per-call `info.last_token_usage`. |
| OpenClaw | `openclaw` | Unverified. Older versions: `~/.openclaw/agents/<agentId>/sessions/*.jsonl`. Newer versions keep state in SQLite under `$OPENCLAW_STATE_DIR/state/`. Confirm before reading. |
| Gemini CLI | `gemini-cli` | `~/.gemini/tmp/<project_hash>/chats/` |
| GitHub Copilot CLI or app | `copilot-cli` or `copilot-app` | `~/.copilot/session-store.db` (SQLite) and `~/.copilot/session-state/`. The export script is better for Copilot. |
| Copilot in VS Code | `copilot-vscode` | VS Code's `User/workspaceStorage/*/chatSessions/` and `User/globalStorage/emptyWindowChatSessions/`. The export script is better for Copilot. |
| Cursor, OpenCode, Aider, Cline, Windsurf | `cursor`, `opencode`, `aider`, `cline`, `windsurf` | Find it in the tool's docs. |
| Anything else | `other:<name>` | `<name>` is lowercase letters, digits, `.`, `_` or `-`, up to 32 characters, for example `other:my-harness`. |

If you also find history from **other** harnesses on this machine, you may include them, each with its own `surface`
id. If you cannot find any history, stop and ask me where it is. Do not invent data.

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

Write `agent-usage.jsonl` in the current folder: UTF-8, one compact JSON object per line, no comments, no blank lines.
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
  surface?: string                  // harness id this session came from; defaults to the header's harness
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
{"type":"session","surface":"codex","session":2,"start":"2026-03-05T22:40","minutes":12,"prompts":3,"modelCalls":9,"inputTokens":40000,"outputTokens":3100,"cacheReadTokens":31000,"premiumRequests":null,"models":{"gpt-5-codex":{"requests":9,"tokens":43100}},"tools":{"apply_patch":4}}
```

## Step 4: check and report

1. Re-read the file and check: the first line is the header; every line parses as JSON; every key is in the schema;
   no value contains a path separator, `@`, a URL, or any text other than model names, tool names and timestamps.
2. Show me a short summary: harness(es) found, sessions, active days, prompts, model calls, total tokens, top three
   models and the date range. Then show me the first three lines of the file so I can see what it holds.
3. Tell me where the file is, and that I can drop it on GitHub Wrapped (the "Use Copilot in the app, CLI or VS Code?"
   drop zone on the landing page accepts it).
