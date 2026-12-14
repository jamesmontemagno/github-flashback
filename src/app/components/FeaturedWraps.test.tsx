// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { arrangeFeatured, FEATURED_WRAPS } from '../featured.ts'
import { FeaturedWraps } from './FeaturedWraps.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

const mockReducedMotion = (reduce: boolean) =>
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(window, 'matchMedia')
})

/** Small seeded PRNG so shuffles are reproducible. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

it('deals every featured wrap into looping rows without repeating an image back to back', () => {
  for (let seed = 0; seed < 200; seed++) {
    const rows = arrangeFeatured(FEATURED_WRAPS, 2, seeded(seed))
    expect(rows.flat().map((item) => item.id).sort()).toEqual(FEATURED_WRAPS.map((item) => item.id).sort())
    for (const row of rows) {
      row.forEach((item, i) => expect(item.src, `seed ${seed}`).not.toBe(row[(i + 1) % row.length].src))
    }
  }
})

it('loops two drifting lanes with hidden duplicates and a pause control', () => {
  mockReducedMotion(false)
  act(() => root.render(<FeaturedWraps />))
  const section = host.querySelector('[data-testid="featured-wraps"]')!
  expect(section.querySelector('h2')?.textContent).toBe('Featured Flashbacks')
  const lanes = section.querySelectorAll('.wr-featured__lane')
  expect(lanes).toHaveLength(2)
  for (const lane of lanes) {
    const sets = lane.querySelectorAll('.wr-featured__set')
    expect(sets).toHaveLength(2)
    expect(sets[1].getAttribute('aria-hidden')).toBe('true')
  }
  expect(section.querySelectorAll('.wr-featured__set:not([aria-hidden]) img[alt]:not([alt=""])')).toHaveLength(FEATURED_WRAPS.length)

  const toggle = section.querySelector<HTMLButtonElement>('.wr-featured__toggle')!
  expect(toggle.textContent).toBe('Pause featured stories')
  act(() => toggle.click())
  expect(section.classList).toContain('is-paused')
  expect(toggle.textContent).toBe('Play featured stories')
})

it('opens a card in a lightbox, steps through each design, and returns focus on close', () => {
  mockReducedMotion(false)
  act(() => root.render(<FeaturedWraps />))
  const section = host.querySelector('[data-testid="featured-wraps"]')!
  const card = section.querySelector<HTMLButtonElement>('.wr-featured__set:not([aria-hidden]) .wr-featured__card')!
  expect(section.querySelector('.wr-featured__set[aria-hidden] .wr-featured__card')?.getAttribute('tabindex')).toBe('-1')
  const designs = new Set(FEATURED_WRAPS.map((item) => item.src)).size

  card.focus()
  act(() => card.click())
  const dialog = host.querySelector<HTMLDialogElement>('[data-testid="featured-lightbox"]')!
  expect(dialog.hasAttribute('open')).toBe(true)
  expect(section.classList).toContain('is-paused')
  expect(dialog.querySelector('img')?.getAttribute('src')).toBe(card.querySelector('img')?.getAttribute('src'))
  expect(dialog.querySelector('.wr-lightbox__count')?.textContent).toBe(`1 of ${designs}`)

  const seen = new Set<string | null>()
  for (let i = 0; i < designs; i++) {
    seen.add(dialog.querySelector('img')!.getAttribute('src'))
    act(() => dialog.querySelector<HTMLButtonElement>('[aria-label="Next Flashback"]')!.click())
  }
  expect(seen.size).toBe(designs)
  expect(dialog.querySelector('.wr-lightbox__count')?.textContent).toBe(`1 of ${designs}`)
  act(() => {
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  })
  expect(dialog.querySelector('.wr-lightbox__count')?.textContent).toBe(`${designs} of ${designs}`)

  act(() => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
  expect(host.querySelector('[data-testid="featured-lightbox"]')).toBeNull()
  expect(section.classList).not.toContain('is-paused')
  expect(document.activeElement).toBe(card)
})

it('shows still, keyboard-scrollable lanes when motion is reduced', () => {
  mockReducedMotion(true)
  act(() => root.render(<FeaturedWraps />))
  const section = host.querySelector('[data-testid="featured-wraps"]')!
  expect(section.classList).toContain('is-still')
  expect(section.querySelector('.wr-featured__toggle')).toBeNull()
  expect(section.querySelectorAll('.wr-featured__set')).toHaveLength(2)
  for (const lane of section.querySelectorAll('.wr-featured__lane')) {
    expect(lane.getAttribute('tabindex')).toBe('0')
    expect(lane.getAttribute('role')).toBe('region')
  }
})

it.each([
  ['compare', 'Head to head'],
  ['ai', 'AI usage'],
] as const)('labels a featured %s card consistently in the lane and lightbox', (kind, label) => {
  mockReducedMotion(true)
  const items = FEATURED_WRAPS.filter((item) => item.kind === kind)
  act(() => root.render(<FeaturedWraps items={items} />))
  const card = host.querySelector<HTMLButtonElement>('.wr-featured__card')!
  expect(card.querySelector('.wr-featured__kind')?.textContent).toBe(label)
  expect(card.querySelector('img')?.getAttribute('loading')).toBe('lazy')
  expect(card.querySelector('img')?.getAttribute('decoding')).toBe('async')
  act(() => card.click())
  expect(host.querySelector('.wr-lightbox__title .wr-featured__kind')?.textContent).toBe(label)
})
