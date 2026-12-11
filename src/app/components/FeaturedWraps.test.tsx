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
