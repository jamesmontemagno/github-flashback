import { brandConfig } from '../../brand/brand.config.ts'
import type { VideoAspectId } from '../../render/types.ts'
import type { ExportFormat, ExportMeta } from '../types.ts'

/** GitHub logins are [A-Za-z0-9-]; anything else (and path separators in particular) is flattened to "-". */
export function sanitizeFileSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** `github-flashback-{year}-{username}[-{variant}]-{aspect}.{ext}`; username is skipped if unknown, year defaults to the current one. */
export function exportFileName(
  aspect: VideoAspectId,
  extension: ExportFormat,
  meta?: Partial<ExportMeta>,
  now: Date = new Date(),
): string {
  const year = meta?.year ?? now.getFullYear()
  const username = meta?.username ? sanitizeFileSegment(meta.username) : ''
  const variant = meta?.variant ? sanitizeFileSegment(meta.variant) : ''
  const parts = [brandConfig.fileSlug, String(year), username, variant, aspect].filter((part) => part.length > 0)
  return `${parts.join('-')}.${extension}`
}
