/** Typed errors surfaced to the UI. The app-shell renders a friendly screen per class. */

export class WrappedError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = new.target.name
  }
}

export class UserNotFoundError extends WrappedError {
  readonly username: string
  constructor(username: string) {
    super(`GitHub user "${username}" was not found.`)
    this.username = username
  }
}

/** The account is an organization or otherwise not supported for Flashback. */
export class UnsupportedAccountError extends WrappedError {
  readonly username: string
  readonly accountType: string
  constructor(username: string, accountType: string) {
    super(`"${username}" is a ${accountType}; Flashback is for user accounts.`)
    this.username = username
    this.accountType = accountType
  }
}

/** Primary or secondary rate limit exhausted and we cannot (or should not) wait it out. */
export class RateLimitError extends WrappedError {
  /** epoch seconds when requests will work again, if known */
  readonly resetAt: number | null
  readonly authenticated: boolean
  constructor(resetAt: number | null, authenticated: boolean) {
    super('GitHub API rate limit reached.')
    this.resetAt = resetAt
    this.authenticated = authenticated
  }
}

export class NetworkError extends WrappedError {}

export class InvalidTokenError extends WrappedError {
  constructor() {
    super('The token was rejected by GitHub (401).')
  }
}

export class AbortedError extends WrappedError {
  constructor() {
    super('The request was cancelled.')
  }
}

/** A queued request was dropped because the visitor chose to skip the rest of a count. Never shown as an error. */
export class SkippedError extends WrappedError {
  constructor() {
    super('The request was skipped.')
  }
}

/** A GitHub response we do not map to a more specific error (invalid search query, 5xx, unexpected body...). */
export class HttpError extends WrappedError {
  readonly status: number
  /** API path (no host, no credentials), useful for diagnostics. */
  readonly path: string
  constructor(status: number, path: string, message?: string, options?: { cause?: unknown }) {
    super(message ?? `GitHub responded with HTTP ${status} for ${path}.`, options)
    this.status = status
    this.path = path
  }
}

/** HTTP 403 because the token is not authorized for an organization that enforces SAML single sign-on. */
export class SamlBlockedError extends HttpError {
  constructor(path: string) {
    super(403, path, `GitHub requires SAML single sign-on authorization for this token to read ${path}.`)
  }
}

/** The requested year is not a plausible GitHub year (before 2008 or in the future). */
export class InvalidYearError extends WrappedError {
  readonly year: number
  constructor(year: number) {
    super(`${year} is not a year GitHub Flashback can cover.`)
    this.year = year
  }
}
