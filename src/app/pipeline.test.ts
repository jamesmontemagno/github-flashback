import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AbortedError, InvalidTokenError } from '../data/errors.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { sampleStats } from '../stats/sample.ts'
import { runPipeline } from './pipeline.ts'

const collectAll = vi.fn()
const computeStats = vi.fn()

vi.mock('../data/collect.ts', () => ({ collectAll: (...args: unknown[]) => collectAll(...args) }))
vi.mock('../stats/compute/index.ts', () => ({ computeStats: (...args: unknown[]) => computeStats(...args) }))
const resolveTokenViewer = vi.fn()
vi.mock('../boost/viewer.ts', () => ({ resolveTokenViewer: () => resolveTokenViewer() }))

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
const base = () => ({ username: 'octocat', year: 2025, signal: new AbortController().signal, onProgress: () => {} })

beforeEach(() => {
  collectAll.mockReset().mockResolvedValue({ raw: true })
  computeStats.mockReset().mockReturnValue(sampleStats('light'))
  resolveTokenViewer.mockReset().mockResolvedValue('octocat')
})

afterEach(() => {
  clearBoostToken()
})

describe('runPipeline', () => {
  it('passes the held token to the collector for a Boost run', async () => {
    setBoostToken(TOKEN)
    await runPipeline({ ...base(), boost: true })
    expect(collectAll).toHaveBeenCalledTimes(1)
    expect(collectAll.mock.calls[0]?.[0]).toMatchObject({ username: 'octocat', year: 2025, token: TOKEN })
  })

  it('never hands the token to a public run, even while one is held', async () => {
    setBoostToken(TOKEN)
    await runPipeline(base())
    expect(collectAll.mock.calls[0]?.[0]).not.toHaveProperty('token')
    expect(collectAll.mock.calls[0]?.[0]).not.toHaveProperty('includePrivate')
    expect(collectAll.mock.calls[0]?.[0]).not.toHaveProperty('viewer')
    expect(resolveTokenViewer).not.toHaveBeenCalled()
  })

  it('names the token owner so Boost results are saved for that account only', async () => {
    setBoostToken(TOKEN)
    await runPipeline({ ...base(), boost: true })
    expect(collectAll.mock.calls[0]?.[0]).toMatchObject({ token: TOKEN, viewer: 'octocat' })
    resolveTokenViewer.mockResolvedValue(null)
    await runPipeline({ ...base(), boost: true })
    expect(collectAll.mock.calls[1]?.[0]).toMatchObject({ token: TOKEN, viewer: null })
  })

  it('passes a refresh through to the collector', async () => {
    await runPipeline({ ...base(), refresh: true })
    expect(collectAll.mock.calls[0]?.[0]).toMatchObject({ refresh: true })
    await runPipeline(base())
    expect(collectAll.mock.calls[1]?.[0]).not.toHaveProperty('refresh')
  })

  it('hands the collector the hook for a count that was cut short, so the run is not remembered', async () => {
    const onCutShort = vi.fn()
    await runPipeline({ ...base(), onCutShort })
    const options = collectAll.mock.calls[0]?.[0] as { onCutShort?: () => void } | undefined
    options?.onCutShort?.()
    expect(onCutShort).toHaveBeenCalledOnce()
  })

  it('keeps a Boost run strictly public unless private contributions were allowed', async () => {
    setBoostToken(TOKEN)
    await runPipeline({ ...base(), boost: true })
    expect(collectAll.mock.calls[0]?.[0]).toMatchObject({ includePrivate: false })
    await runPipeline({ ...base(), boost: true, includePrivate: true })
    expect(collectAll.mock.calls[1]?.[0]).toMatchObject({ includePrivate: true })
  })

  it('requests a public calendar when preparing a shareable copy', async () => {
    setBoostToken(TOKEN)
    await runPipeline({ ...base(), boost: true, forPublicShare: true })
    expect(collectAll.mock.calls[0]?.[0]).toMatchObject({ forPublicShare: true, includePrivate: false })
  })

  it('stops quietly when the token was forgotten before a Boost run began', async () => {
    await expect(runPipeline({ ...base(), boost: true })).rejects.toBeInstanceOf(AbortedError)
    expect(collectAll).not.toHaveBeenCalled()
  })

  it('scrubs the token out of errors before they can reach the UI', async () => {
    setBoostToken(TOKEN)
    const leaky = new InvalidTokenError()
    leaky.message = `Bad credentials for ${TOKEN}`
    collectAll.mockRejectedValue(leaky)
    const error = await runPipeline({ ...base(), boost: true }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidTokenError)
    expect((error as Error).message).not.toContain(TOKEN)
    expect((error as Error).stack ?? '').not.toContain(TOKEN)
    expect((error as Error).message).toContain('[token]')
  })
})
