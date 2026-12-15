import { useId } from 'react'
import { Button } from '@primer/react-brand/esm'
import { formatTimestamp } from '../fmt.ts'
import type { SavedCopy } from '../savedCopy.ts'
import { Icon } from './icons.tsx'

/** "Load last Flashback" under a form's main button, with the date the saved copy was fetched from GitHub. */
export function SavedCopyButton({ saved, onOpen, scope }: { saved: SavedCopy; onOpen: () => void; scope?: 'public' | 'private' }) {
  const id = useId()
  return (
    <div className="wr-form__saved" data-testid="saved-copy">
      <Button
        type="button"
        variant="secondary"
        size="medium"
        block
        // Primer fills leading icons; this one is an outline.
        leadingVisual={<Icon name="clock" size={16} style={{ fill: 'none' }} />}
        aria-describedby={`${id}-when`}
        onClick={onOpen}
      >
        Load last Flashback
      </Button>
      <p className="wr-form__saved-when" id={`${id}-when`}>
        {scope === 'private' ? 'Private contributions enabled. ' : scope === 'public' ? 'Public contributions only. ' : ''}
        Saved <time dateTime={new Date(saved.storedAt).toISOString()}>{formatTimestamp(saved.storedAt)}</time> (your local time).
        Uses no GitHub requests.
      </p>
    </div>
  )
}
