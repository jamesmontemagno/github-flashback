/**
 * The Flashback data file the visitor opened. Memory only: it is never written to the browser cache or storage, so a
 * reload lets go of it and the report loads from GitHub as usual.
 */
import type { ProfileFile } from './format.ts'

let opened: ProfileFile | null = null

export function setOpenedProfile(file: ProfileFile): void {
  opened = file
}

/** The opened file when it is the report for this profile and year. */
export function getOpenedProfile(username: string, year: number): ProfileFile | null {
  return opened && opened.stats.username.toLowerCase() === username.toLowerCase() && opened.stats.year === year ? opened : null
}

export function clearOpenedProfile(): void {
  opened = null
}
