export const RAW_SCRIPT_URL = 'https://raw.githubusercontent.com/jamesmontemagno/wrapped/main/scripts/export-copilot-usage.mjs'
export const DOCS_URL = 'https://github.com/jamesmontemagno/wrapped/blob/main/docs/copilot-export.md'

export type Platform = 'repo' | 'unix' | 'windows'

/** The one-liner that exports a year of local Copilot usage (app, CLI and VS Code), per platform. */
export function exportCommand(platform: Platform, year: number): string {
  const run = `node export-copilot-usage.mjs --year ${year}`
  if (platform === 'repo') return `node scripts/export-copilot-usage.mjs --year ${year}`
  if (platform === 'unix') return `curl -fsSLO ${RAW_SCRIPT_URL} && ${run}`
  return `irm ${RAW_SCRIPT_URL} -OutFile export-copilot-usage.mjs; ${run}`
}
