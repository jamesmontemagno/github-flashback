import { Heading } from '@primer/react-brand/esm'
import { useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { useDocumentTitle } from '../app/hooks.ts'
import { routeHref } from '../app/router.ts'
import type { Navigate } from '../app/router.ts'
import { Dashboard } from '../app/screens/Dashboard.tsx'
import { OpenSaved } from './OpenSaved.tsx'
import { getSaved } from './savedStore.ts'
import './offline.css'

/**
 * `#/saved`: the interactive dashboard for an Unwrapped report opened from a saved file. The numbers live in memory only,
 * so after a reload (or a visit straight to this address) we just ask for the file again.
 */
export default function SavedScreen({ navigate }: { navigate: Navigate }) {
  const saved = getSaved()
  // Bumped after a file is opened here so the screen re-reads the store (the address does not change).
  const [, setOpenedCount] = useState(0)
  useDocumentTitle(saved ? `Saved copy · @${saved.stats.username} · GitHub Unwrapped` : 'Open a saved Unwrapped · GitHub Unwrapped')

  if (!saved) {
    return (
      <section className="wr-container of-empty" aria-labelledby="saved-empty-title" data-testid="saved-empty">
        <span className="wr-eyebrow">Saved Unwrapped</span>
        <Heading as="h1" size="1" id="saved-empty-title" className="wr-h1">
          Open your saved file again
        </Heading>
        <p className="wr-lead">
          A saved Unwrapped is only kept in this tab while you look at it, so a reload lets go of it. Pick the ZIP you saved
          (or its unwrapped.json) and it comes right back.
        </p>
        <OpenSaved onOpened={() => setOpenedCount((n) => n + 1)} label="Choose your saved file" />
        <a className="wr-link-button" href={routeHref({ name: 'landing' })}>
          <Icon name="search" size={16} /> Look someone up instead
        </a>
      </section>
    )
  }

  return (
    <Dashboard
      key={`${saved.stats.username}-${saved.stats.year}-${saved.savedAt}`}
      stats={saved.stats}
      mode="saved"
      saved={{ savedAt: saved.savedAt, fileName: saved.fileName }}
      navigate={navigate}
    />
  )
}
