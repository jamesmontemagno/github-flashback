import { describe, expect, it } from 'vitest'
import { AbortedError } from '../errors.ts'
import { jsonResponse } from '../__fixtures__/mockGitHub.ts'
import { profileGraphBody } from '../__fixtures__/profileGraph.ts'
import { fetchProfileGraph, graphCanCover, parseProfileGraph } from './profileGraph.ts'

const TODAY = '2026-03-12'
const SPAN = { from: '2026-01-01', to: TODAY }
const COUNTS = { '2025-12-31': 50, '2026-01-01': 3, '2026-02-14': 7, [TODAY]: 2 }

describe('parseProfileGraph', () => {
  it('keeps every day of the year so far, as the profile counts it, and drops the rest of the window', () => {
    const graph = parseProfileGraph(profileGraphBody(TODAY, COUNTS), SPAN)

    expect(graph?.days).toHaveLength(71)
    expect(graph?.days[0]).toEqual({ date: '2026-01-01', count: 3, level: 3 })
    expect(graph?.days.at(-1)).toEqual({ date: TODAY, count: 2, level: 2 })
    expect(graph?.days.reduce((sum, day) => sum + day.count, 0)).toBe(12)
  })

  it('accepts a graph whose today trails ours by a day', () => {
    const graph = parseProfileGraph(profileGraphBody('2026-03-11', COUNTS), SPAN)
    expect(graph?.days.at(-1)).toEqual({ date: TODAY, count: 0, level: 0 })
  })

  it('rejects a graph that does not reach back to January 1', () => {
    expect(parseProfileGraph(profileGraphBody(TODAY, COUNTS), { from: '2025-01-01', to: '2025-12-31' })).toBeNull()
  })

  it('rejects anything whose days do not add up or whose shape changed', () => {
    const body = profileGraphBody(TODAY, COUNTS)
    expect(parseProfileGraph({ ...body, total_contributions: 63 }, SPAN)).toBeNull()
    expect(parseProfileGraph({ ...body, weeks: [{ ...body.weeks[0], first_day: '2025-03-10' }, ...body.weeks.slice(1)] }, SPAN)).toBeNull()
    expect(parseProfileGraph({ ...body, weeks: 'soon' }, SPAN)).toBeNull()
    expect(parseProfileGraph('<html>', SPAN)).toBeNull()
  })
})

describe('graphCanCover', () => {
  it('only asks when the graph could reach the first day of the year', () => {
    expect(graphCanCover(SPAN, TODAY)).toBe(true)
    expect(graphCanCover({ from: '2025-01-01', to: '2025-12-31' }, '2026-01-06')).toBe(true)
    expect(graphCanCover({ from: '2025-01-01', to: '2025-12-31' }, '2026-01-07')).toBe(false)
  })
})

describe('fetchProfileGraph', () => {
  it('reads github.com/<login>.contribs without credentials or a referrer', async () => {
    const seen: { url: string; init?: RequestInit }[] = []
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seen.push({ url, init })
      return jsonResponse(profileGraphBody(TODAY, COUNTS))
    }) as typeof fetch

    const graph = await fetchProfileGraph(fetchImpl, 'monalisa', SPAN)

    expect(graph?.days).toHaveLength(71)
    expect(seen).toEqual([{ url: 'https://github.com/monalisa.contribs', init: expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }) }])
    expect(seen[0].init?.headers).toBeUndefined()
  })

  it('returns null when GitHub says no or the network fails, but still honours a cancel', async () => {
    const missing = (async () => new Response('Not Found', { status: 404 })) as typeof fetch
    const offline = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    expect(await fetchProfileGraph(missing, 'monalisa', SPAN)).toBeNull()
    expect(await fetchProfileGraph(offline, 'monalisa', SPAN)).toBeNull()

    const controller = new AbortController()
    controller.abort()
    const aborted = (async () => {
      throw new DOMException('The operation was aborted.', 'AbortError')
    }) as typeof fetch
    await expect(fetchProfileGraph(aborted, 'monalisa', SPAN, controller.signal)).rejects.toBeInstanceOf(AbortedError)
  })
})
