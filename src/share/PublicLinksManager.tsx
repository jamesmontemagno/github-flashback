import { useEffect, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { yearOptions } from '../app/years.ts'
import { getAuthConfig } from '../auth/config.ts'
import { beginSignIn } from '../auth/session.ts'
import { getTokenLogin } from '../boost/tokenStore.ts'
import { canPublishPublicShare, unpublishPublicShare, warmPublicShare } from './publicShareApi.ts'

interface Found {
  year: number
  url: string
}

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'done'; links: Found[] }

/** Lists the signed-in owner's published Wrapped links (recent years) so they can unpublish them from About. */
export function PublicLinksManager() {
  const login = getTokenLogin()
  const owner = login !== null && canPublishPublicShare(login) ? login : null
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [busy, setBusy] = useState<number | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!owner) return
    let active = true
    void Promise.allSettled(yearOptions().map((year) => warmPublicShare(owner, year).then((state) => ({ year, url: state.url })))).then(
      (results) => {
        if (!active) return
        const ok = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
        if (ok.length === 0 && results.length > 0) return setLoad({ kind: 'error' })
        setLoad({ kind: 'done', links: ok.flatMap((r) => (r.url ? [{ year: r.year, url: r.url }] : [])) })
      },
    )
    return () => {
      active = false
    }
  }, [owner])

  if (!getAuthConfig()) return null

  const unpublish = async (year: number) => {
    if (!owner) return
    if (!window.confirm(`Unpublish your ${year} Wrapped? The public link will stop working.`)) return
    setBusy(year)
    setStatus('')
    try {
      await unpublishPublicShare(owner, year)
      setLoad((prev) => (prev.kind === 'done' ? { kind: 'done', links: prev.links.filter((l) => l.year !== year) } : prev))
      setStatus(`Your ${year} link has been unpublished.`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not unpublish this Wrapped.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="wr-card wr-publinks" data-testid="public-links">
      <div className="wr-publinks__head">
        <div>
          <h3 className="wr-privacy__title">Your public links</h3>
          <p className="wr-muted">
            {owner
              ? `Public Wrapped pages published by @${owner}. Unpublishing deletes the stored snapshot and the link stops working right away.`
              : 'Sign in with the GitHub account that published a link to see it here and unpublish it.'}
          </p>
        </div>
        {!owner && (
          <Button type="button" variant="secondary" size="medium" onClick={() => void beginSignIn()} leadingVisual={<Icon name="user" size={16} />}>
            Sign in with GitHub
          </Button>
        )}
      </div>

      {owner && load.kind === 'loading' && <p className="wr-muted">Checking your public links…</p>}
      {owner && load.kind === 'error' && <p className="wr-muted">Could not check your public links right now. Try again later.</p>}
      {owner && load.kind === 'done' && load.links.length === 0 && <p className="wr-muted">You have no published links.</p>}
      {owner && load.kind === 'done' && load.links.length > 0 && (
        <ul className="wr-publinks__list">
          {load.links.map((link) => (
            <li key={link.year}>
              <span className="wr-publinks__year">{link.year}</span>
              <a className="wr-publinks__url" href={link.url} target="_blank" rel="noopener noreferrer">
                {link.url.replace(/^https?:\/\//, '')}
                <span className="wr-sr-only"> (opens in a new tab)</span>
              </a>
              <Button
                type="button"
                variant="secondary"
                size="medium"
                disabled={busy !== null}
                aria-busy={busy === link.year || undefined}
                onClick={() => void unpublish(link.year)}
              >
                {busy === link.year ? 'Unpublishing…' : `Unpublish ${link.year}`}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="wr-muted" role="status">
        {status}
      </p>
    </div>
  )
}
