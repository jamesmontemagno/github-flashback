import { Heading } from '@primer/react-brand/esm'
/** Shared layout for loading, error, and empty screens: pixel-glyph art made of contribution squares + copy + actions. */
import type { ReactNode } from 'react'
import '../styles/status.css'
import '../styles/motion.css'

export type Glyph = 'question' | 'bang' | 'hourglass' | 'cross' | 'building' | 'wave'

const glyphs: Record<Glyph, string[]> = {
  question: ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  bang: ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  hourglass: ['#####', '.###.', '..#..', '..#..', '.#.#.', '.###.', '#####'],
  cross: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....', '.....'],
  building: ['.###.', '.#.#.', '.###.', '.#.#.', '.###.', '.#.#.', '#####'],
  wave: ['.....', '.#.#.', '#.#.#', '.....', '.#.#.', '#.#.#', '.....'],
}

export function GlyphArt({ glyph }: { glyph: Glyph }) {
  const rows = glyphs[glyph]
  return (
    <div className="wr-glyph" aria-hidden="true">
      {rows.flatMap((row, r) =>
        [...row].map((ch, c) => (
          <i
            key={`${r}-${c}`}
            className={`wr-heat ${ch === '#' ? 'wr-heat--4 wr-glyph__on' : r % 2 === c % 2 ? 'wr-heat--0' : 'wr-heat--0 wr-glyph__alt'}`}
            style={{ ['--d' as string]: `${(r + c) * 55}ms` }}
          />
        )),
      )}
    </div>
  )
}

interface StatusPanelProps {
  glyph: Glyph
  eyebrow: string
  title: string
  children: ReactNode
  actions?: ReactNode
  /** Extra content under the actions, such as an optional token entry. */
  footer?: ReactNode
  /** `alert` for failures so assistive tech announces them immediately. */
  role?: 'alert' | 'status'
  /** Decorative VCR tag in the panel corner ("NO SIGNAL"); the eyebrow and title carry the real message. */
  osd?: string
}

export function StatusPanel({ glyph, eyebrow, title, children, actions, footer, role, osd }: StatusPanelProps) {
  return (
    <section className="wr-status wr-container" aria-labelledby="status-title">
      <div className="wr-status__panel" role={role}>
        {osd && <span className="fb-osd" aria-hidden="true">{osd}</span>}
        <div className="wr-status__copy">
          <p className="wr-eyebrow">{eyebrow}</p>
          <Heading as="h1" size="1" id="status-title" className="wr-h1 wr-status__title">
            {title}
          </Heading>
          <div className="wr-status__body">{children}</div>
          {actions && <div className="wr-status__actions">{actions}</div>}
          {footer}
        </div>
        <GlyphArt glyph={glyph} />
      </div>
    </section>
  )
}
