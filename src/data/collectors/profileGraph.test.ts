import { describe, expect, it, vi } from 'vitest'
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

  it('requires every date through today, even on January 1', () => {
    expect(parseProfileGraph(profileGraphBody('2026-03-11', COUNTS), SPAN)).toBeNull()
    expect(parseProfileGraph(profileGraphBody('2025-12-31'), { from: SPAN.from, to: SPAN.from })).toBeNull()
  })

  it('accepts a complete zero year but rejects gaps, duplicates, and empty weeks even when the sum matches', () => {
    const body = profileGraphBody(TODAY)
    expect(parseProfileGraph(body, SPAN)?.days).toHaveLength(71)
    expect(parseProfileGraph({ ...body, weeks: [] }, SPAN)).toBeNull()

    const lastWeek = body.weeks.at(-1)!.contribution_days
    lastWeek.push(lastWeek[0])
    expect(parseProfileGraph(body, SPAN)).toBeNull()
    lastWeek.pop()
    lastWeek.splice(1, 1)
    expect(parseProfileGraph(body, SPAN)).toBeNull()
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

  it('accepts a graph missing its first week before the span, as GitHub sometimes sends, if the days still fit the total', () => {
    const body = profileGraphBody(TODAY, COUNTS)
    const trimmed = { ...body, weeks: body.weeks.slice(1) }
    expect(parseProfileGraph(trimmed, SPAN)?.days.reduce((sum, day) => sum + day.count, 0)).toBe(12)
    expect(parseProfileGraph({ ...trimmed, total_contributions: 11 }, SPAN)).toBeNull()
    expect(parseProfileGraph({ ...body, weeks: body.weeks.slice(0, -1) }, SPAN)).toBeNull()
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

  it('gives a stalled graph ten seconds of grace without cancelling the report', async () => {
    vi.useFakeTimers()
    try {
      const report = new AbortController()
      const otherRequests = new Promise<void>((resolve) => setTimeout(resolve, 12_000))
      let request: AbortSignal | null | undefined
      const pending = fetchProfileGraph((_input, init) => {
        request = init?.signal
        return new Promise(() => {})
      }, 'monalisa', SPAN, report.signal, otherRequests)

      await vi.advanceTimersByTimeAsync(12_000 + 9_999)
      expect(request?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(request?.aborted).toBe(true)
      await expect(pending).resolves.toBeNull()
      expect(report.signal.aborted).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('propagates a caller cancellation even while the response body is pending', async () => {
    const controller = new AbortController()
    const pending = fetchProfileGraph(async () => new Response(new ReadableStream()), 'monalisa', SPAN, controller.signal)
    await Promise.resolve()
    controller.abort()
    await expect(pending).rejects.toBeInstanceOf(AbortedError)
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
