import { expectRecord, num } from './json.ts'

export type RepoLanguageBytes = Record<string, number>

export function parseRepoLanguageBytes(json: unknown): RepoLanguageBytes {
  const root = expectRecord(json, 'languages')
  const languages: RepoLanguageBytes = {}
  for (const [name, bytes] of Object.entries(root)) languages[name] = num(bytes)
  return languages
}
