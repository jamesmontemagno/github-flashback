import { Button } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { routeHref } from '../app/router.ts'
import type { Navigate } from '../app/router.ts'
import type { WrappedStats } from '../stats/types.ts'
import { formatSavedDate, includesPrivateWork } from './savedInfo.ts'
import './offline.css'

export interface SavedInfo {
  /** ISO timestamp the file was saved. */
  savedAt: string
  /** Name of the file that was opened. */
  fileName: string
}

/** Tells the visitor this is a saved copy: nothing was refreshed, and where to go for fresh numbers. */
export function SavedBanner({ stats, saved, navigate }: { stats: WrappedStats; saved: SavedInfo; navigate: Navigate }) {
  return (
    <aside className="of-banner wr-container" aria-label="Saved copy" data-testid="saved-banner">
      <div className="of-banner__text">
        <p className="of-banner__title">
          <Icon name="download" size={18} />
          Saved copy from {formatSavedDate(saved.savedAt)}
        </p>
        <p className="of-banner__sub">
          These are the numbers as they were that day. Nothing was fetched or refreshed.
          {includesPrivateWork(stats) && ' This copy includes private contributions, so share it carefully.'}
          {saved.fileName && (
            <>
              {' '}
              <span className="of-banner__file">Opened from {saved.fileName}.</span>
            </>
          )}
        </p>
      </div>
      <div className="of-banner__actions">
        <Button
          type="button"
          variant="secondary"
          size="medium"
          onClick={() => navigate({ name: 'results', username: stats.username, year: stats.year })}
          leadingVisual={<Icon name="refresh" size={16} />}
        >
          Get fresh numbers
        </Button>
        <Button as="a" variant="secondary" size="medium" href={routeHref({ name: 'landing' })}>
          Open another file
        </Button>
      </div>
    </aside>
  )
}
