import { useState, type CSSProperties } from 'react'
import { Button, Heading, Text } from '@primer/react-brand/esm'
import { arrangeFeatured, FEATURED_WRAPS, type FeaturedWrap } from '../featured.ts'
import { useInView, useReducedMotion } from '../hooks.ts'
import { Icon } from './icons.tsx'
import '../styles/featured.css'
import '../styles/motion.css'

const ROWS = 2
/** Seconds each card spends crossing the lane; the second lane runs a touch slower so the rows drift apart. */
const SECONDS_PER_CARD = [6, 7.5]

/** A drifting, randomly ordered showcase of finished Flashbacks for the landing page. */
export function FeaturedWraps({ items = FEATURED_WRAPS }: { items?: readonly FeaturedWrap[] }) {
  const reduced = useReducedMotion()
  const [rows] = useState(() => arrangeFeatured(items, ROWS))
  const [paused, setPaused] = useState(false)
  const [ref, inView] = useInView<HTMLElement>({ threshold: 0.15 })
  const moving = !reduced
  const classes = ['wr-featured', inView && 'is-in', moving ? 'is-moving' : 'is-still', paused && 'is-paused'].filter(Boolean).join(' ')
  return (
    <section ref={ref} className={classes} aria-labelledby="featured-title" data-testid="featured-wraps">
      <div className="wr-container wr-featured__head">
        <div className="wr-featured__intro">
          <Heading as="h2" size="5" id="featured-title"           className="wr-featured__title">Featured Flashbacks</Heading>
                    <Text as="p" size="200" variant="muted" className="wr-featured__lead">Sample profile and repository stories, flashed back.</Text>
        </div>
        {moving && (
          <Button type="button" variant="secondary" size="small" className="wr-featured__toggle"
            leadingVisual={<Icon name={paused ? 'play' : 'pause'} size={14} />} onClick={() => setPaused((p) => !p)}>
            {paused ? 'Play' : 'Pause'}<span className="wr-sr-only"> featured stories</span>
          </Button>
        )}
      </div>
      <div className="wr-featured__lanes">
        {rows.map((row, r) => (
          <FeaturedLane key={r} items={row} row={r} moving={moving} />
        ))}
      </div>
    </section>
  )
}

function FeaturedLane({ items, row, moving }: { items: FeaturedWrap[]; row: number; moving: boolean }) {
  const copies = moving ? 2 : 1
  const style = { ['--wr-featured-duration' as string]: `${items.length * SECONDS_PER_CARD[row % SECONDS_PER_CARD.length]}s` } as CSSProperties
  // Without motion the lane becomes a plain horizontal scroller, so it needs to be reachable from the keyboard.
  const scroller = moving ? {} : { tabIndex: 0, role: 'region', 'aria-label': `Featured Flashbacks, row ${row + 1}` }
  return (
    <div className={`wr-featured__lane${row % 2 ? ' wr-featured__lane--reverse' : ''}`} {...scroller}>
      <div className="wr-featured__track" style={style}>
        {Array.from({ length: copies }, (_, copy) => (
          // The second copy only exists to make the loop seamless.
          <ul key={copy} role="list" className="wr-featured__set" aria-hidden={copy > 0 || undefined}>
            {items.map((item, i) => (
              <li key={item.id} className="wr-featured__item" style={{ ['--i' as string]: row * 2 + i } as CSSProperties}>
                <FeaturedCard item={item} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}

function FeaturedCard({ item }: { item: FeaturedWrap }) {
  return (
    <figure className={`wr-featured__card wr-featured__card--${item.kind}`}>
      <img className="wr-featured__img" src={item.src} alt={item.alt} width={item.width} height={item.height}
        loading="lazy" decoding="async" draggable={false} />
      <figcaption className="wr-featured__caption">
        <span className="wr-featured__kind">{item.kind === 'repo' ? 'Repo' : 'Profile'}</span>
        <span className="wr-featured__label">{item.label}</span>
      </figcaption>
    </figure>
  )
}
