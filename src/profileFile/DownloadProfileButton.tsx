import { useEffect, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import type { WrappedStats } from '../stats/types.ts'
import './profileFile.css'

/** Download icon in the report hero: saves the stats needed to reopen this Flashback later. */
export function DownloadProfileButton({ stats }: { stats: WrappedStats }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')

  useEffect(() => {
    if (state !== 'done' && state !== 'failed') return
    const timer = setTimeout(() => setState('idle'), 2400)
    return () => clearTimeout(timer)
  }, [state])

  const download = async () => {
    setState('busy')
    try {
      const [{ profileFileFor, profileFileName }, { downloadBlob }] = await Promise.all([
        import('./format.ts'),
        import('../cards/export.ts'),
      ])
      const blob = new Blob([JSON.stringify(profileFileFor(stats))], { type: 'application/json' })
      downloadBlob(blob, profileFileName(stats))
      setState('done')
    } catch {
      setState('failed')
    }
  }

  return (
    <>
      <button
        type="button"
        className="pf-icon pf-icon--quiet"
        data-tip={state === 'done' ? 'Saved' : 'Download data'}
        aria-label={`Download ${stats.year} Flashback data for @${stats.username}`}
        aria-busy={state === 'busy' || undefined}
        disabled={state === 'busy'}
        onClick={() => void download()}
      >
        <Icon name={state === 'done' ? 'check' : 'download'} size={18} />
      </button>
      <span className="wr-sr-only" role="status">
        {state === 'done' ? 'Data file downloaded. Open it from the folder button on the home page.' : state === 'failed' ? 'The data file could not be saved.' : ''}
      </span>
    </>
  )
}
