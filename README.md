# GitHub Unwrapped

Your year on GitHub, as a short video and a handful of shareable cards. Type a username, get the story.

On desktop, submitting a username without a matching-year local AI export offers an optional import. It opens without
clearing your username or year; **Continue** uses your current choices. Signed-in users unwrapping their own account can
also opt into private contribution counts; that stays off by default. Neither extra is required.

Stats are collected and rendered **in your browser**. The static site is hosted on GitHub Pages, with a small Azure
Functions API for GitHub sign-in, optional public share links and anonymous aggregate totals. There are no analytics
or individual activity records. The share API stores only a small public snapshot after the owner confirms
publication; the rest of the report stays in the browser:
<https://jamesmontemagno.github.io/wrapped/>.

> Built with the official GitHub brand (Mona Sans, GitHub Green, Invertocat), signed off by Brand & Marketing Design.
> It is hosted from a personal account for now; the trademark notice stays in the footer (see [Brand layer](#brand-layer)).

![Landing page](docs/screenshots/landing.png)

## Features

### The basics (public data, no sign-in)

- Stats for any username and year: commits, pull requests, issues, reviews, languages, busiest day / month / hour, streaks, top repositories.
- Copilot signals with provenance labels (`exact`, `sampled`, `detected`, `estimated`) so you can see how each number was obtained.
- A dashboard with a seven-chapter carousel (Overview, Activity, Work, AI, Persona, Video and Share), a **video studio** (13 scenes with reading time adapted to their content, synthesized soundtrack styled to your archetype, mastered at -19 LUFS, 9:16 / 16:9 / 1:1, MP4 export) and an **11-card gallery** in four sizes with Dark, Light, and High contrast themes (PNG, copy, ZIP).
- After an explicit profile or repository lookup finishes, a **Your profile/repository is ready** screen offers **Unwrap** to open the report's video overlay, or **View stats instead**. Playback waits for Play, including with reduced motion. Cached lookups get the same reveal; direct links, reloads, history visits and report refreshes go straight to the stats.
- **Results links** (`#/u/…`) share a username and year without uploading a report. Repo and compare links also work without publishing. **Published snapshot links** (`#/share/…`) are off by default. When enabled, the signed-in owner can publish a public-only recap for anyone to view without signing in, update it, or unpublish it under **Your public links**.
- The video overlay ends with only **Go to stats**, with no download, publishing or sharing controls. Download later from the report's video studio; profile sharing remains in the Share chapter.
- The **Video** tab renders its preview at the displayed pixel density, up to the native video resolution, rather than a fixed low-resolution thumbnail. Its maximize button enters browser fullscreen with playback, mute, and the current slide preserved; use the same button or the browser's Escape shortcut to exit. If the browser does not support fullscreen, playback stays inline with an explanation.
- Resilient loading: rate-limit countdown, friendly 404, offline screen, a search-based calendar estimate when no exact calendar is available, and a dated browser cache ("Updated 3 hours ago · Refresh") for Unwrapped, Compare and Repo Unwrapped.
- The profile **Share** tab shows card previews, sharing controls and downloads. The site-wide snapshot total is available from `GET /api/stats`, not displayed on individual profiles.
- **Save for offline:** one click builds a ZIP with a self-contained `index.html`, `unwrapped.json`, every card as a PNG and your video if you already rendered it. Open it later with no network, or import it back on the landing page.
- Accessibility: skip link, visible focus, reduced-motion support, text equivalents for charts, axe-checked.

The product name is **GitHub Unwrapped** and the share hashtag is **#GitHubUnwrapped**. New downloads use
`github-unwrapped-…` filenames. Older offline bundles containing `wrapped.json` still import, and saved-format
IDs, AI-usage schemas, browser-storage keys, and existing repository/deployment URLs remain unchanged for compatibility.

The homepage's **Featured Unwrapped** lane uses optimized WebP cards made from Octocat sample data.
To regenerate them with the current renderer, run `node harness/polish-assets.mjs featured` while the dev server
is running at `http://localhost:5210/wrapped/`, or set `POLISH_BASE` to its URL.

### Phase 2

| Feature | Where | What it does |
| --- | --- | --- |
| **Years on GitHub** | Dashboard, with 2+ years of data | Every year since you joined, side by side, with "versus last year", longest growth streak and a table view. The year is fixed on the results page; "Start over" returns to the form to pick another. Needs a token or the opt-in exact calendar. Own video scene and card. |
| **Boost** | Sign in with GitHub, then unwrap your own account | Signing in gives a read-only GitHub App user token (kept **in memory only**, in this tab; builds without sign-in accept a pasted personal access token instead) for the official contribution calendar, discussions, reactions and Copilot premium requests, AI credits and cost where GitHub exposes them. A switch, **Include private contributions** (off by default, so a token run is still strictly public), adds private counts, lines added/deleted, biggest pull request and review outcomes. Private repo names and PR titles are never shown. |
| **Exact calendar** | Dashboard → Years, for runs without a token | Opt-in button that fetches the full calendar and every year since you joined from a community API. It shows a disclosure first (the username is sent to a third party) and the choice is forgotten when you close the tab. |
| **Save for offline** | Dashboard → Overview → Take it with you | Downloads `github-unwrapped-<year>-<user>-offline.zip`: a standalone `index.html` with the data baked in, `unwrapped.json`, PNGs for every card in landscape, square, portrait and story, and `video.mp4` if one was already rendered. The file holds every number on the page, so share it carefully. The token is never saved. |
| **Open a saved Unwrapped** | Landing → below the FAQ | Choose the ZIP (or its `unwrapped.json`) to reopen the dashboard with no network calls. Only `unwrapped.json` is read; it is size-limited and validated, never cached, and a reload asks for the file again. |
| **Compare with a friend** | `#/compare/<a>/<b>?year=` | Profiles and scores up front, round-by-round stats, and a share card with a playful verdict. A single **New comparison** action starts another pair. Both profiles always use public data, even when signed in. `&demo=1` runs with no network. |
| **Repo Unwrapped** | `#/repo/<owner>/<name>?year=` | A repository's year in stats, up to six share-card designs, and two browser-generated videos with music: **Repo recap** (up to 45 seconds) and **Contributor thanks** (up to 20). Download in 9:16, 1:1 or 16:9. The **Unwrap more** section at the end links to another year or repository. |
| **README badge** | Dashboard → Badge | A self-contained SVG (card, wide or pill; light and dark) to commit to your `<user>/<user>` profile repo, with copy-paste snippets and a 3-step guide. |
| **Local AI usage** | Landing → AI usage, or Unwrapped → Add AI usage; Dashboard → AI | `scripts/export-copilot-usage.mjs` reads your local Copilot app, CLI and VS Code history and writes one aggregates-only JSON file; import it in the browser and it never leaves your device. It is blended into the dashboard, archetype, video and cards, and unlocks a Copilot-only video, a Copilot card set, per-surface cards and a model leaderboard card. VS Code does not record premium requests, so that figure becomes a floor. Using Claude Code, Codex, OpenClaw or another agent? Paste [prompts/export-agent-usage.md](prompts/export-agent-usage.md) into it: it reads only that agent's own history and writes `agent-usage.<harness>.jsonl` (counts only, one line per session per day). Run it in each agent you use, then import the JSONL files together; each harness is shown by name. See [docs/copilot-export.md](docs/copilot-export.md). |
| **Easter eggs** | Everywhere | The Konami code, a Mona cameo and a New Year toast. Reduced-motion safe. |

`#/demo?variant=heavy|light|no-copilot|boost` renders the whole dashboard from sample data with no network.

| Dashboard | Video studio |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Video studio](docs/screenshots/video.png) |
| ![Card gallery](docs/screenshots/cards.png) | ![Copilot chapter](docs/screenshots/copilot.png) |

| Years | Boost |
| --- | --- |
| ![Years on GitHub](docs/screenshots/years.png) | ![Boost](docs/screenshots/boost.png) |
| Compare | Repo Unwrapped |
| ![Compare](docs/screenshots/compare.png) | ![Repo Unwrapped](docs/screenshots/repo.png) |

| Unwrap more |
| --- |
| ![Unwrap another year or repository](docs/screenshots/repo-more.png) |

| README badge | Repo Unwrapped FAQ |
| --- | --- |
| ![README badge](docs/screenshots/badge.png) | ![Expanded repository methodology in the footer FAQ](docs/screenshots/repo-faq.png) |

| Repo releases | Repo share cards |
| --- | --- |
| ![Monthly breakdown of stable releases and pre-releases](docs/screenshots/repo-releases.png) | ![Repo share-card carousel with sharing, theme, and size controls](docs/screenshots/repo-share.png) |

Screenshots are rendered from the demo routes (sample data). Re-render them with `node e2e/readme-shots.mjs` while `npm run preview -- --port 5211` is serving.

## Privacy model

- Data collection comes from `api.github.com`. Reports are computed locally; the API stores only a public snapshot when an owner publishes, plus four anonymous aggregate counters (fresh authenticated Unwrapped reports, completed Comparisons, Repository Unwrapped reports and newly published profiles). A counter request contains only its fixed type and a bearer token; the broker verifies the GitHub identity but does not store a login, lookup target or individual event. Counters live in Azure Table Storage, are best effort and may miss increments during an outage. There are no analytics or per-visitor records.
- **Public share snapshot (opt-in deployment feature):** only the signed-in GitHub owner can publish or unpublish their own account/year. A snapshot contains public stats for the recap and highlights, not private Boost data or Copilot billing/export details. Anyone can read a published snapshot while the feature is enabled. Disabling the broker route stops reads, publishes, updates and deletes; it does not erase existing snapshots. A modified client can submit fabricated values: the API validates the schema and owner identity but cannot independently prove the values' provenance.
- **Share API authentication:** the API verifies the bearer token with GitHub `/user` and requires the owner login to match the snapshot. Tokens are never stored or logged. Counter writes also require a GitHub-verified bearer token; counter reads are public. CORS is not treated as authentication.
- **Sign-in / Boost token:** signing in with GitHub gives a read-only GitHub App user token; self-hosted builds without sign-in configured can paste a personal access token instead. Either way it is held in memory in this tab only. It is never written to storage, URLs or logs and is scrubbed from error messages. It goes to `api.github.com` for report stats; when the signed-in owner publishes, unpublishes or records a fresh run, the bearer token is briefly sent to the broker, which verifies it with GitHub `/user` and does not store or log it. Close the tab and it is gone. Results counted with it are saved in this browser under the token owner's GitHub login (resolved with `GET /user`), never with the token, and are only shown again when a token for that same account is in use; signing out or forgetting the token keeps them until **Clear cached data**. Token runs never read or write the shared HTTP response cache.
- **Private contributions:** off by default. With the switch off, a token run uses public searches only and drops private and unknown-visibility items, so nothing private reaches the dashboard, cards, video or an offline ZIP.
- **Copilot permissions:** the useful fine-grained permission is **Plan: read**, which powers premium-request and AI-credit usage. The *Copilot Requests* permission is for authenticating Copilot calls, adds no stats and is never requested. Enterprise- or org-managed seats usually have no personal usage data, so those cards show an empty state.
- **Offline ZIP:** built in the browser, never uploaded. It contains the numbers shown on the page (including private counts if that switch was on), never the token.
- **Copilot export:** parsed in the browser. The export script emits aggregates only (counts, models, hours, per surface), never prompts, replies, code, paths or session names; from VS Code chat logs it reads only each request's time, model and token counts. By default it is held in memory; "Remember on this device" is an opt-in that saves only the validated numbers to `localStorage`, with a **Remove** button. The offline ZIP and the main card ZIP never include it.
- **Badge:** generated locally. Nothing is uploaded; you commit the SVG yourself.
- Stored locally: a dated cache in IndexedDB (`github-wrapped`): public HTTP responses, finished Unwrapped/Compare results and complete repository reports, each with the time it was fetched. A current-year result is reused until the UTC day it covers ends (at most 24 h) and a past year for 30 days; after that it is fetched again automatically, and the older copy is only shown if GitHub's rate limit is hit. Anything older than 90 days is deleted. Every live result shows "Updated … ago" with a **Refresh** button that skips the saved copy. When an Unwrapped, Compare or Repo Unwrapped run started from the home page would be served from a usable saved copy, the pre-flight pop-up first shows its age and asks **Use saved copy** (the default, no GitHub requests) or **Refresh from GitHub**; direct links and reloads skip the question. Results with and without private contributions are saved separately (as are anonymous and signed-in ones), so switching between them fetches the other kind once and then both are kept; turning private contributions on in the pop-up checks for that kind's saved copy instead. Saved data is plain IndexedDB (readable by anyone using this browser profile); the footer's privacy disclosure has a **Clear cached data** button that removes all of it.
- The production build ships a CSP `<meta>` and `referrer: no-referrer`. GitHub Pages cannot set HTTP headers, so `frame-ancestors`, HSTS etc. are not enforceable.

## Accuracy and limits

- Public mode sees public activity only. With a token and **Include private contributions** on, Boost adds the private **counts** that GitHub reports for the token owner; SAML-protected orgs can hide activity, so numbers can be lower than github.com.
- Without a token, the calendar total and the busiest-day and streak numbers are a lower bound built from search results, and the Years chapter is hidden (it needs a token).
- Commit search covers default branches only, so counts can differ from the profile graph.
- Search results are capped at 1,000 per query; large accounts are sampled and labelled as such. Boost reads at most 300 pull requests for line counts.
- "Conversations joined" counts threads, not individual comments.
- Unauthenticated limits: about 60 requests/hour/IP and 10 searches/minute. When hit, the app shows a countdown to the reset time. Comparing two people takes a couple of minutes for this reason.
- Search requests are paced for 10/minute anonymously or 30/minute when signed in, and slow further when GitHub reports less remaining budget. A secondary-limit response pauses all API lanes in the current report, honors `Retry-After`, or waits at least a minute before retrying with bounded exponential backoff. Pacing reduces bursts but cannot prevent limits shared with other tabs, apps or people on the same network.
- The Compare form checks each GitHub account as you type, showing its profile photo, name, and verified username before starting. Missing accounts, organizations, and duplicate identities are blocked; connection or rate-limit failures can be retried without losing the inputs.
- Compare uses the same GraphQL batching as individual Unwrapped. Usable cached profiles appear without waiting for the other person. Fresh signed-in profiles load together within one shared concurrency and rate-limit budget, taking turns on queued requests; fresh anonymous profiles remain sequential. Private cached reports are never reused for public comparisons, and owner-only Boost details are skipped when their result would be discarded for another account.
- Repo Unwrapped retries GitHub's "still computing" statistics responses, then identifies authors from up to **500 default-branch commits dated within the selected year**. Positive contributor counts from this fallback are lower bounds (`+`); bots are excluded, co-authors and unlinked profiles may be missing, and first-time contributors stay unavailable. If that listing also fails, a clearly labeled all-time wall may still be shown, never passed off as a yearly total. A report normally uses about 15 requests, with a bounded fallback budget of 31 before client-level retries.
- Daily repository totals are clipped to the selected dates. Contributor history is weekly: dates at year/partial-report boundaries can be approximate. Commit search includes merges, while GitHub repository statistics exclude them, so the report names the source limitation rather than assuming these counts are interchangeable.
- Open **How these numbers were made** in the repository report's footer FAQ to see the collection date, API request count, and footnotes for estimates and lower bounds.
- **Refresh** (next to "Updated … ago") refetches a repository report. Complete reports are saved in the browser on the same schedule as other results; Repo Unwrapped is public-only, so this includes reports made with a token. Incomplete snapshots (warnings, contributor numbers GitHub was still computing) stay in tab memory for one minute and only for the same kind of visit. A displayed report is not automatically refreshed in the background.
- **Unwrap this repo** collects the report and shows the ready screen. **Unwrap** then opens the recap overlay without needing a saved theater preference; empty or not-yet-created repositories open their report without a video. Shared links and refreshes open on the stats. The video section also offers full-screen playback. Both repo videos show at most two pages of contributors ranked by recorded commits, highest first; equal counts share a rank. Both end with a pink **THANK YOU**, the contributor total when known, and the full repository name in pink. Every remaining identified profile gets an avatar or initial bubble. The complete ranked credits stay in the video studio. Unknown totals aren’t presented as zero, and lower bounds keep their `+` suffix.
- Repository reports use the same labeled chapter bars as profiles: **Overview**, **Timeline**, **Contributors**, **Releases**, **Video**, and **Share**. Overview includes the summary, languages, and personality; Timeline holds activity and turnaround times; Contributors includes the people and Copilot. Releases charts stable releases and pre-releases by publication month above the linked timeline, and labels incomplete counts. Chapters support arrow keys, Home/End, and swiping, and selecting a chapter returns to its top.
- Contributor lists, cards, and both videos use the report's standard roster. GitHub Copilot gets a combined credit when it helped; other GitHub-identified bots stay off the wall.
- Browse **Yearbook**, **Ship Log**, **Pulse**, **Crew**, **Pace**, and **Stack Mix** cards when the report has the relevant data. The Share tab matches the profile card gallery: a full-width preview with carousel arrows and pagination to switch designs, followed by grouped sharing, theme, and size controls. Choose Dark, Light, or High contrast and a landscape or square PNG. The three actions are **Download PNG**, **Copy image**, and **Download all** (a ZIP of every available design in the selected theme and size). The preview, download, and shared image use the same settings. Crew fits every identified contributor in the filtered report, using initials when a photo isn't loaded. Repository media stays separate from personal/Copilot video caches and offline ZIPs.
- Repo Unwrapped's "stars gained" uses an **undocumented** GitHub endpoint (`/stargazers/history`); when it is unavailable the page says so instead of guessing. GitHub restricts stargazer and watcher lists to admins.
- Boost's Copilot premium-request numbers only exist for personally billed plans; org-billed plans show an empty state.
- The in-progress year is computed "through today".
- The README badge is a snapshot; download a fresh one whenever you like.

## Architecture

```
src/
  app/        shell, router (hash routes), screens (landing, loading, results, errors), dashboard, styles
  brand/      brand.config.ts: names, disclaimer flag, siteUrl, assets, mascot slots
  data/       GitHub + calendar clients, GraphQL (Boost + token-run batching), rate-limit handling, IndexedDB cache, fixtures
  offline/    Save for offline ZIP (page, data, cards), saved-Unwrapped import and viewer
  stats/      pure stat computation, Copilot detection, Boost + years computation
  boost/      token store (memory only), token panel, Boost section
  years/      year-history chart
  compare/    head-to-head screen, scoring, share card
  repo/       Repo Unwrapped screen, collector, share card, recap and thank-you video scenes
  badge/      SVG badge renderer + download/snippet UI
  copilotCli/ Copilot export (landing drop zone, validation, blend into stats, store, dashboard section)
  easter/     Konami, Mona cameo, New Year toast
  render/     canvas render toolkit (fonts, text, themes)
  cards/      image card definitions and renderCard
  video/      scenes, timeline, audio, preview panel, WebCodecs/mediabunny MP4 export
  share/      share panel (link, text, preview), public snapshot contract and anonymous share view
scripts/    export-copilot-usage.mjs (local Copilot app, CLI and VS Code history → aggregates JSON)
prompts/    export-agent-usage.md (paste into each coding agent → agent-usage.<harness>.jsonl; includes a merge prompt) and its JSON Schema
e2e/        Playwright specs and QA scripts (axe, video, golden cards, README shots)
harness/    standalone dev pages (asset generation)
docs/       launch checklist, Copilot export guide, screenshots
```

Routes: `#/`, `#/u/<user>?year=YYYY`, `#/demo`, `#/compare[/<a>/<b>]`, `#/repo[/<owner>/<name>]`. Legacy `#/about` routes open the privacy disclosure in the footer.

Heavy code (mediabunny, fflate, video/cards/share panels, About, each Phase 2 chapter) is lazy-loaded; the landing page is about 96 KB gzip of JS.

### Add a card or a video scene

- Card: add a definition under `src/cards/`, register it in the card list, and it appears in the gallery and share panel. Use `available(stats)` to hide it when its data is missing.
- Scene: add a scene under `src/video/`, register it in the timeline; it is used by both preview and export.

## Develop

```bash
npm install
npm run dev          # Vite dev server
npm run typecheck    # tsc -b
npm run lint         # oxlint
npm test             # vitest
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/
npm run test:e2e     # Playwright (builds and previews)
npm run test:golden  # pixel-diff the share cards against e2e/__golden__
npm run test:video   # export MP4s headlessly and validate them with ffprobe (needs a dev server and ffmpeg)
```

Node 20.19+, 22.12+ or 24 is required.

## Deploy to GitHub Pages

1. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push to the default branch; `.github/workflows/pages.yml` builds and deploys. `ci.yml` runs on pull requests (typecheck, lint, tests, build, Playwright smoke).
3. Base path and site URL:
   - `VITE_BASE` (default `/wrapped/`; use `/` for a custom domain or a `user.github.io` repo).
   - `VITE_SITE_URL` (absolute URL used for `og:*`, canonical and manifest links).
   - In Actions these can be set as repository variables of the same names; otherwise they are derived from the repository name and owner, so renames and org transfers keep working.

Link previews use one generic image (`public/og-image.png`) because the site is static and cannot render per-user previews. Set `VITE_AUTH_BROKER_URL` and `VITE_GITHUB_APP_CLIENT_ID` in the Pages build variables for sign-in and aggregate counters. Neither setting enables snapshot links.

**Published snapshots require two opt-ins** (both default off; only the literal `true` enables them):

1. Enable the Azure Function App setting `PUBLIC_SHARE_LINKS_ENABLED=true` on a broker with Table Storage. For azd-managed deployments, use `azd env set PUBLIC_SHARE_LINKS_ENABLED true` and `azd provision` in `auth-broker` so the value survives reprovisioning.
2. Set the Pages repository variable `VITE_PUBLIC_SHARE_LINKS_ENABLED=true` and rebuild/redeploy the site. This exposes the publishing controls and enables the snapshot viewer.

To turn sharing off, disable the broker setting first so even older clients cannot read or change snapshots, then unset the Pages variable and rebuild. Previously cached successful reads may last 30 seconds in browsers or 60 seconds at the edge; purge `/api/shares/*` at Front Door if immediate edge invalidation is required. Re-enabling both switches restores retained links. Sign-in, ordinary links, downloads and aggregate counters do not need either switch. The `shared` total is historical and increments only for newly created snapshots, not for copied links.

### Auth broker at scale

`auth-broker/infra` (`cd auth-broker; azd provision; azd deploy`) provisions the broker for heavy traffic:

- **Azure Front Door Standard** sits in front of the function, and the function only accepts Front Door traffic (`AzureFrontDoor.Backend` + `X-Azure-FDID`). Set `VITE_AUTH_BROKER_URL` to the `AUTH_BROKER_URL` output (the `*.azurefd.net` endpoint), not the `azurewebsites.net` host. Set `enableFrontDoor=false` to skip it.
- **Edge cache:** `GET /api/stats` and found `GET /api/shares/{user}/{year}` are `public, max-age=30, s-maxage=60`; errors, 404s and writes are `no-store`. An unpublished or replaced share can linger at the edge for up to a minute; purge it with `az afd endpoint purge` if needed.
- **WAF rate limits** per client IP (defaults: 60/min on `/api/github/*`, 600/min on all `/api/*`), answered with 429 at the edge.
- **Flex Consumption:** 2 GB instances, `maximumInstanceCount` 500, 1 always-ready HTTP instance. 500 × 1 vCPU exceeds the default 250-core regional quota: request an increase before relying on that ceiling.
- **Counters** are sharded across 16 Table partitions and the totals are cached ~10 s per instance; older single-row counters are still counted.
- **Telemetry:** requests are sampled and Log Analytics ingestion is capped (`logAnalyticsDailyQuotaGb`, default 5).
- **Alerts** (when `ALERT_EMAIL` is set with `azd env set`): email on broker 5xx and exception spikes, Front Door 5xx above 5%, and WAF blocks above 500 per 5 minutes. `MONTHLY_BUDGET` plus a fixed `BUDGET_START_DATE` (`yyyy-MM-01`) add a resource group budget that warns at 80% actual and 100% forecast spend.
- **Origins:** production allows only the Pages origin and redirect URI. For local work run the broker with `func start` and `local.settings.json` (from `local.settings.sample.json`), which allows `http://localhost:5173`.

## Brand layer

`src/brand/brand.config.ts` is the single place for product name, disclaimer text, `showUnofficialDisclaimer` (now `false`), `siteUrl` and asset paths. The Copilot head used on the Copilot chapter, cards, video and the optional power-ups popup (`public/brand/copilot-head.png`, a blank-faced sprite whose eyes are drawn by `src/render/copilotHead.ts`; DOM UI uses `CopilotHeadIcon`, never the raw `<img>`) is the official 3D Copilot character from [DanWahlin/agent-buddy](https://github.com/DanWahlin/agent-buddy/tree/main/characters/copilot), used with Brand approval. Mona slots (`monaDefault`, `monaPearl`) are `null` by default and render a graphic fallback; point them at approved artwork to swap it in. When the repo moves to the GitHub org, update `siteUrl` and the Pages variables (see the [launch checklist](docs/launch-checklist.md)).

## MP4 export browser support

| Browser | Export |
| --- | --- |
| Chrome / Edge (Chromium) | WebCodecs H.264 + AAC via mediabunny (tested) |
| Chromium without H.264/AAC (e.g. some Linux builds) | Falls back to MediaRecorder WebM |
| Firefox, Safari | Untested / limited |

## Ideas for later

- Copilot Chat in the browser and JetBrains history in the Copilot export (today: the app, the CLI and VS Code)
- Self-hosting the optional exact calendar so no third party ever sees usernames
- Per-user link previews (needs a server, so out of scope for a static site)
