/** Friendly, third-person copy for a side that failed to load. Pure, so it can be tested without rendering. */
import type { ErrorInfo } from '../app/wrappedState.ts'
import { formatClock } from '../app/fmt.ts'

export interface SideErrorCopy {
  title: string
  body: string
  /** A retry has a real chance of helping (a missing user will still be missing). */
  canRetry: boolean
  /** Wrong input: the visitor should edit the usernames instead. */
  canEdit: boolean
}

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a')

export function sideErrorCopy(error: ErrorInfo, login: string): SideErrorCopy {
  switch (error.kind) {
    case 'not-found':
      return {
        title: `We couldn’t find @${login}`,
        body: 'Check the spelling, or edit the usernames to try someone else.',
        canRetry: false,
        canEdit: true,
      }
    case 'unsupported': {
      const type = error.accountType?.toLowerCase() || 'non-personal account'
      return {
        title: `@${login} is ${article(type)} ${type}`,
        body: 'Head to head is for personal accounts, so pick a person instead.',
        canRetry: false,
        canEdit: true,
      }
    }
    case 'rate-limit': {
      const reset = error.resetAt ? ` It resets around ${formatClock(error.resetAt)}.` : ''
      return {
        title: 'GitHub asked us to pause',
        body: `The hourly request limit for ${error.authenticated ? 'this token' : 'anonymous visitors'} was reached.${reset}`,
        canRetry: true,
        canEdit: false,
      }
    }
    case 'invalid-token':
      return {
        title: 'That access token was not accepted',
        body: 'Remove or replace the token you added, then try again.',
        canRetry: true,
        canEdit: false,
      }
    case 'network':
      return {
        title: 'We couldn’t reach GitHub',
        body: 'Check your connection and try again.',
        canRetry: true,
        canEdit: false,
      }
    default:
      return {
        title: `Something went wrong loading @${login}`,
        body: error.message || 'Please try again in a moment.',
        canRetry: true,
        canEdit: false,
      }
  }
}
