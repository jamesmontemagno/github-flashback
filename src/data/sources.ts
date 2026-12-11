/**
 * Where every number in Flashback comes from, in plain language. The Methodology page renders this list verbatim,
 * so keep the wording friendly and the caveats honest. `{user}` and `{range}` (Jan 1 through today, or Dec 31 for
 * past years) in `query` are placeholders.
 */
export interface DataSourceNote {
  id: string
  /** The stat, as a reader would name it. */
  stat: string
  /** Which GitHub endpoint (or other service) it comes from, in plain words. */
  source: string
  /** The exact query or request, when there is one. */
  query?: string
  /** What the number can and cannot tell you. */
  caveat: string
}

const PRIVATE_NOTE = 'Only public activity is visible without signing in, so private work is not counted.'
const LARGER_NOTE =
  "Signed in with private contributions on, Flashback compares this with GitHub's contribution count and shows the larger, marked with a +, because each one misses some activity."

export const dataSources: DataSourceNote[] = [
  {
    id: 'profile',
    stat: 'Profile, join date, and anniversary',
    source: "GitHub REST API: the user's public profile.",
    query: 'GET /users/{user}',
    caveat:
      'Shows what your profile makes public. Organizations are not supported; Flashback is for personal accounts.',
  },
  {
    id: 'orgs',
    stat: 'Organizations',
    source: "GitHub REST API: the organizations you've made public on your profile.",
    query: 'GET /users/{user}/orgs',
    caveat: 'Private memberships stay private, so this list can be shorter than your real one.',
  },
  {
    id: 'calendar',
    stat: 'Contribution calendar: total, active days, streaks, peak dates, and quiet stretches',
    source:
      'For this year, the contribution graph on the GitHub profile, which anyone can see without signing in. ' +
      'For earlier years, GitHub\'s own APIs: the dates of the commits, pull requests, and issues GitHub Search returns for you. ' +
      'When you sign in, GitHub\'s GraphQL contribution calendar, the data behind the graph on your profile.',
    query:
      'GET github.com/{user}.contribs (this year); GET /search/commits, /search/issues (earlier years); GraphQL contributionsCollection.contributionCalendar (Boost)',
    caveat:
      'The profile graph only covers about the last 12 months, so it is used for the current year. It matches the total on the profile, including private contributions when the profile shows them. ' +
      'It is not an official API, so if GitHub changes or blocks it, Flashback goes back to the estimate. ' +
      'The estimate is a lower bound: GitHub Search skips some activity (reviews, other branches, and repositories it does not index), ' +
      'so days can look quieter than they really were, and Flashback says so wherever it shows these numbers. ' +
      'The Boost calendar is exact: it counts commits, pull requests, issues, and reviews the way your profile does, though its total can differ slightly from the number on your profile page. ' +
      `${PRIVATE_NOTE} The Boost calendar follows your own GitHub profile setting, Include private contributions on my profile, which GitHub also applies to your public profile.`,
  },
  {
    id: 'year-over-year',
    stat: 'Your years on GitHub and the change compared with last year',
    source:
      'Only when you sign in: GitHub\'s GraphQL contribution calendar total for each year since you joined. GitHub has no per-year totals API that works without signing in.',
    query: 'GraphQL contributionsCollection(from, to).contributionCalendar.totalContributions, one per year (Boost)',
    caveat:
      'Without signing in these are not shown, rather than guessing. The current year is only partly over, ' +
      'so it is compared against a full previous year. Hidden when last year could not be fetched.',
  },
  {
    id: 'commits',
    stat: 'Commits',
    source: 'GitHub Search API: commit search, split into up to four date ranges so we also get a sample from across the whole year.',
    query: 'GET /search/commits?q=author:{user} author-date:{range}',
    caveat:
      "GitHub only indexes commits on a repository's default branch, so work on feature branches that never merged is missing. Dates are the day the commit was written, not pushed. " +
      'The total is exact, but GitHub will only return 1,000 results per search, so everything derived from commit details ' +
      '(timing, word cloud, and top repositories) uses a sample of up to 300. ' +
      `${PRIVATE_NOTE} ${LARGER_NOTE}`,
  },
  {
    id: 'timing',
    stat: 'When you code: hour, weekday, and coding rhythm',
    source: 'The sampled commits above, read in the time zone each commit was written in.',
    caveat:
      'GitHub keeps each commit\'s own UTC offset, so a 23:15 commit from California counts as 23:15, not as the next morning in UTC. ' +
      'It is based on up to 300 commits spread across the year, so treat it as a strong hint rather than an exact tally. ' +
      'Commits with a wrongly configured clock or time zone will be placed wrongly.',
  },
  {
    id: 'commit-words',
    stat: 'Commit-message word cloud',
    source: 'The sampled commits above (the first line of each message).',
    caveat: 'Up to 300 commits, so very frequent words are reliable and rare ones are not. Common filler words are removed.',
  },
  {
    id: 'pull-requests',
    stat: 'Pull requests opened',
    source: 'GitHub Search API: issue search restricted to pull requests, in up to four date ranges.',
    query: 'GET /search/issues?q=type:pr author:{user} created:{range}',
    caveat:
      'Counted by the day the pull request was opened. Includes pull requests to other people\'s repositories and, as a result, ' +
      'the ones you opened but never merged. Signed in, this stays a search count, so it always covers the same pull requests as "merged." ' +
      PRIVATE_NOTE,
  },
  {
    id: 'pull-requests-merged',
    stat: 'Pull requests merged',
    source: 'GitHub Search API: the same search plus the "merged" filter.',
    query: 'GET /search/issues?q=type:pr author:{user} is:merged created:{range}',
    caveat:
      'This counts pull requests you opened this year that have been merged, even if the merge happened later. ' +
      'That keeps it comparable with "opened" (merged can never exceed opened), but a pull request opened in December and merged in January counts for December.',
  },
  {
    id: 'pr-speed',
    stat: 'Fastest and slowest pull requests, time to merge, and top repositories',
    source: 'The sampled pull requests above, which carry their created, closed, and merged timestamps.',
    caveat: 'Based on up to 300 pull requests spread across the year. If you opened more than that, the extremes may sit outside the sample.',
  },
  {
    id: 'issues-opened',
    stat: 'Issues opened',
    source: 'GitHub Search API: issue search, in two date ranges.',
    query: 'GET /search/issues?q=type:issue author:{user} created:{range}',
    caveat: `Counted by the day the issue was opened. Titles come from a sample of up to 200. ${PRIVATE_NOTE} ${LARGER_NOTE}`,
  },
  {
    id: 'issues-closed',
    stat: 'Issues closed',
    source: 'GitHub Search API: issue search by close date.',
    query: 'GET /search/issues?q=type:issue author:{user} closed:{range}',
    caveat:
      'These are issues you opened that were closed this year (by anyone), not issues you personally closed on other people\'s projects.',
  },
  {
    id: 'reviews',
    stat: 'Pull requests reviewed',
    source: 'GitHub Search API: pull requests by other people that you reviewed.',
    query: 'GET /search/issues?q=type:pr reviewed-by:{user} -author:{user} created:{range}',
    caveat:
      'Counts pull requests, not individual reviews: reviewing the same pull request three times counts once. ' +
      'Only pull requests opened this year are included, so reviews of older pull requests are missed. ' +
      'The hottest-thread and collaborator highlights come from the 100 most-discussed of these. ' +
      "Signed in with private contributions on, Flashback compares this with GitHub's count of reviews you submitted and shows the larger, marked with a +.",
  },
  {
    id: 'commented-threads',
    stat: 'Conversations joined, hottest thread, and people you talk to most',
    source: 'GitHub Search API: issues and pull requests by other people that you commented on.',
    query: 'GET /search/issues?q=commenter:{user} -author:{user} created:{range}',
    caveat:
      'Counts threads, not comments: ten comments on one issue is one thread. Only threads opened this year are included. ' +
      'The highlights come from the 100 most-discussed threads.',
  },
  {
    id: 'oss-pull-requests',
    stat: 'Open-source contributions (pull requests to other people\'s repositories)',
    source: 'GitHub Search API: your pull requests in repositories you do not own.',
    query: 'GET /search/issues?q=type:pr author:{user} -user:{user} is:public created:{range}',
    caveat:
      'Pull requests to repositories owned by an organization you belong to also count here, because they are not owned by you personally. Public repositories only.',
  },
  {
    id: 'new-repos',
    stat: 'Repositories created',
    source: "Your public repository list (GET /users/{user}/repos), counted by creation date. Forks are not counted.",
    query: 'GET /users/{user}/repos?per_page=100&sort=pushed',
    caveat:
      'If you have more than 200 public repositories, we ask GitHub\'s repository search instead (q=user:{user} created:{range}). ' +
      'Primary-language fallback and star highlights use the 200 most recently pushed repositories.',
  },
  {
    id: 'languages',
    stat: 'Top programming languages',
    source: 'GitHub REST API: language bytes in your most active repositories, plus primary language metadata for your own repositories.',
    query: 'GET /repos/{owner}/{repo}/languages',
    caveat:
      'Byte-level language mixes are fetched for up to 8 repositories from your sampled activity. Other repositories count only their primary language when it is available; this is not a complete history of every file you worked on.',
  },
  {
    id: 'stars-given',
    stat: 'Stars you gave',
    source: 'GitHub REST API: the repositories you starred, with the date you starred them.',
    query: 'GET /users/{user}/starred (media type application/vnd.github.star+json)',
    caveat:
      'We read up to 500 of your most recent stars. If you starred a lot since the year you are looking at, older stars may be out of reach and the number is shown as unavailable or approximate.',
  },
  {
    id: 'copilot-agent',
    stat: 'Copilot coding agent pull requests',
    source: 'GitHub Search API: pull requests opened by the Copilot coding agent that involve you.',
    query: 'GET /search/issues?q=type:pr author:app/copilot-swe-agent involves:{user} created:{range}',
    caveat:
      '"Involves" means you were assigned, mentioned, or commented, so it is a good proxy for "Copilot worked with me" rather than an exact count of tasks you delegated. Public repositories only.',
  },
  {
    id: 'copilot-agent-merged',
    stat: 'Copilot coding agent pull requests merged',
    source: 'GitHub Search API: the search above plus the "merged" filter.',
    query: 'GET /search/issues?q=type:pr author:app/copilot-swe-agent involves:{user} is:merged created:{range}',
    caveat: 'Counted by the day the pull request was opened, like the other pull request numbers.',
  },
  {
    id: 'copilot-review',
    stat: 'Your pull requests reviewed by Copilot',
    source: 'GitHub Search API: your pull requests that Copilot code review looked at.',
    query: 'GET /search/issues?q=type:pr author:{user} reviewed-by:app/copilot-pull-request-reviewer created:{range}',
    caveat: 'Counts pull requests, not individual review comments.',
  },
  {
    id: 'copilot-coauthored',
    stat: 'Commits co-authored with Copilot',
    source: 'GitHub Search API: commit search for the "Co-authored-by: Copilot" line in commit messages.',
    query: 'GET /search/commits?q="Co-authored-by: Copilot" author:{user} author-date:{range}',
    caveat:
      'This is a text match, so it is "detected", not exact: commits where Copilot helped but did not add the trailer are missed, ' +
      'and the same default-branch-only limit as all commit search applies.',
  },
  {
    id: 'partial-year',
    stat: 'Anything for the current year',
    source: 'Every query uses Jan 1 through today (UTC) when the year is still running.',
    caveat: 'The year is not over yet, so numbers keep growing and records may still be broken. Past years are complete.',
  },
  {
    id: 'private-activity',
    stat: 'Private repositories and organizations',
    source: 'Not available without signing in, and left out of signed-in runs unless you switch on "Include private contributions".',
    caveat:
      'Flashback only looks at public data. If you do most of your work in private repositories, the numbers will understate it; ' +
      'the contribution calendar may still include private activity if your profile shows it. ' +
      'Signed in with that switch off, searches are limited to public repositories and nothing derived from private work is used. ' +
      'With it on, Flashback adds what your sign-in can read, and private repository names and pull request titles are still never shown. ' +
      'Signing in does not install the Flashback app, and GitHub only lets the app read private repositories on accounts and organizations where it is installed. ' +
      'Elsewhere, GitHub shares a single private total, and only when "Include private contributions on my profile" is on, so lines changed, review outcomes, and search totals stay public-only. ' +
      'That total counts toward Contributions, but not toward commits, pull requests, issues, or reviews, and Flashback says how many it left out. ' +
      'Organizations that use SAML single sign-on may also need an active SSO session before you sign in, and Enterprise Managed User accounts are separate from your personal one.',
  },
  {
    id: 'copilot-usage',
    stat: 'Copilot premium requests, AI credits, tokens, and cost (signed in only)',
    source:
      "GitHub's billing usage REST endpoints for the signed-in account.",
    query: 'GET /users/{user}/settings/billing/premium_request/usage; GET /users/{user}/settings/billing/ai_credit/usage',
    caveat:
      'These only exist for personally billed Copilot plans. Seats managed by an organization or enterprise are not included, ' +
      'so the section simply stays empty for them. They describe the account, not private repositories, so the private switch does not change them.',
  },
  {
    id: 'rate-limits',
    stat: 'Availability and rate limits',
    source: "GitHub's rate limits for unauthenticated visitors (60 core requests an hour, 10 searches a minute) apply to everything above.",
    caveat:
      'If GitHub throttles us, Flashback waits when the wait is short, and otherwise shows what it could fetch with a note about what is missing. ' +
      'Results are saved in your browser for an hour (current year) or a day (past years) so reloading does not spend more of your allowance.',
  },
]
