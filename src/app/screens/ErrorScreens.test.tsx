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
  it('tags each failure with a decorative VCR label that assistive tech skips', () => {
    const cases: Array<[unknown, string]> = [
      [new InvalidTokenError(), 'Tape ejected'],
      [new RateLimitError(null, false), 'Buffering'],
      [new TypeError('Failed to fetch'), 'No signal'],
    ]
    for (const [cause, label] of cases) {
      const html = show(cause)
      expect(html).toContain(`<span class="fb-osd" aria-hidden="true">${label}</span>`)
    }
  })

  it('treats a rejected token as an expired sign-in and never echoes one', () => {
    setBoostToken(TOKEN)
    const error = classifyError(new InvalidTokenError(), 'octocat')
    expect(error.message).not.toContain(TOKEN)
    const html = show(new InvalidTokenError())
    expect(html).toContain('Your GitHub sign-in has expired')
    expect(html).toContain('Back to start')
    expect(html).not.toContain(TOKEN)
  })

  it('never offers token entry when sign-in is not configured', () => {
    for (const cause of [new RateLimitError(null, false), new RateLimitError(null, true), new InvalidTokenError()]) {
      const html = show(cause)
      expect(html).not.toMatch(/\bPAT\b/)
      expect(html).not.toMatch(/personal access|without a token|type="password"/i)
    }
    expect(show(new RateLimitError(null, false))).toContain('60 requests an hour')
    expect(show(new RateLimitError(null, true))).toContain('5,000 requests an hour')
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
