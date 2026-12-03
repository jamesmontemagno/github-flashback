import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { YearsSection, hasYearsSection } from './YearsSection.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null

const mount = async (stats: WrappedStats) => {
  root = createRoot(host)
  await act(async () => {
    root!.render(<YearsSection stats={stats} />)
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(async () => {
  await act(async () => {
    root?.unmount()
  })
  root = null
  host.remove()
})

describe('hasYearsSection', () => {
  it('is true for the demo stories and false without a history', () => {
    expect(hasYearsSection(sampleStats('heavy'))).toBe(true)
    expect(hasYearsSection(sampleStats('light'))).toBe(true)
    expect(hasYearsSection({ ...sampleStats('heavy'), yearHistory: null })).toBe(false)
    expect(hasYearsSection({ ...sampleStats('heavy'), yearHistory: [{ year: 2025, total: 40 }] })).toBe(false)
  })
})

describe('YearsSection', () => {
  it('renders nothing without a history', async () => {
    await mount({ ...sampleStats('heavy'), yearHistory: null })
    expect(host.innerHTML).toBe('')
  })

  it('is the years chapter, with its heading', async () => {
    await mount(sampleStats('heavy'))
    const section = host.querySelector('section')
    expect(section?.id).toBe('section-years')
    expect(section?.textContent).toContain('Your years on GitHub')
    expect(section?.querySelector('h2')?.textContent).toBe('Look how far you’ve come.')
  })

  it('describes the chart as an image, in words', async () => {
    await mount(sampleStats('heavy'))
    const chart = host.querySelector('svg[role="img"]')
    expect(chart?.getAttribute('aria-label')).toMatch(/^Bar chart of your contributions for each year from 2011 to 2025\. Your biggest year was 2025 with [\d,]+ contributions\./)
    expect(host.querySelectorAll('.wr-years__col')).toHaveLength(15)
    expect(host.querySelector('.wr-years__col.is-selected')).not.toBeNull()
    expect(host.querySelector('.wr-years__col.is-peak')).not.toBeNull()
  })

  it('offers the same numbers as a table, newest first', async () => {
    const stats = sampleStats('heavy')
    await mount(stats)
    const rows = [...host.querySelectorAll('table tbody tr')]
    expect(rows).toHaveLength(15)
    expect(rows[0]?.querySelector('th')?.textContent).toBe('2025')
    expect(rows.at(-1)?.querySelector('th')?.textContent).toBe('2011')
    expect(rows.at(-1)?.querySelectorAll('td')[1]?.textContent).toBe('—')
    expect(host.querySelector('table')?.closest('details')).not.toBeNull()
    const latest = stats.yearHistory!.find((entry) => entry.year === 2025)!.total
    expect(rows[0]?.querySelector('td')?.textContent).toBe(latest.toLocaleString('en-US'))
  })

  it('switches years with plain links, marking the one on screen', async () => {
    await mount(sampleStats('heavy'))
    const links = [...host.querySelectorAll<HTMLAnchorElement>('.wr-years__chips a')]
    expect(links).toHaveLength(14)
    expect(links.find((a) => a.textContent === '2020')?.getAttribute('href')).toBe('#/u/octocat?year=2020')
    const current = host.querySelector('.wr-years__chips [aria-current="page"]')
    expect(current?.textContent).toBe('2025')
    expect(current?.tagName).toBe('SPAN')
    expect(host.querySelectorAll('[aria-current]')).toHaveLength(1)
  })

  it('points a quieter selected year at the biggest one', async () => {
    const base = sampleStats('heavy', 2025)
    const stats = { ...base, year: 2020 }
    await mount(stats)
    const peak = host.querySelector('.wr-years__call--peak')
    const peakYear = stats.yearHistory!.reduce((best, entry) => (entry.total >= best.total ? entry : best)).year
    expect(peak?.textContent).toContain(String(peakYear))
    expect(peak?.querySelector('a')?.getAttribute('href')).toBe(`#/u/octocat?year=${peakYear}`)
    expect(host.querySelector('.wr-years__chips [aria-current="page"]')?.textContent).toBe('2020')
  })

  it('celebrates the biggest year and says how long you have been here', async () => {
    await mount(sampleStats('heavy'))
    const text = host.querySelector('.wr-years__callouts')?.textContent ?? ''
    expect(text).toContain('Your biggest year')
    expect(text).toContain('The year you’re viewing')
    expect(text).toContain('On GitHub for')
    expect(text).toContain('14 years')
    expect(text).toContain('Versus 2024')
  })

  it('is honest about a year that is not over', async () => {
    const stats: WrappedStats = {
      ...sampleStats('heavy', 2026),
      generatedAt: '2026-04-01T09:00:00.000Z',
      isPartialYear: true,
    }
    await mount(stats)
    expect(host.querySelector('.wr-years__col.is-live')).not.toBeNull()
    expect(host.querySelector('.wr-years__chips [aria-current="page"]')?.textContent).toContain('so far')
    expect(host.querySelector('figcaption')?.textContent).toContain('2026 is still in progress')
    expect(host.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toContain('2026 is still in progress.')
  })

  it('keeps the total readable to screen readers while it counts up', async () => {
    const stats = sampleStats('heavy')
    await mount(stats)
    const lifetime = stats.yearHistory!.reduce((sum, entry) => sum + entry.total, 0)
    expect(host.querySelector('.wr-years__total .wr-sr-only')?.textContent).toBe(lifetime.toLocaleString('en-US'))
    expect(host.querySelector('.wr-years__total [aria-hidden="true"]')).not.toBeNull()
  })
})
