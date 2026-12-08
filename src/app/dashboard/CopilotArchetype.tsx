import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@primer/react-brand/esm'
import type { WrappedStats } from '../../stats/types.ts'
import { accents } from '../../brand/colors.ts'
import { drawMascot, drawPearlOrb, loadMascot } from '../../render/mascot.ts'
import type { ImageSource } from '../../render/images.ts'
import { themes } from '../../render/themes.ts'
import { copilotLine } from '../../stats/copy.ts'
import { formatCompact, formatInt, formatPercent, plural } from '../fmt.ts'
import { hasCopilotActivity, localHighlights } from '../../copilotCli/blend.ts'
import { modelLabel } from '../../copilotCli/derive.ts'
import { useInView, useReducedMotion } from '../hooks.ts'
import { Icon } from '../components/icons.tsx'
import type { IconName } from '../components/icons.tsx'
import { ExternalLink, ProvChip, Section } from './common.tsx'
import type { Stat } from '../../stats/types.ts'
import { STATIC_ORB_TIME, clampDpr, orbFrame, orbGeometry } from './copilotOrb.ts'
import '../styles/copilot.css'

const FRAME_MS = 1000 / 30

/**
 * The Copilot head is the approved 3D Copilot art (the pearl orb is the fallback if it fails to load) and is reserved
 * for this chapter. It paints on a small canvas, only animates while on screen, and holds a single still frame under
 * reduced motion.
 */
function PearlOrb({ calm }: { calm: boolean }) {
  const [wrapRef, seen] = useInView<HTMLDivElement>({ threshold: 0.1 })
  const reduced = useReducedMotion()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const clock = useRef(STATIC_ORB_TIME)
  const [onScreen, setOnScreen] = useState(false)

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || typeof IntersectionObserver === 'undefined') {
      setOnScreen(true)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setOnScreen(entry.isIntersecting)
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [wrapRef])

  const animate = onScreen && !reduced
  const [head, setHead] = useState<ImageSource | null>(null)

  useEffect(() => {
    let live = true
    void loadMascot('pearl').then((img) => {
      if (live) setHead(img)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!wrap || !canvas || !ctx) return
    const env = { ctx, theme: themes.pearl }
    const dpr = clampDpr(window.devicePixelRatio)
    let raf = 0
    let last = 0

    const paint = () => {
      const g = orbGeometry(wrap.clientWidth, dpr)
      if (canvas.width !== g.pixels) {
        canvas.width = g.pixels
        canvas.height = g.pixels
      }
      ctx.clearRect(0, 0, g.pixels, g.pixels)
      const frame = orbFrame(clock.current, calm)
      if (head) drawMascot(env, 'pearl', g.center, g.center, g.radius * 2.2 * frame.breath, { image: head, t: frame.t, glow: frame.glow })
      else drawPearlOrb(env, g.center, g.center, g.radius * frame.breath, { t: frame.t, glow: frame.glow })
    }

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (last && now - last < FRAME_MS) return
      if (last) clock.current += Math.min(now - last, 100) / 1000
      last = now
      paint()
    }

    paint()
    if (animate) raf = requestAnimationFrame(tick)
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(paint)
    resize?.observe(wrap)
    return () => {
      cancelAnimationFrame(raf)
      resize?.disconnect()
    }
  }, [wrapRef, animate, calm, head])

  return (
    <div ref={wrapRef} className={`wr-cop__orb ${calm ? 'wr-cop__orb--calm' : ''} ${seen ? 'is-seen' : ''}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}

function Metric({ label, stat, sub, icon }: { label: string; stat: Stat<number>; sub?: ReactNode; icon: IconName }) {
  const unavailable = stat.provenance === 'unavailable'
  return (
    <li className="wr-cop-metric">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
        <ProvChip stat={stat} subject={label} />
      </div>
      <strong className="wr-cop-metric__value">
        {unavailable ? 'n/a' : `${stat.provenance === 'sampled' || stat.provenance === 'estimated' ? '≈' : ''}${formatInt(stat.value)}`}
      </strong>
      {sub && <span className="wr-hl__sub">{sub}</span>}
    </li>
  )
}

function LocalMetric({ label, icon, value, sub }: { label: string; icon: IconName; value: string; sub?: ReactNode }) {
  return (
    <li className="wr-cop-metric">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
      </div>
      <strong className="wr-cop-metric__value">{value}</strong>
      {sub && <span className="wr-hl__sub">{sub}</span>}
    </li>
  )
}

export function CopilotSection({ stats }: { stats: WrappedStats }) {
  const { copilot } = stats
  const premium = copilot.premium
  const local = stats.localCopilot ? localHighlights(stats.localCopilot) : null
  const hasLocalCopilot = stats.localCopilot ? hasCopilotActivity(stats.localCopilot) : false
  const localModels = stats.localCopilot ? stats.localCopilot.models.slice(0, 4) : []
  const maxLocalModel = Math.max(1, ...localModels.map((m) => m.requests))
  const showPublicModels = !local && !!premium && premium.byModel.length > 0
  const maxModel = Math.max(1, ...(premium?.byModel.map((m) => m.requests) ?? [1]))

  return (
    <Section
      id="copilot"
      eyebrow="Copilot"
      title="You and Copilot."
      lead={
        hasLocalCopilot
          ? 'Agent pull requests and reviews from public GitHub data, plus your own Copilot history from the export you added.'
          : 'Agent pull requests, code reviews and pairing sessions, as far as public GitHub data can tell.'
      }
      className="wr-cop-section"
    >
      <div className={`wr-cop ${copilot.detected ? '' : 'wr-cop--empty'}`}>
        <div className="wr-cop__glow" aria-hidden="true" />
        <PearlOrb calm={!copilot.detected} />
        <div className="wr-cop__head">
          <span className={`wr-cop__badge ${copilot.detected ? '' : 'wr-cop__badge--quiet'}`}>
            <Icon name="sparkle" size={14} /> {copilot.detected ? 'Copilot style' : 'Copilot · not yet'}
          </span>
          <strong className="wr-cop__title">{copilot.archetype.title}</strong>
          <p className="wr-cop__tag">{copilot.archetype.tagline}</p>
        </div>

        {copilot.detected ? (
          <>
            <p className="wr-cop__line">{copilotLine(stats)}</p>
            <ul className="wr-cop__metrics" aria-label="Copilot statistics">
              {local && (
                <>
                  <LocalMetric label="Prompts" icon="comment" value={formatInt(local.prompts)} sub={`${formatInt(local.sessions)} ${plural(local.sessions, 'session')}`} />
                  <LocalMetric label="Tokens" icon="bolt" value={formatCompact(local.tokens)} sub="Input plus output" />
                </>
              )}
              <Metric
                label="Coding agent PRs"
                icon="pr"
                stat={copilot.codingAgentPrs}
                sub={
                  copilot.codingAgentPrsMerged.provenance !== 'unavailable'
                    ? `${formatInt(copilot.codingAgentPrsMerged.value)} merged`
                    : undefined
                }
              />
              <Metric label="PRs reviewed by Copilot" icon="eye" stat={copilot.reviewedByCopilot} />
              <Metric
                label="Co-authored commits"
                icon="commit"
                stat={copilot.coAuthoredCommits}
                sub="with a Copilot trailer"
              />
              {premium && (
                <li className="wr-cop-metric">
                  <div className="wr-tile__top">
                    <span className="wr-tile__label">
                      <Icon name="bolt" size={16} /> Premium requests
                    </span>
                  </div>
                  <strong className="wr-cop-metric__value">{formatInt(premium.totalRequests)}</strong>
                  {premium.favoriteModel && <span className="wr-hl__sub">Favourite: {premium.favoriteModel}</span>}
                </li>
              )}
            </ul>

            {(copilot.topAgentRepos.length > 0 || showPublicModels || (local && (local.surfaces.length > 1 || localModels.length > 0))) && (
              <div className="wr-cop__lists">
                {copilot.topAgentRepos.length > 0 && (
                  <div>
                    <h3 className="wr-cop__h">Where Copilot helped most</h3>
                    <ul className="wr-cop__repos">
                      {copilot.topAgentRepos.slice(0, 4).map((r) => (
                        <li key={r.fullName}>
                          <ExternalLink href={`https://github.com/${r.fullName}`}>{r.fullName}</ExternalLink>
                          <span>
                            {formatInt(r.count)} {plural(r.count, 'PR')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {local && local.surfaces.length > 1 && (
                  <div>
                    <h3 className="wr-cop__h">Where you use it</h3>
                    <ul className="wr-cop__models" data-testid="copilot-surface-list">
                      {local.surfaces.map((s) => (
                        <li key={s.id}>
                          <span>{s.label}</span>
                          <span className="wr-bar" aria-hidden="true">
                            <i style={{ width: `${Math.max(2, s.share * 100)}%` }} />
                          </span>
                          <span className="wr-cop__n">{formatPercent(s.share)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {localModels.length > 0 && (
                  <div>
                    <h3 className="wr-cop__h">Models you reach for</h3>
                    <ul className="wr-cop__models">
                      {localModels.map((m) => (
                        <li key={m.name}>
                          <span>{modelLabel(m.name)}</span>
                          <span className="wr-bar" aria-hidden="true">
                            <i style={{ width: `${(m.requests / maxLocalModel) * 100}%` }} />
                          </span>
                          <span className="wr-cop__n">{formatCompact(m.requests)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {showPublicModels && premium && (
                  <div>
                    <h3 className="wr-cop__h">Models you reach for</h3>
                    <ul className="wr-cop__models">
                      {premium.byModel.slice(0, 4).map((m) => (
                        <li key={m.model}>
                          <span>{m.model}</span>
                          <span className="wr-bar" aria-hidden="true">
                            <i style={{ width: `${(m.requests / maxModel) * 100}%` }} />
                          </span>
                          <span className="wr-cop__n">{formatInt(m.requests)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="wr-cop__empty">
            <p>
              No Copilot activity showed up in {stats.year}, and that is completely fine. Copilot can pair with you in your
              editor, review your pull requests and even take on issues as a coding agent.
            </p>
            <Button
              as="a"
              variant="secondary"
              size="medium"
              href="https://github.com/features/copilot"
              target="_blank"
              rel="noopener noreferrer"
              trailingVisual={<Icon name="arrow-up-right" size={16} />}
            >
              Meet Copilot
              <span className="wr-sr-only"> (opens in a new tab)</span>
            </Button>
          </div>
        )}
      </div>
    </Section>
  )
}

const archetypeIcons: Record<string, IconName> = {
  'weekend-warrior': 'calendar',
  'the-closer': 'check',
  'the-reviewer': 'eye',
  conversationalist: 'comment',
  'daily-driver': 'flame',
  polyglot: 'code',
  'open-source-wanderer': 'globe',
  'the-pioneer': 'repo',
  'the-maintainer': 'issue',
  'steady-builder': 'commit',
}

export function ArchetypeSection({ stats }: { stats: WrappedStats }) {
  const { archetype } = stats
  const icon = archetypeIcons[archetype.id] ?? 'sparkle'
  const tone = accents[archetype.accent] ?? accents.green
  const [ref, reveal] = useInView<HTMLElement>({ threshold: 0.45 })
  return (
    <Section
      id="you"
      eyebrow="The verdict"
      title="So… who were you this year?"
      lead="Read from your calendar, clock and collaboration patterns. Think horoscope, but with data."
    >
      <article
        ref={ref}
        className={`wr-arch ${reveal ? 'is-revealed' : ''}`}
        style={{ ['--a-main' as string]: tone.main, ['--a-soft' as string]: tone.soft, ['--a-deep' as string]: tone.deep }}
        aria-labelledby="archetype-title"
      >
        <div className="wr-arch__glow" aria-hidden="true" />
        <div className="wr-arch__icon" aria-hidden="true">
          <Icon name={icon} size={56} />
        </div>
        <div className="wr-arch__body">
          <span className="wr-arch__kicker">You are</span>
          <h3 id="archetype-title" className="wr-arch__title">
            {archetype.title}
          </h3>
          <p className="wr-arch__tag">{archetype.tagline}</p>
          {archetype.evidence.length > 0 && (
            <ul className="wr-arch__evidence" aria-label="Why we think so">
              {archetype.evidence.map((e, i) => (
                <li key={e} style={{ ['--i' as string]: i }}>
                  <Icon name="check" size={16} />
                  {e}
                </li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </Section>
  )
}
