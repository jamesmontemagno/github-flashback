import { Fragment, useMemo, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { TrackDisclosure } from '../app/components/TrackDisclosure.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { formatCompact, formatDate, formatInt, formatPercent, hourLabel, plural, WEEKDAY_NAMES } from '../app/fmt.ts'
import { formatList } from '../stats/format.ts'
import { useCountUp, useInView } from '../app/hooks.ts'
import { surfaceShares, localHighlights, usageBrand } from './blend.ts'
import {
  calendarLayout,
  describeDay,
  formatMinutes,
  friendlyToolName,
  fusionAutoPrompts,
  headline,
  heatLevels,
  hoursSummary,
  modelRows,
  shares,
  topDays,
  WEEK_ORDER,
} from './derive.ts'
import { ModelsDialog } from './ModelsDialog.tsx'
import type { CopilotCliState } from './store.ts'
import type { CopilotCliUsage } from './types.ts'

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function CountUp({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>({ threshold: 0.3 })
  const live = useCountUp(value, seen)
  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{format(live)}</span>
      <span className="wr-sr-only">{format(value)}</span>
    </span>
  )
}

function Tile({ label, icon, value, format, sub }: { label: string; icon: IconName; value: number; format: (n: number) => string; sub: ReactNode }) {
  return (
    <li className="wr-card wr-tile">
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
      </div>
      <CountUp value={value} format={format} className="wr-tile__value" />
      <p className="wr-tile__sub">{sub}</p>
    </li>
  )
}

function Fact({ icon, label, value, sub }: { icon: IconName; label: string; value: string; sub: string }) {
  return (
    <li className="wr-card wr-tile wr-cli-fact">
      <span className="wr-tile__label">
        <Icon name={icon} size={16} />
        {label}
      </span>
      <strong className="wr-tile__value">{value}</strong>
      <p className="wr-tile__sub">{sub}</p>
    </li>
  )
}

function Legend({ label }: { label: string }) {
  return (
    <span className="wr-cli-legend" aria-hidden="true">
      Fewer
      {[0, 1, 2, 3, 4].map((l) => (
        <i key={l} className={`wr-cli-cell wr-cli-l${l}`} />
      ))}
      More <span className="wr-sr-only">{label}</span>
    </span>
  )
}

export function HourHeatmap({ hours }: { hours: number[][] }) {
  const level = useMemo(() => heatLevels(hours.flat()), [hours])
  const [hover, setHover] = useState<string | null>(null)
  const summary = hoursSummary(hours)
  const labelled = [0, 6, 12, 18]
  return (
    <div className="wr-card wr-cli-panel">
      <div className="wr-cli-panel__head">
        <div>
          <Heading as="h3" size="6" className="wr-h3">When you prompt</Heading>
          <p className="wr-muted wr-card__sub">Prompts by day and hour, in the time zone of the computer that made the file.</p>
        </div>
        <Legend label="Fewer prompts to more prompts" />
      </div>
      <div className="wr-cli-hours" role="img" aria-label={`Heatmap of prompts by day and hour. ${summary}`} onMouseLeave={() => setHover(null)}>
        <div className="wr-cli-hours__grid" aria-hidden="true">
          {WEEK_ORDER.map((d) => (
            <Fragment key={d}>
              <span className="wr-cli-hours__day">{SHORT_DAYS[d]}</span>
              {(hours[d] ?? []).map((n, h) => {
                const text = `${WEEKDAY_NAMES[d]} ${hourLabel(h)}: ${formatInt(n)} ${plural(n, 'prompt')}`
                return <i key={h} className={`wr-cli-cell wr-cli-l${level(n)}`} onMouseEnter={() => setHover(text)} />
              })}
            </Fragment>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="wr-cli-hours__tick">
              {labelled.includes(h) ? hourLabel(h).replace(' ', '').toLowerCase().replace('m', '') : ''}
            </span>
          ))}
        </div>
      </div>
      <p className="wr-cli-readout" aria-hidden="true">
        {hover ?? summary}
      </p>
      <TrackDisclosure title="View as a table" as="h4" icon="clock">
        <div className="wr-cli-table" tabIndex={0} role="region" aria-label="Prompts by day and hour, as a table">
          <table>
            <caption className="wr-sr-only">Prompts by day of the week (rows) and hour of the day (columns, 24-hour clock)</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                {Array.from({ length: 24 }, (_, h) => (
                  <th key={h} scope="col" title={hourLabel(h)}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {WEEK_ORDER.map((d) => (
                <tr key={d}>
                  <th scope="row">{WEEKDAY_NAMES[d]}</th>
                  {(hours[d] ?? []).map((n, h) => (
                    <td key={h}>{n === 0 ? '·' : formatInt(n)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TrackDisclosure>
    </div>
  )
}

const CELL = 11
const STEP = 14
const LEFT = 30
const TOP = 18

export function YearCalendar({ usage }: { usage: CopilotCliUsage }) {
  const layout = useMemo(() => calendarLayout(usage.year, usage.days), [usage.year, usage.days])
  const busiest = usage.busiestDay
  const best = useMemo(() => topDays(usage.days, 5), [usage.days])
  const summary = `Calendar of ${formatInt(usage.totals.activeDays)} active ${plural(usage.totals.activeDays, 'day')} in ${usage.year}.${busiest ? ` Busiest day: ${describeDay(busiest)}.` : ''}${usage.longestStreak ? ` Longest streak: ${usage.longestStreak.days} days.` : ''}`
  const [calRef, calSeen] = useInView<HTMLDivElement>({ threshold: 0.3 })
  return (
    <div className="wr-card wr-cli-panel">
      <div className="wr-cli-panel__head">
        <div>
          <Heading as="h3" size="6" className="wr-h3">Every day you showed up</Heading>
          <p className="wr-muted wr-card__sub">
            <strong className="wr-cli-strong">{formatInt(usage.totals.activeDays)}</strong> active {plural(usage.totals.activeDays, 'day')} in {usage.year}. Darker means more prompts.
          </p>
        </div>
        <Legend label="Fewer prompts to more prompts" />
      </div>
      <div ref={calRef} className={`wr-cli-cal ${calSeen ? 'is-seen' : ''}`} tabIndex={0} role="region" aria-label={`${usage.year} activity calendar (scrollable)`}>
        <svg
          className="wr-cli-cal__svg"
          viewBox={`0 0 ${LEFT + layout.weeks * STEP} ${TOP + 7 * STEP}`}
          role="img"
          aria-label={summary}
        >
          {layout.months.map((m) => (
            <text key={`${m.label}-${m.col}`} className="wr-cli-cal__label" x={LEFT + m.col * STEP} y={11}>
              {m.label}
            </text>
          ))}
          {[1, 3, 5].map((row) => (
            <text key={row} className="wr-cli-cal__label" x={0} y={TOP + row * STEP + CELL - 1}>
              {SHORT_DAYS[row]}
            </text>
          ))}
          {layout.cells.map((c) => (
            <rect
              key={c.date}
              className={`wr-cli-cal__cell wr-cli-l${c.level}`}
              x={LEFT + c.col * STEP}
              y={TOP + c.row * STEP}
              width={CELL}
              height={CELL}
              rx={2.5}
              style={{ ['--c' as string]: c.col, ['--r' as string]: c.row } as CSSProperties}
            >
              <title>{c.turns > 0 ? describeDay(c) : `${formatDate(c.date, 'short')}: no prompts`}</title>
            </rect>
          ))}
        </svg>
      </div>
      {best.length > 0 && (
        <TrackDisclosure title="Your busiest days" as="h4" icon="calendar">
          <ol className="wr-cli-topdays">
            {best.map((d) => (
              <li key={d.date}>{describeDay(d)}</li>
            ))}
          </ol>
        </TrackDisclosure>
      )}
    </div>
  )
}

function Bars({ rows, label }: { rows: Array<{ name: string; fraction: number; value: string; sub?: string }>; label: string }) {
  return (
    <ul className="wr-cli-bars" aria-label={label}>
      {rows.map((r, i) => (
        <li key={r.name} style={{ ['--i' as string]: i } as CSSProperties}>
          <div className="wr-cli-bars__row">
            <span className="wr-cli-bars__name" title={r.name}>
              {r.name}
            </span>
            <span className="wr-cli-bars__value">
              {r.value}
              {r.sub && <small>{r.sub}</small>}
            </span>
          </div>
          <span className="wr-bar" aria-hidden="true">
            <i style={{ width: `${Math.max(2, r.fraction * 100)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ModelMix({ usage }: { usage: CopilotCliUsage }) {
  const all = useMemo(() => modelRows(usage.models), [usage.models])
  const rows = shares(
    all.map((r) => ({ name: r.name, value: r.requests })),
    6,
  )
  const fusionAuto = fusionAutoPrompts(usage)
  const [showAll, setShowAll] = useState(false)
  return (
    <div className="wr-card wr-cli-panel">
      <div className="wr-cli-panel__head">
        <Heading as="h3" size="6" className="wr-h3">Your model mix</Heading>
        {all.length > 0 && (
          <button type="button" className="wr-cli-seeall" aria-haspopup="dialog" onClick={() => setShowAll(true)}>
            See all {formatInt(all.length)} {plural(all.length, 'model')}
            <Icon name="arrow-right" size={16} />
          </button>
        )}
      </div>
      <p className="wr-muted wr-card__sub">
        Share of model calls, including the ones {usageBrand(usage) === 'Copilot' ? 'Copilot' : 'your agents'} made on {usageBrand(usage) === 'Copilot' ? 'its' : 'their'} own. {formatInt(all.length)} {plural(all.length, 'model')} in the mix.
      </p>
      {rows.length === 0 ? (
        <p className="wr-muted">No model calls recorded.</p>
      ) : (
        <Bars
          label="Model mix"
          rows={rows.map((r) => ({ name: r.name, fraction: r.fraction, value: formatPercent(r.fraction), sub: `${formatCompact(r.value)} calls` }))}
        />
      )}
      {fusionAuto > 0 && (
        <div className="wr-cli-mix-highlight" data-testid="copilot-fusion-auto-mix">
          <span className="wr-cli-mix-highlight__label">
            <Icon name="sparkle" size={16} />
            Copilot Fusion &amp; Auto
          </span>
          <strong className="wr-cli-mix-highlight__value">
            {formatInt(fusionAuto)} {plural(fusionAuto, 'prompt')}
          </strong>
          <span className="wr-cli-mix-highlight__sub">where Copilot chose the models for you</span>
        </div>
      )}
      {showAll && <ModelsDialog rows={all} onClose={() => setShowAll(false)} />}
    </div>
  )
}

export function ToolsCard({ usage }: { usage: CopilotCliUsage }) {
  const max = Math.max(1, ...usage.tools.map((t) => t.count))
  return (
    <div className="wr-card wr-cli-panel">
      <Heading as="h3" size="6" className="wr-h3">Where {usageBrand(usage) === 'Copilot' ? 'Copilot' : 'your agents'} touched your files</Heading>
      <p className="wr-muted wr-card__sub">How many times it edited, created, or patched files for you. Counts only; no file names.</p>
      {usage.tools.length === 0 ? (
        <p className="wr-muted">No file edits recorded.</p>
      ) : (
        <Bars label="File edits by kind" rows={usage.tools.map((t) => ({ name: friendlyToolName(t.name), fraction: t.count / max, value: formatInt(t.count) }))} />
      )}
    </div>
  )
}

const TEAM: ReadonlyArray<{ key: keyof CopilotCliUsage['initiators']; label: string; className: string }> = [
  { key: 'user', label: 'Your prompts', className: 'user' },
  { key: 'agent', label: 'The agent’s own steps', className: 'agent' },
  { key: 'subAgent', label: 'Sub-agents', className: 'sub' },
  { key: 'other', label: 'Housekeeping', className: 'other' },
]

export function Teamwork({ usage }: { usage: CopilotCliUsage }) {
  const total = TEAM.reduce((sum, t) => sum + usage.initiators[t.key], 0)
  const perPrompt = usage.totals.turns > 0 ? usage.totals.modelCalls / usage.totals.turns : 0
  return (
    <div className="wr-card wr-cli-panel">
      <Heading as="h3" size="6" className="wr-h3">Teamwork</Heading>
      <p className="wr-muted wr-card__sub">
        {perPrompt >= 2
          ? `For every prompt you typed, about ${Math.round(perPrompt)} model calls happened behind the scenes.`
          : 'Who started each model call.'}
      </p>
      {total === 0 ? (
        <p className="wr-muted">No breakdown in this file.</p>
      ) : (
        <>
          <div className="wr-cli-stack" role="img" aria-label={TEAM.map((t) => `${t.label}: ${formatPercent(usage.initiators[t.key] / total, 1)}`).join('. ')}>
            {TEAM.filter((t) => usage.initiators[t.key] > 0).map((t) => (
              <i key={t.key} className={`wr-cli-seg wr-cli-seg--${t.className}`} style={{ flexGrow: usage.initiators[t.key] }} />
            ))}
          </div>
          <ul className="wr-cli-teamlist">
            {TEAM.map((t) => (
              <li key={t.key}>
                <i className={`wr-cli-swatch wr-cli-seg--${t.className}`} aria-hidden="true" />
                <span>{t.label}</span>
                <strong>{formatPercent(usage.initiators[t.key] / total, usage.initiators[t.key] > 0 && usage.initiators[t.key] / total < 0.1 ? 1 : 0)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

export function Repos({ usage }: { usage: CopilotCliUsage }) {
  if (!usage.repos || usage.repos.length === 0) return null
  const max = Math.max(1, ...usage.repos.map((r) => r.count))
  return (
    <div className="wr-card wr-cli-panel">
      <Heading as="h3" size="6" className="wr-h3">Where you used it</Heading>
      <p className="wr-muted wr-card__sub">Repository names you chose to include, with how many sessions you started in each.</p>
      <Bars
        label="Sessions by repository"
        rows={usage.repos.slice(0, 10).map((r) => ({ name: r.name, fraction: r.count / max, value: formatInt(r.count), sub: plural(r.count, 'session') }))}
      />
    </div>
  )
}

export function Surfaces({ usage }: { usage: CopilotCliUsage }) {
  const rows = surfaceShares(usage)
  if (rows.length < 2) return null
  const { premiumAtLeast } = localHighlights(usage)
  const untracked = rows.filter((r) => !r.surface.premiumTracked)
  return (
    <div className="wr-card wr-cli-panel" data-testid="copilot-surfaces">
      <Heading as="h3" size="6" className="wr-h3">Where you use {usageBrand(usage)}</Heading>
      <p className="wr-muted wr-card__sub">
        Share of your prompts in each place. {rows.length} {plural(rows.length, 'surface')} in your export.
      </p>
      <Bars
        label={`Prompts by ${usageBrand(usage) === 'Copilot' ? 'Copilot surface' : 'agent'}`}
        rows={rows.map((r) => {
          const premium = r.surface.premiumTracked ? `≈${formatInt(r.surface.totals.premiumRequests)} premium` : 'premium n/a'
          return {
            name: r.label,
            fraction: r.share,
            value: formatPercent(r.share),
            sub: `${formatInt(r.prompts)} ${plural(r.prompts, 'prompt')} · ${formatInt(r.sessions)} ${plural(r.sessions, 'session')} · ${premium}`,
          }
        })}
      />
      {untracked.length > 0 && (
        <p className="wr-cli-note">
          {formatList(untracked.map((r) => r.label))} {untracked.length === 1 ? 'does' : 'do'} not record premium requests, so{' '}
          {premiumAtLeast ? 'the premium total is “at least” that many' : 'there is no premium figure for it'}.
        </p>
      )}
    </div>
  )
}

/** The headline tiles and highlights for an export: sessions, prompts, tokens, premium requests, streaks, and more. */
export function UsageNumbers({ usage }: { usage: CopilotCliUsage }) {
  const { totals } = usage
  const perPrompt = totals.turns > 0 ? totals.modelCalls / totals.turns : 0
  const perSession = totals.sessions > 0 ? totals.turns / totals.sessions : 0
  const tokens = totals.inputTokens + totals.outputTokens
  const cacheShare = totals.inputTokens > 0 ? totals.cacheReadTokens / totals.inputTokens : 0
  const { premiumKnown, premiumAtLeast } = localHighlights(usage)
  const brand = usageBrand(usage)
  return (
    <>
      <ul className="wr-tiles" aria-label={`${brand} statistics`}>
        <Tile
          label="Sessions"
          icon="commit"
          value={totals.sessions}
          format={formatInt}
          sub={perSession >= 1.5 ? `About ${Math.round(perSession)} prompts each` : 'Each one a fresh start'}
        />
        <Tile label="Prompts" icon="comment" value={totals.turns} format={formatInt} sub={perPrompt >= 2 ? `About ${Math.round(perPrompt)} model calls each` : 'Typed by you'} />
        <Tile label="Active days" icon="calendar" value={totals.activeDays} format={formatInt} sub={`In ${usage.year}`} />
        <Tile
          label="Tokens"
          icon="bolt"
          value={tokens}
          format={formatCompact}
          sub={cacheShare > 0.05 ? `${formatPercent(cacheShare)} of what ${brand} read came from cache` : 'Input plus output'}
        />
        <Tile
          label="Premium requests"
          icon="star"
          value={totals.premiumRequests}
          format={premiumKnown ? (n) => `${premiumAtLeast ? 'at least ' : ''}≈${formatInt(n)}` : () => 'n/a'}
          sub={
            premiumKnown
              ? premiumAtLeast
                ? 'An estimate, and a floor: VS Code does not record premium requests'
                : 'An estimate: each prompt once, times its model’s multiplier'
              : 'These surfaces do not record premium requests'
          }
        />
        <Tile label="Time in sessions" icon="clock" value={totals.sessionMinutes} format={formatMinutes} sub="Active time; long idle gaps are skipped" />
      </ul>

      <ul className="wr-cli-facts" aria-label="Highlights">
        {usage.longestStreak && (
          <Fact
            icon="flame"
            label="Longest streak"
            value={`${usage.longestStreak.days} ${plural(usage.longestStreak.days, 'day')}`}
            sub={`${formatDate(usage.longestStreak.start, 'monthDay')} to ${formatDate(usage.longestStreak.end, 'monthDay')}`}
          />
        )}
        {usage.busiestDay && (
          <Fact
            icon="calendar"
            label="Busiest day"
            value={`${formatInt(usage.busiestDay.turns)} ${plural(usage.busiestDay.turns, 'prompt')}`}
            sub={`${formatDate(usage.busiestDay.date, 'monthDay')} · ${formatInt(usage.busiestDay.sessions)} ${plural(usage.busiestDay.sessions, 'session')}`}
          />
        )}
        {usage.longestSession && (
          <Fact
            icon="clock"
            label="Longest session"
            value={formatMinutes(usage.longestSession.minutes)}
            sub={`${formatInt(usage.longestSession.turns)} ${plural(usage.longestSession.turns, 'prompt')}${usage.longestSession.date ? ` · ${formatDate(usage.longestSession.date, 'monthDay')}` : ''}`}
          />
        )}
        {fusionAutoPrompts(usage) > 0 && (
          <Fact
            icon="sparkle"
            label="Copilot Fusion & Auto"
            value={`${formatInt(fusionAutoPrompts(usage))} ${plural(fusionAutoPrompts(usage), 'prompt')}`}
            sub="Copilot chose the models for you"
          />
        )}
        {totals.reasoningTokens > 0 && (
          <Fact
            icon="sparkle"
            label="Reasoning tokens"
            value={formatCompact(totals.reasoningTokens)}
            sub={`Thinking ${brand} did before it answered`}
          />
        )}
      </ul>
    </>
  )
}

interface ReportProps {
  cli: CopilotCliState & { usage: CopilotCliUsage }
  rememberFailed: boolean
  onForget: () => void
  onPickFile: () => void
  onUseOwn: () => void
  onRemember: (on: boolean) => void
}

/** Everything shown once a Copilot export (or the synthetic example) is loaded. */
export function Report({ cli, rememberFailed, onForget, onPickFile, onUseOwn, onRemember }: ReportProps) {
  const { usage } = cli
  const isExample = cli.source === 'example'
  const words = headline(usage)
  const exported = usage.generatedAt ? formatDate(usage.generatedAt.slice(0, 10), 'short') : null
  const brand = usageBrand(usage)

  return (
    <div className="wr-cli wr-cli--loaded">
      <div className={`wr-cli-bar ${isExample ? 'is-example' : ''}`}>
        <p className="wr-cli-bar__what">
          <Icon name={isExample ? 'sparkle' : 'lock'} size={16} />
          {isExample ? (
            <span>
              <strong>Made-up example data.</strong> None of this is yours; it is generated right here in your browser.
            </span>
          ) : (
            <span>
              <strong>Stays in your browser.</strong> {cli.source === 'saved' ? 'Loaded from this device' : 'Loaded from your file'}
              {exported ? `, exported ${exported}` : ''}.
            </span>
          )}
        </p>
        <div className="wr-cli-bar__actions">
          {!isExample && (
            <label className="wr-cli-remember">
              <input type="checkbox" checked={cli.remembered} onChange={(event) => onRemember(event.target.checked)} />
              <span>Remember on this device</span>
            </label>
          )}
          {isExample ? (
            <Button type="button" variant="primary" onClick={onUseOwn}>
              Use my own file
            </Button>
          ) : (
            <Button variant="secondary" size="medium" type="button" className="wr-cli-btn--sm" onClick={onPickFile}>
              Choose another file
            </Button>
          )}
          <Button variant="secondary" size="medium" type="button" className="wr-cli-btn--sm" onClick={onForget}>
            {isExample ? 'Clear example' : 'Forget'}
          </Button>
        </div>
        {!isExample && (
          <p className="wr-cli-bar__hint">
            {rememberFailed
              ? 'This browser would not save it, so it stays in memory only.'
              : cli.remembered
                ? 'Saved in this browser only (just the totals). “Forget” removes it.'
                : 'Not saved anywhere. Closing or refreshing this tab forgets it.'}
          </p>
        )}
      </div>

      <div className="wr-card wr-cli-headline">
        <span className="wr-chip wr-chip--accent">
          <Icon name="sparkle" size={14} />
          {brand} · {usage.year}
        </span>
        <Heading as="h3" size="6" className="wr-h2">{words.title}</Heading>
        <p className="wr-lead">{words.lines.join(' ')}</p>
      </div>

      <UsageNumbers usage={usage} />

      <Surfaces usage={usage} />
      <HourHeatmap hours={usage.hours} />
      <YearCalendar usage={usage} />

      <div className="wr-cli-trio">
        <ModelMix usage={usage} />
        <ToolsCard usage={usage} />
        <Teamwork usage={usage} />
      </div>
      <Repos usage={usage} />

      <p className="wr-cli-foot wr-muted">
        Numbers come from the history your own {brand === 'Copilot' ? 'Copilot' : 'agents'} keep on your machine, summarised by the export script or prompt. The
        premium-request figure is an estimate, not a bill. {cli.notes.length > 0 && cli.notes.join(' ')}
      </p>
    </div>
  )
}
