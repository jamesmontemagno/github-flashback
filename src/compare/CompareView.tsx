import { Heading } from '@primer/react-brand/esm'
import type { Ref } from 'react'
import { routeHref } from '../app/router.ts'
import { Icon } from '../app/components/icons.tsx'
import { ReportSun } from '../app/components/ReportSun.tsx'
import type { WrappedStats } from '../stats/types.ts'
import { groupOrder, groupTitles, rowSummary, type CompareRow, type RowSide, type Side } from './rows.ts'
import type { Verdict } from './verdict.ts'

export interface CompareViewProps {
  a: WrappedStats
  b: WrappedStats
  verdict: Verdict
  year: number
  demo: boolean
  headingRef: Ref<HTMLHeadingElement>
}

function Face({ stats, name }: { stats: WrappedStats; name: string }) {
  const url = stats.profile.avatarUrl
  return url ? (
    <img className="wr-cmp-face wr-cmp-face--lg" src={url} alt="" width={72} height={72} referrerPolicy="no-referrer" />
  ) : (
    <span className="wr-cmp-face wr-cmp-face--lg wr-cmp-face--mono" aria-hidden="true">
      {name.replace(/^@/, '').slice(0, 1).toUpperCase()}
    </span>
  )
}

interface ProfileProps {
  side: Side
  stats: WrappedStats
  name: string
  won: number
  leading: boolean
  year: number
  demo: boolean
}

function Profile({ side, stats, name, won, leading, year, demo }: ProfileProps) {
  const login = stats.profile.login || stats.username
  const langs = stats.languages.filter((l) => l.name !== 'Other').slice(0, 3)
  const profileUrl = stats.profile.htmlUrl || `https://github.com/${login}`
  // When the display name is just the login, the name itself links to GitHub instead of repeating "@login" below it.
  const nameIsLogin = name.replace(/^@/, '').toLowerCase() === login.toLowerCase()
  return (
    <article className="wr-cmp-profile" data-side={side} data-lead={leading || undefined} aria-label={`${name}, ${won} ${won === 1 ? 'round' : 'rounds'} won`}>
      <Face stats={stats} name={name} />
      <div className="wr-cmp-profile__who">
        <Heading as="h2" size="4" className="wr-cmp-profile__name">
          {nameIsLogin ? (
            <a className="wr-cmp-profile__namelink" href={profileUrl} target="_blank" rel="noreferrer noopener">
              {name}
              <span className="wr-sr-only"> on GitHub (opens in a new tab)</span>
            </a>
          ) : (
            name
          )}
        </Heading>
        {!nameIsLogin && (
          <p className="wr-cmp-profile__login">
            <a href={profileUrl} target="_blank" rel="noreferrer noopener">
              @{login}
              <span className="wr-sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        )}
      </div>
      {langs.length > 0 && (
        <ul className="wr-cmp-profile__langs" aria-label={`Top languages for ${name}`}>
          {langs.map((lang) => (
            <li key={lang.name} className="wr-chip">
              <span className="wr-cmp-dot" style={{ background: lang.color }} aria-hidden="true" />
              {lang.name}
            </li>
          ))}
        </ul>
      )}
      {!demo && (
        <a className="wr-link-button wr-cmp-profile__link" href={routeHref({ name: 'results', username: login, year })}>
          Open full Flashback <Icon name="arrow-right" size={14} />
        </a>
      )}
    </article>
  )
}

function Cell({ side, data, row, who }: { side: Side; data: RowSide; row: CompareRow; who: string }) {
  const leading = row.edge === side
  const tied = row.edge === 'tie'
  return (
    <div className="wr-cmp-cell" data-side={side} data-lead={leading || undefined} data-tie={tied || undefined} data-na={!data.available || undefined}>
      <span className="wr-cmp-cell__who">{who}</span>
      <p className="wr-cmp-cell__value">
        {row.kind === 'text' && data.color && <span className="wr-cmp-dot wr-cmp-dot--lg" style={{ background: data.color }} aria-hidden="true" />}
        {data.display}
        {leading && (row.scored ? <span className="wr-cmp-edge">Edge</span> : <span className="wr-cmp-edge wr-cmp-edge--bonus">Ahead</span>)}
      </p>
      {data.sub && <p className="wr-cmp-cell__sub">{data.sub}</p>}
      <span className="wr-cmp-bar" aria-hidden="true" data-empty={data.share <= 0 || undefined}>
        <span className="wr-cmp-bar__fill" style={{ width: `${Math.round(Math.min(1, Math.max(0, data.share)) * 100)}%`, ...(row.kind === 'text' && data.color ? { background: data.color } : {}) }} />
      </span>
    </div>
  )
}

function Row({ row, names }: { row: CompareRow; names: { a: string; b: string } }) {
  return (
    <li className="wr-cmp-row" data-edge={row.edge} data-kind={row.kind} data-scored={row.scored || undefined}>
      <p className="wr-sr-only">{rowSummary(row, names.a, names.b)}</p>
      <div className="wr-cmp-row__grid" aria-hidden="true">
        <Cell side="a" data={row.a} row={row} who={names.a} />
        <div className="wr-cmp-row__label">
          {row.label}
          {row.edge === 'tie' && <span className="wr-cmp-row__tie">{row.kind === 'text' ? 'Same pick' : 'Dead heat'}</span>}
        </div>
        <Cell side="b" data={row.b} row={row} who={names.b} />
      </div>
      {row.footnote && <p className="wr-cmp-row__note">{row.footnote}</p>}
    </li>
  )
}

export function CompareView({ a, b, verdict, year, demo, headingRef }: CompareViewProps) {
  const { names, tally, leader } = verdict
  return (
    <div className="wr-cmp-view">
      <h1 ref={headingRef} tabIndex={-1} className="wr-sr-only">
        {names.a} vs {names.b} · {year}
        {a.isPartialYear || b.isPartialYear ? ' · year so far' : ''}
      </h1>

      <div className="wr-cmp-faceoff">
        <Profile side="a" stats={a} name={names.a} won={tally.a} leading={leader === 'a'} year={year} demo={demo} />
        <div className="wr-cmp-score" role="group" aria-label={`Score: ${names.a} ${tally.a}, ${names.b} ${tally.b}, and ${tally.tie} dead ${tally.tie === 1 ? 'heat' : 'heats'}`}>
          <ReportSun />
          <p className="wr-cmp-score__nums" aria-hidden="true">
            <span data-lead={leader === 'a' || undefined}>{tally.a}</span>
            <span className="wr-cmp-score__dash">–</span>
            <span data-lead={leader === 'b' || undefined}>{tally.b}</span>
          </p>
          <p className="wr-cmp-score__caption" aria-hidden="true">
            rounds won{tally.tie > 0 ? ` · ${tally.tie} dead ${tally.tie === 1 ? 'heat' : 'heats'}` : ''}
          </p>
        </div>
        <Profile side="b" stats={b} name={names.b} won={tally.b} leading={leader === 'b'} year={year} demo={demo} />
      </div>

      <div className="wr-cmp-groups">
        {/* Keeps whose column is whose in view once the face-off scrolls away; mobile cells carry their own names. */}
        <div className="wr-cmp-stickyhead" aria-hidden="true">
          <span className="wr-cmp-stickyhead__name" data-side="a" data-lead={leader === 'a' || undefined}>{names.a}</span>
          <span className="wr-cmp-stickyhead__score">
            <span data-lead={leader === 'a' || undefined}>{tally.a}</span>–<span data-lead={leader === 'b' || undefined}>{tally.b}</span>
          </span>
          <span className="wr-cmp-stickyhead__name" data-side="b" data-lead={leader === 'b' || undefined}>{names.b}</span>
        </div>
        {groupOrder.map((group) => {
          const rows = verdict.rows.filter((r) => r.group === group)
          if (rows.length === 0) return null
          return (
            <section key={group} className="wr-cmp-group" aria-labelledby={`wr-cmp-group-${group}`}>
              <Heading as="h2" size="3" id={`wr-cmp-group-${group}`} className="wr-cmp-group__title">
                {groupTitles[group]}
              </Heading>
              <ul className="wr-cmp-group__rows">
                {rows.map((row) => (
                  <Row key={row.id} row={row} names={names} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
      <p className="wr-cmp-legend wr-muted">
        <span className="wr-edge-key" aria-hidden="true" />
        <span>
          Edge marks a round win that counts toward the score. Ahead marks a bonus row, such as total contributions,
          busiest month, or the Copilot review and co-author counts, that is just for fun. ≈ means an estimate, and n/a
          means GitHub could not tell us. Public GitHub activity only for both profiles. Private activity is never
          included.
        </span>
      </p>
    </div>
  )
}
