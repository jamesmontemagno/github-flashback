import { brandConfig } from '../brand/brand.config.ts'

export const RAW_SCRIPT_URL = `${brandConfig.rawRepoUrl}/scripts/export-copilot-usage.mjs`
export const DOCS_URL = `${brandConfig.repoUrl}/blob/main/docs/copilot-export.md`
/** A prompt any coding agent can follow to write an agent-usage log. */
export const AGENT_PROMPT_URL = `${brandConfig.repoUrl}/blob/main/prompts/export-agent-usage.md`

export type Platform = 'powershell' | 'bash'

/** The one-liner that exports a year of local Copilot usage (app, CLI, and VS Code), per platform. */
export function exportCommand(platform: Platform, year: number): string {
  const run = `node export-copilot-usage.mjs --year ${year}`
  if (platform === 'bash') return `curl -fsSLO ${RAW_SCRIPT_URL} && ${run}`
  return `Invoke-WebRequest -Uri '${RAW_SCRIPT_URL}' -OutFile 'export-copilot-usage.mjs' -UseBasicParsing -ErrorAction Stop; if ($?) { ${run} }`
}
