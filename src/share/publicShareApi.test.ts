import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { sampleStats } from '../stats/sample.ts'
import { prepareWrappedShare, publishPublicShare, resetPublicShareCacheForTests, unpublishPublicShare } from './publicShareApi.ts'

describe('public share API', () => {
  afterEach(() => {
    clearBoostToken()
    resetPublicShareCacheForTests()
    setAuthConfigForTests(null)
    vi.unstubAllGlobals()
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
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(payload).not.toHaveProperty('boost')
    expect(payload).not.toHaveProperty('copilot')
    expect(payload).not.toHaveProperty('localCopilot')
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

  it('does not allow a different GitHub account or a private-inclusive result to publish', async () => {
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
    fetcher.mockResolvedValueOnce(new Response(null, { status: 404 }))
    await expect(publishPublicShare({ ...sampleStats('heavy'), mode: 'boost' })).rejects.toThrow(/Private-inclusive/)
    expect(fetcher).toHaveBeenCalledOnce()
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

    it('falls back to the regular link instead of failing for private-inclusive results', async () => {
      signIn()
      const confirm = vi.fn(() => true)
      vi.stubGlobal('confirm', confirm)
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))
      await expect(prepareWrappedShare({ ...sampleStats('heavy'), mode: 'boost' })).resolves.toBeNull()
      expect(confirm).not.toHaveBeenCalled()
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
