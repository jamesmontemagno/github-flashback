import type { ErrorInfo } from '../app/wrappedState.ts'
import { classifyError } from '../app/wrappedState.ts'
import { HttpError, WrappedError } from '../data/errors.ts'

/** `owner/name` does not exist, or it is private (GitHub answers 404 for both). */
export class RepoNotFoundError extends WrappedError {
  readonly owner: string
  readonly repo: string
  constructor(owner: string, repo: string, options?: { cause?: unknown }) {
    super(`GitHub repository "${owner}/${repo}" was not found, or it is private.`, options)
    this.owner = owner
    this.repo = repo
  }
}

export type RepoErrorInfo = ErrorInfo & { repo?: string }

/** Same shape as `classifyError`, with repository-flavoured not-found copy. */
export function classifyRepoError(error: unknown, slug?: string): RepoErrorInfo {
  const named = slug ? { repo: slug } : {}
  if (error instanceof RepoNotFoundError || (error instanceof HttpError && error.status === 404)) {
    return {
      kind: 'not-found',
      message: `We couldn't find ${slug ?? 'that repository'}. Check the spelling. Private repositories look exactly like missing ones to GitHub, so Repository Flashback can only read public repositories.`,
      ...named,
    }
  }
  if (error instanceof HttpError && error.status === 451) {
    return { kind: 'unsupported', message: `GitHub has blocked access to ${slug ?? 'this repository'} for legal reasons.`, ...named }
  }
  return { ...classifyError(error), ...named }
}
