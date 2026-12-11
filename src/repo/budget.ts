/** Request counts for one Repository Flashback. Kept apart from the collector so the landing form stays light. */
export const REPO_REQUEST_BUDGET = {
  /** Requests an anonymous typical report sends (core and search together). */
  typical: 19,
  /** Requests a typical token run sends after batching issue/PR searches. */
  authenticatedTypical: 13,
  /** The most a report can send. */
  worst: 37,
  search: 10,
} as const
