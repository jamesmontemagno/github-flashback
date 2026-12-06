import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearBoostToken, setBoostToken } from './tokenStore.ts'
import { resetTokenViewer, resolveTokenViewer } from './viewer.ts'

const userResponse = (login: unknown, status = 200) => new Response(JSON.stringify({ login }), { status })

afterEach(() => {
  clearBoostToken()
  resetTokenViewer()
})

describe('resolveTokenViewer', () => {
  it('is null without a token and never asks GitHub', async () => {
    const fetch = vi.fn()
    expect(await resolveTokenViewer({ fetch })).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses the login GitHub sign-in already knows', async () => {
    setBoostToken('gho_signed_in', { login: 'MonaLisa', source: 'github' })
    const fetch = vi.fn()
    expect(await resolveTokenViewer({ fetch })).toBe('MonaLisa')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks GitHub once per pasted token, with only that token', async () => {
    setBoostToken('ghp_pasted', { source: 'github' })
    const fetch = vi.fn(async () => userResponse('octocat'))
    expect(await resolveTokenViewer({ fetch })).toBe('octocat')
    expect(await resolveTokenViewer({ fetch })).toBe('octocat')
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.github.com/user')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer ghp_pasted')

    setBoostToken('ghp_replaced', { source: 'github' })
    fetch.mockImplementation(async () => userResponse('hubot'))
    expect(await resolveTokenViewer({ fetch })).toBe('hubot')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('is null when GitHub will not say, and asks again next time', async () => {
    setBoostToken('ghp_pasted', { source: 'github' })
    const fetch = vi.fn(async () => userResponse(null, 401))
    expect(await resolveTokenViewer({ fetch })).toBeNull()
    fetch.mockImplementation(async () => {
      throw new TypeError('offline')
    })
    expect(await resolveTokenViewer({ fetch })).toBeNull()
    fetch.mockImplementation(async () => userResponse('octocat'))
    expect(await resolveTokenViewer({ fetch })).toBe('octocat')
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
