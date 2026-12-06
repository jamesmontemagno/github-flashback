import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InvalidTokenError, RateLimitError } from '../../data/errors.ts'
import { clearBoostToken, setBoostToken } from '../../boost/tokenStore.ts'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { classifyError } from '../wrappedState.ts'
import { ErrorScreen } from './ErrorScreens.tsx'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'

const show = (cause: unknown) =>
  renderToStaticMarkup(
    <ErrorScreen error={classifyError(cause, 'octocat')} username="octocat" year={2025} navigate={vi.fn()} onRetry={vi.fn()} />,
  )

afterEach(() => {
  clearBoostToken()
  setAuthConfigForTests(null)
})

describe('error screens', () => {
  it('offers a way out of a rejected token and never echoes one', () => {
    setBoostToken(TOKEN)
    const error = classifyError(new InvalidTokenError(), 'octocat')
    expect(error.message).not.toContain(TOKEN)
    const html = show(new InvalidTokenError())
    expect(html).toContain('Try without a token')
    expect(html).toContain('Check your token')
    expect(html).not.toContain(TOKEN)
  })

  it('tells an anonymous visitor that a token raises the limit, on their own quota', () => {
    const html = show(new RateLimitError(null, false))
    expect(html).toContain('60 requests an hour')
    expect(html).toContain('5,000')
    expect(html).toContain('Add a PAT')
    expect(html).not.toContain('is coming')
  })

  it('does not suggest adding a token to someone whose token ran out', () => {
    const html = show(new RateLimitError(null, true))
    expect(html).toContain('your token’s allowance has been used up')
    expect(html).not.toContain('Add a PAT')
    expect(html).toContain('Try without a token')
  })

  it('talks about signing in, never tokens, when sign-in is configured', () => {
    setAuthConfigForTests({ clientId: 'Iv23liTEST', brokerUrl: 'https://broker.example' })
    for (const cause of [new RateLimitError(null, false), new RateLimitError(null, true), new InvalidTokenError()]) {
      const html = show(cause)
      expect(html).not.toMatch(/\bPAT\b/)
      expect(html).not.toMatch(/personal access|your token|without a token/i)
    }
    expect(show(new RateLimitError(null, false))).toContain('Sign in with GitHub')
    expect(show(new InvalidTokenError())).toContain('Sign in again')
  })
})
