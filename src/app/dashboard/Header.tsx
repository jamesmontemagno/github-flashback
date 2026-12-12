import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { Heading, Text } from '@primer/react-brand/esm'
import { demoVariants } from '../router.ts'
import type { Navigate } from '../router.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { ExternalLink, Face } from './common.tsx'
import { isEstimatedCalendar } from './calendarSource.ts'
import { MonthlyMix } from './MonthlyMix.tsx'
import { ReportSun } from '../components/ReportSun.tsx'
import { progressChapters } from './chapters.ts'
import { Icon } from '../components/icons.tsx'
import { formatTimestamp } from '../fmt.ts'
import { DownloadProfileButton } from '../../profileFile/DownloadProfileButton.tsx'

interface HeaderProps {
  stats: WrappedStats
  mode: 'live' | 'demo'
  navigate: Navigate
  variant?: SampleVariant
  /** The stats a downloaded data file would hold (without the visitor's own AI usage import). */
  download?: WrappedStats
  /** ISO timestamp when this report was opened from a data file. */
  openedFrom?: string
}

const variantLabels: Record<SampleVariant, string> = {
  heavy: 'Power user',
  light: 'Light year',
  'no-copilot': 'No Copilot',
  boost: 'With Boost',
}

export function DashboardHeader({ stats, mode, navigate, variant, download, openedFrom }: HeaderProps) {
  const { profile } = stats
  const display = profile.name?.trim() || profile.login

  return (
    <header className="wr-dash-head wr-container">
      <div className="wr-dash-head__names">
        <Heading as="h1" size="2" weight="medium" textWrap="balance" id="dash-title" tabIndex={-1} className="wr-h1 wr-dash-title">
          {display}, <span className="wr-dash-title__year">{stats.year} Flashback</span>
        </Heading>
        <div className="wr-dash-handle">
          <Face src={profile.avatarUrl} label={display} size={24} />
          <Text size="200" variant="muted">
            <ExternalLink href={profile.htmlUrl}>@{profile.login}</ExternalLink>
          </Text>
          {download && <DownloadProfileButton stats={download} />}
          {openedFrom && (
            <span className="pf-from">
              <Icon name="folder" size={14} /> From your file, saved {formatTimestamp(Date.parse(openedFrom))}
            </span>
          )}
        </div>
        {mode === 'demo' && (
          <div className="wr-dash-variants" role="group" aria-label="Demo data variant">
            {demoVariants.map((v) => (
              <button
                key={v}
                type="button"
                className="wr-seg"
                aria-pressed={variant === v}
                onClick={() => navigate({ name: 'demo', variant: v, year: stats.year }, { replace: true })}
              >
                {variantLabels[v]}
              </button>
            ))}
          </div>
        )}
      </div>
      <ReportSun />
      {stats.totals.contributions.provenance !== 'unavailable' && (
        <MonthlyMix key={`${stats.year}:${variant}`} counts={stats.calendar.byMonth.slice(0, Number(stats.through.slice(5, 7)))}
          metric="contribution" estimated={isEstimatedCalendar(stats)} />
      )}
    </header>
  )
}

export function ChapterProgress({ current, onChange, chapters = progressChapters, controls = 'report-chapters', label = 'Your Flashback chapters' }: {
  current: number
  onChange: (chapter: number) => void
  chapters?: readonly { label: string }[]
  controls?: string
  label?: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return
    const revealSelected = () => {
      const selected = track.querySelector<HTMLButtonElement>('[aria-current="step"]')
      if (!selected) return
      const trackBounds = track.getBoundingClientRect()
      const selectedBounds = selected.getBoundingClientRect()
      const left = selectedBounds.left < trackBounds.left
        ? selectedBounds.left - trackBounds.left
        : Math.max(0, selectedBounds.right - trackBounds.right)
      if (left) track.scrollBy({ left, behavior: 'instant' })
    }
    revealSelected()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(revealSelected)
    observer?.observe(track)
    return () => observer?.disconnect()
  }, [current])
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLButtonElement)) return
    const index = Number(event.target.dataset.chapterIndex)
    if (!Number.isInteger(index)) return
    const next = event.key === 'ArrowRight'
      ? Math.min(chapters.length - 1, index + 1)
      : event.key === 'ArrowLeft'
        ? Math.max(0, index - 1)
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? chapters.length - 1
            : null
    if (next === null) return
    event.preventDefault()
    onChange(next)
    trackRef.current?.querySelector<HTMLButtonElement>(`[data-chapter-index="${next}"]`)?.focus({ preventScroll: true })
  }

  return (
    <nav className="wr-chapter-progress" aria-label={label}>
      <div className="wr-chapter-progress__track" ref={trackRef} role="group" onKeyDown={handleKeyDown}>
        <span className="wr-chapter-progress__position" aria-hidden="true">
          {String(current + 1).padStart(2, '0')} / {String(chapters.length).padStart(2, '0')}
        </span>
        {chapters.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            className="wr-chapter-progress__segment"
            aria-label={`Show ${label} chapter`}
            aria-current={index === current ? 'step' : undefined}
            aria-controls={`${controls}-${index}`}
            data-chapter-index={index}
            onClick={() => onChange(index)}
          >
            <span className="wr-chapter-progress__bar" data-filled={index <= current} aria-hidden="true" />
            <span className="wr-chapter-progress__label" aria-hidden="true">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}
