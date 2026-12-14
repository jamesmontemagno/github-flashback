import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { brandConfig } from '../../brand/brand.config.ts'
import { arrangeFeatured, FEATURED_WRAPS, type FeaturedWrap } from '../featured.ts'
import { reportKinds } from '../reportKinds.ts'
import { useInView, useReducedMotion } from '../hooks.ts'
import { FeaturedLightbox } from './FeaturedLightbox.tsx'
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
  // The lightbox steps through each design once, in the order the lanes show them.
  const designs = useMemo(() => {
    const seen = new Set<string>()
    return rows.flat().filter((item) => !seen.has(item.src) && seen.add(item.src))
  }, [rows])
  const [viewing, setViewing] = useState<number | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const open = (item: FeaturedWrap, from: HTMLElement) => {
    opener.current = from
    setViewing(Math.max(0, designs.findIndex((d) => d.src === item.src)))
  }
  const close = () => setViewing(null)
  const isOpen = viewing !== null
  // Runs after the dialog unmounts, once the rest of the page is no longer inert.
  useEffect(() => {
    if (isOpen) return
    opener.current?.focus({ preventScroll: true })
    opener.current = null
  }, [isOpen])
  const moving = !reduced
  // Keyboard focus parks the drift at its start so the focused card can be scrolled into view; pointer focus doesn't.
  const [browsing, setBrowsing] = useState(false)
  const onLanesFocus = (event: FocusEvent<HTMLDivElement>) => {
    const card = event.target
    if (!moving || !card.classList.contains('wr-featured__card') || !isKeyboardFocus(card)) return
    setBrowsing(true)
    requestAnimationFrame(() => card.scrollIntoView?.({ block: 'nearest', inline: 'center' }))
  }
  const onLanesBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setBrowsing(false)
    event.currentTarget.querySelectorAll('.wr-featured__lane').forEach((lane) => (lane.scrollLeft = 0))
  }
  const classes = ['wr-featured', inView && 'is-in', moving ? 'is-moving' : 'is-still', (paused || viewing !== null) && 'is-paused', browsing && 'is-browsing']
    .filter(Boolean)
    .join(' ')
  return (
    <section ref={ref} className={classes} aria-labelledby="featured-title" data-testid="featured-wraps">
      <div className="wr-container wr-featured__head">
        <Heading as="h2" size="5" id="featured-title" className="wr-featured__title">Featured Flashbacks</Heading>
        {moving && (
          <Button type="button" variant="secondary" size="small" className="wr-featured__toggle"
            leadingVisual={<Icon name={paused ? 'play' : 'pause'} size={14} />} onClick={() => setPaused((p) => !p)}>
            {paused ? 'Play' : 'Pause'}<span className="wr-sr-only"> featured stories</span>
          </Button>
        )}
      </div>
      <div className="wr-featured__lanes" onFocus={onLanesFocus} onBlur={onLanesBlur}>
        {rows.map((row, r) => (
          <FeaturedLane key={r} items={row} row={r} moving={moving} onOpen={open} />
        ))}
      </div>
      <div className="wr-container wr-featured__submit">
        <p>Want to be featured? Open Share in your Flashback, choose a card, and select <strong>Download PNG</strong>.
          Attach the PNG to the GitHub issue. Submissions are public.</p>
        <Button as="a" variant="secondary" size="small"
          href={`${brandConfig.repoUrl}/issues/new?template=featured-card.yml`}>
          Submit yours
        </Button>
      </div>
      {viewing !== null && <FeaturedLightbox items={designs} index={viewing} onIndex={setViewing} onClose={close} />}
    </section>
  )
}

type OpenCard = (item: FeaturedWrap, from: HTMLElement) => void

function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return false
  }
}

function FeaturedLane({ items, row, moving, onOpen }: { items: FeaturedWrap[]; row: number; moving: boolean; onOpen: OpenCard }) {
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
                <FeaturedCard item={item} hidden={copy > 0} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}

function FeaturedCard({ item, hidden, onOpen }: { item: FeaturedWrap; hidden: boolean; onOpen: OpenCard }) {
  const kind = reportKinds[item.kind].label
  return (
    <button type="button" className={`wr-featured__card wr-featured__card--${item.kind}`} aria-haspopup="dialog"
      tabIndex={hidden ? -1 : undefined}
      onClick={(event) => onOpen(item, event.currentTarget)}>
      <img className="wr-featured__img" src={item.src} alt={item.alt} width={item.width} height={item.height}
        loading="lazy" decoding="async" draggable={false} />
      <span className="wr-featured__caption">
        <span className="wr-featured__kind">{kind}</span>
        <span className="wr-featured__label">{item.label}</span>
      </span>
    </button>
  )
}
