import { useEffect, useState } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { deepLinkFor } from './link.ts'
import { copyPlainText } from './flow.ts'
import {
  canPublishPublicShare,
  canPublishSnapshot,
  knownPublicShareLink,
  prepareWrappedShare,
  publicShareHref,
  unpublishPublicShare,
  warmPublicShare,
} from './publicShareApi.ts'
import { clearPublishJob, startPublish, usePublishJob } from './publishJobs.ts'
import { isPrivateInclusive } from './publicSnapshot.ts'
import { PublicLinkCard, SharedCount, type PublicLinkMode } from './PublicLinkCard.tsx'
import { usePublicSharingEnabled } from './config.ts'
import { getTokenLogin } from '../boost/tokenStore.ts'
import './SharePanel.css'

/** Publish, copy, update or unpublish the public Unwrapped page. Renders nothing when there is nothing to offer. */
export function PublicLinkPanel({ stats }: { stats: WrappedStats }) {
  return usePublicSharingEnabled() ? <EnabledLinkPanel stats={stats} /> : <SharedCount live={false} />
}

function EnabledLinkPanel({ stats }: { stats: WrappedStats }) {
  const [publicLink, setPublicLink] = useState(() => knownPublicShareLink(stats.username, stats.year) ?? '')
  const [published, setPublished] = useState(() => knownPublicShareLink(stats.username, stats.year) !== null)
  const [busy, setBusy] = useState<'unpublish' | null>(null)
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState('')
  const job = usePublishJob(stats.username, stats.year)
  const finished = job && job.status !== 'running' ? job : null
  const jobUrl = finished?.status === 'done' ? finished.url : null
  const live = published || jobUrl !== null
  const link = jobUrl ?? (publicLink || deepLinkFor(stats))
  const jobMessage = !finished
    ? ''
    : jobUrl
      ? finished.kind === 'publish'
        ? 'Your public link is live. Anyone with it can watch your recap, no sign-in needed.'
        : 'Your public link now shows your latest stats.'
      : (finished.error ?? '')
  const message = status || jobMessage

  useEffect(() => {
    let active = true
    void warmPublicShare(stats.username, stats.year).then(
      (state) => {
        if (!active) return
        setPublished(state.url !== null)
        setPublicLink(state.url ?? '')
      },
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [stats.username, stats.year])

  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(t)
  }, [copied])

  const publish = (kind: 'publish' | 'update') => {
    setStatus('')
    void startPublish(stats, kind)
  }

  const onCopy = async () => {
    try {
      const shared = await prepareWrappedShare(stats)
      if (shared) {
        setPublicLink(shared)
        setPublished(true)
      }
      const ok = await copyPlainText(shared ?? deepLinkFor(stats))
      setCopied(ok)
      setStatus(ok ? 'Link copied.' : 'Could not copy. Select the link and copy it manually.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not publish this share link.')
    }
  }

  const onUnpublish = async () => {
    if (!window.confirm(`Unpublish your ${stats.year} Unwrapped? The public link will stop working.`)) return
    setBusy('unpublish')
    try {
      await unpublishPublicShare(stats.username, stats.year)
      clearPublishJob(stats.username, stats.year)
      setPublished(false)
      setPublicLink('')
      setStatus('Your public link has been unpublished.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not unpublish this Unwrapped.')
    } finally {
      setBusy(null)
    }
  }

  const mode: PublicLinkMode | null = live
    ? 'live'
    : canPublishSnapshot(stats)
      ? 'ready'
      : getTokenLogin() === null
        ? 'signin'
        : null
  if (!mode) return null

  return (
    <div className="pl-panel">
      <PublicLinkCard
        mode={mode}
        stats={stats}
        link={link}
        previewLink={publicShareHref(stats.username, stats.year)}
        canManage={live && canPublishPublicShare(stats.username)}
        busy={job?.status === 'running' ? job.kind : busy}
        copied={copied}
        privateRun={isPrivateInclusive(stats)}
        onPublish={() => publish('publish')}
        onCopy={() => void onCopy()}
        onUpdate={() => publish('update')}
        onUnpublish={() => void onUnpublish()}
      />
      {message && (
        <p className="pl-status" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </div>
  )
}
