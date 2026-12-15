/** Request counts for one Repository Flashback. Kept apart from the collector so the landing form stays light. */
export const REPO_REQUEST_BUDGET = {
  /** Requests an anonymous typical report sends (core and search together). */
  typical: 19,
  /** Batched issue/PR searches and three pages of linked commit authors. */
  authenticatedTypical: 16,
  /** The most a signed-out report can send before retries. */
  worst: 36,
  search: 10,
} as const
