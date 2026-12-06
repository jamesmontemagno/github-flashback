/** Friendly, third-person copy for a side that failed to load. Pure, so it can be tested without rendering. */
import type { ErrorInfo } from '../app/wrappedState.ts'
import { formatClock } from '../app/fmt.ts'
import { isSignInEnabled } from '../auth/config.ts'

export interface SideErrorCopy {
  title: string
  body: string
  /** A retry has a real chance of helping (a missing user will still be missing). */
  canRetry: boolean
  /** Wrong input: the visitor should edit the usernames instead. */
  canEdit: boolean
  /**
   * GitHub access is the real fix. Without sign-in configured: `add` a PAT to lift the anonymous limit, or `check` the
   * one GitHub turned down. With sign-in: `signin` (again).
   */
  tokenAction: 'add' | 'check' | 'signin' | null
}

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a')

export function sideErrorCopy(error: ErrorInfo, login: string, signIn: boolean = isSignInEnabled()): SideErrorCopy {
  switch (error.kind) {
    case 'not-found':
      return {
        title: `We couldn’t find @${login}`,
        body: 'Check the spelling, or edit the usernames to try someone else.',
        canRetry: false,
        canEdit: true,
        tokenAction: null,
      }
    case 'unsupported': {
      const type = error.accountType?.toLowerCase() || 'non-personal account'
      return {
        title: `@${login} is ${article(type)} ${type}`,
        body: 'Head to head is for personal accounts, so pick a person instead.',
        canRetry: false,
        canEdit: true,
        tokenAction: null,
      }
    }
    case 'rate-limit': {
      const reset = error.resetAt ? ` It resets around ${formatClock(error.resetAt)}.` : ''
      const lift = error.authenticated
        ? ''
        : signIn
          ? ' Signing in with GitHub lifts it to 5,000 requests an hour.'
          : ' A PAT lifts it to 5,000 requests an hour.'
      const whose = error.authenticated ? (signIn ? 'your account' : 'this token') : 'anonymous visitors'
      return {
        title: 'GitHub asked us to pause',
        body: `The hourly request limit for ${whose} was reached.${reset}${lift}`,
        canRetry: true,
        canEdit: false,
        tokenAction: error.authenticated ? null : signIn ? 'signin' : 'add',
      }
    }
    case 'invalid-token':
      if (signIn) {
        return {
          title: 'Your GitHub sign-in has expired',
          body: 'Sign-ins last about eight hours, or the access was revoked. Sign in again to carry on.',
          canRetry: false,
          canEdit: false,
          tokenAction: 'signin',
        }
      }
      return {
        title: 'That access token was not accepted',
        body: 'It may have expired or been revoked. Paste a new PAT, or try without one.',
        canRetry: true,
        canEdit: false,
        tokenAction: 'check',
      }
    case 'network':
      return {
        title: 'We couldn’t reach GitHub',
        body: 'Check your connection and try again.',
        canRetry: true,
        canEdit: false,
        tokenAction: null,
      }
    default:
      return {
        title: `Something went wrong loading @${login}`,
        body: error.message || 'Please try again in a moment.',
        canRetry: true,
        canEdit: false,
        tokenAction: null,
      }
  }
}
