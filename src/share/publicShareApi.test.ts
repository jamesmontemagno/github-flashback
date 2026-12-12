import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { isPublicSharingEnabled, setPublicShareBrokerDisabled } from './config.ts'

type PipelineParams = { includePrivate?: boolean; boost?: boolean; onProgress?: (p: { label: string; done: number; total: number }) => void }
const runPipeline = vi.fn<(params: PipelineParams) => Promise<WrappedStats>>()
vi.mock('../app/pipeline.ts', () => ({ runPipeline: (params: PipelineParams) => runPipeline(params) }))
import {
  canPublishSnapshot,
  fetchPublicShare,
  getPublishProgress,
  knownPublicShareLink,
  prepareWrappedShare,
  publishPublicShare,
  resetPublicShareCacheForTests,
  subscribePublishProgress,
  unpublishPublicShare,
  warmPublicShare,
} from './publicShareApi.ts'

describe('public share API', () => {
  beforeEach(() => { vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', 'true') })
  afterEach(() => {
    clearBoostToken()
    resetPublicShareCacheForTests()
    setAuthConfigForTests(null)
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    setPublicShareBrokerDisabled(false)
    runPipeline.mockReset()
  })

  it.each([undefined, 'false', '1'])('does not access snapshots even for the owner when the build flag is %s', async (flag) => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetcher)
    const stats = sampleStats('heavy')
    await publishPublicShare(stats, false)
    expect(knownPublicShareLink('octocat', 2025)).toContain('#/share/octocat')
    fetcher.mockClear()
    vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', flag)
    const confirm = vi.fn()
    vi.stubGlobal('confirm', confirm)
    expect(canPublishSnapshot(stats)).toBe(false)
    expect(knownPublicShareLink('octocat', 2025)).toBeNull()
    expect((await warmPublicShare('octocat', 2025)).url).toBeNull()
    expect(await prepareWrappedShare(stats)).toBeNull()
    expect(await publishPublicShare({ ...stats, mode: 'boost' })).toBeNull()
    await expect(unpublishPublicShare('octocat', 2025)).rejects.toThrow('disabled')
    await expect(fetchPublicShare('octocat', 2025)).rejects.toThrow('disabled')
    expect(fetcher).not.toHaveBeenCalled()
    expect(runPipeline).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('falls back to ordinary sharing without offering to publish when the broker disables the route', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ error: 'public_sharing_disabled' }, { status: 404 }))
    const confirm = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    vi.stubGlobal('confirm', confirm)
    expect(await prepareWrappedShare(sampleStats('heavy'))).toBeNull()
    expect(isPublicSharingEnabled()).toBe(false)
    expect(await prepareWrappedShare(sampleStats('heavy'))).toBeNull()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('does not report a successful unpublish when the broker rejects DELETE', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ error: 'public_sharing_disabled' }, { status: 404 })))
    await expect(unpublishPublicShare('octocat', 2025)).rejects.toThrow('disabled')
  })

  it('confirms the first public publish and uploads only the public snapshot', async () => {
    setAuthConfigForTests({
      clientId: 'client',
      brokerUrl: 'https://broker.example',
    })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', {
      login: 'octocat',
      source: 'github',
    })
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)

    const href = await publishPublicShare(sampleStats('heavy'))

    expect(href).toContain('#/share/octocat?year=2025')
    expect(confirm).toHaveBeenCalledOnce()
    const [url, init] = fetcher.mock.calls[1] as [string, RequestInit]
    expect(url).toBe('https://broker.example/api/shares/octocat/2025')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ghu_abcdefghijklmnopqrstuvwxyz')
    const payload = JSON.parse(String(init.body)) as { schemaVersion: number; stats: Record<string, unknown> }
    expect(payload.schemaVersion).toBe(2)
    expect(payload.stats.boost).toBeNull()
    expect(payload.stats).not.toHaveProperty('localCopilot')
    expect(runPipeline).not.toHaveBeenCalled()
  })

  it('does not upload when first-publish consent is declined', async () => {
    setAuthConfigForTests({
      clientId: 'client',
      brokerUrl: 'https://broker.example',
    })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', {
      login: 'octocat',
      source: 'github',
    })
    vi.stubGlobal('confirm', () => false)
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetcher)

    await expect(publishPublicShare(sampleStats('heavy'))).resolves.toBeNull()
    expect(fetcher).toHaveBeenCalledOnce()
  })

  it('does not allow a different GitHub account to publish, and publishes a public-only copy of private results', async () => {
    setAuthConfigForTests({
      clientId: 'client',
      brokerUrl: 'https://broker.example',
    })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', {
      login: 'someone-else',
      source: 'github',
    })
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(publishPublicShare(sampleStats('heavy'))).resolves.toBeNull()
    expect(fetcher).not.toHaveBeenCalled()

    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', {
      login: 'octocat',
      source: 'github',
    })
    vi.stubGlobal('confirm', () => true)
    runPipeline.mockResolvedValueOnce({ ...sampleStats('heavy'), mode: 'boost', boost: { includesPrivate: false } })
    fetcher
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    await expect(publishPublicShare({ ...sampleStats('heavy'), mode: 'boost' })).resolves.toContain('#/share/octocat')
    expect(runPipeline).toHaveBeenCalledWith(expect.objectContaining({ boost: true, includePrivate: false, forPublicShare: true }))
    const payload = JSON.parse(String((fetcher.mock.calls[1] as [string, RequestInit])[1].body)) as { stats: WrappedStats }
    expect(payload.stats.mode).toBe('public')
  })

  it('reports step progress while collecting a public-only copy, then clears it', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    runPipeline.mockImplementationOnce(async ({ onProgress }) => {
      onProgress?.({ label: 'Counting your commits…', done: 2, total: 5 })
      return { ...sampleStats('heavy'), mode: 'boost', boost: { includesPrivate: false } } as WrappedStats
    })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 })))
    const seen: string[] = []
    const stop = subscribePublishProgress(() => {
      const p = getPublishProgress()
      if (p) seen.push(`${p.label} ${p.done}/${p.total}`)
    })
    await publishPublicShare({ ...sampleStats('heavy'), mode: 'boost' }, false)
    stop()
    expect(seen).toEqual(['Collecting your public-only activity… 0/1', 'Counting your commits… 2/6', 'Publishing your public link… 5/6'])
    expect(getPublishProgress()).toBeNull()
  })

  it('unpublishes only for the signed-in owner', async () => {
    setAuthConfigForTests({
      clientId: 'client',
      brokerUrl: 'https://broker.example',
    })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', {
      login: 'octocat',
      source: 'github',
    })
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetcher)
    await unpublishPublicShare('octocat', 2025)
    expect(fetcher).toHaveBeenCalledWith('https://broker.example/api/shares/octocat/2025', expect.objectContaining({ method: 'DELETE' }))
  })

  describe('prepareWrappedShare', () => {
    const signIn = () => {
      setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
      setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    }

    it('falls back to the regular link when the public-only copy cannot be made', async () => {
      signIn()
      vi.stubGlobal('confirm', () => true)
      runPipeline.mockRejectedValueOnce(new Error('rate limited'))
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))
      await expect(prepareWrappedShare({ ...sampleStats('heavy'), mode: 'boost' })).resolves.toBeNull()
    })

    it('asks once per visit and shares the regular link after a decline', async () => {
      signIn()
      const confirm = vi.fn(() => false)
      vi.stubGlobal('confirm', confirm)
      const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
      vi.stubGlobal('fetch', fetcher)
      const stats = sampleStats('heavy')
      await expect(prepareWrappedShare(stats)).resolves.toBeNull()
      await expect(prepareWrappedShare(stats)).resolves.toBeNull()
      expect(confirm).toHaveBeenCalledOnce()
      expect(fetcher).toHaveBeenCalledOnce()
    })

    it('reuses a published link without re-uploading an unchanged snapshot', async () => {
      signIn()
      vi.stubGlobal('confirm', () => true)
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      vi.stubGlobal('fetch', fetcher)
      const stats = sampleStats('heavy')
      const first = await prepareWrappedShare(stats)
      const second = await prepareWrappedShare(stats)
      expect(first).toContain('#/share/octocat?year=2025')
      expect(second).toBe(first)
      expect(fetcher).toHaveBeenCalledTimes(2)
    })
  })
})
