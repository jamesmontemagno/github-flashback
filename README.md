# GitHub Wrapped

Your year on GitHub, as a short video and a handful of shareable cards. Type a username, get the story.

Everything runs **in your browser**. There is no server, no account and no analytics. This is a static site
(Vite + React + TypeScript) hosted on GitHub Pages: <https://jamesmontemagno.github.io/wrapped/>.

> Built with the official GitHub brand (Mona Sans, GitHub Green, Invertocat), signed off by Brand & Marketing Design.
> It is hosted from a personal account for now; the trademark notice stays in the footer (see [Brand layer](#brand-layer)).

![Landing page](docs/screenshots/landing.png)

## Features

### The basics (public data, no sign-in)

- Stats for any username and year: commits, pull requests, issues, reviews, languages, busiest day / month / hour, streaks, top repositories.
- Copilot signals with provenance labels (`exact`, `sampled`, `detected`, `estimated`) so you can see how each number was obtained.
- A dashboard with story sections, a **video studio** (13 scenes, synthesized soundtrack, 9:16 / 16:9 / 1:1, MP4 export), an **11-card gallery** in four sizes and five themes (PNG, copy, ZIP) and a **share panel**.
- Resilient loading: rate-limit countdown, friendly 404, offline screen, fallback when the contributions calendar API is down, short result cache.
- Accessibility: skip link, visible focus, reduced-motion support, text equivalents for charts, axe-checked.

### Phase 2

| Feature | Where | What it does |
| --- | --- | --- |
| **Years on GitHub** | Dashboard, shown with 2+ years | Every year since you joined, side by side, with year chips, "versus last year", longest growth streak and a table view. Own video scene and card. |
| **Boost** | Landing → "Want exact numbers?" | Paste a read-only token (kept **in memory only**) for exact totals including private counts, lines added/deleted, biggest pull request, review outcomes, discussions, reactions and Copilot premium requests where GitHub exposes them. Private repo names and PR titles are never shown. |
| **Compare with a friend** | `#/compare/<a>/<b>?year=` | Head to head, round by round, with a playful verdict and a share card. `&demo=1` runs with no network. |
| **Repo Wrapped** | `#/repo/<owner>/<name>?year=` | A repository's year: commits, contributors, issues, PRs, releases, stars gained (see limits), plus a share card. |
| **README badge** | Dashboard → Badge | A self-contained SVG (card, wide or pill; light and dark) to commit to your `<user>/<user>` profile repo, with copy-paste snippets and a 3-step guide. |
| **Copilot CLI import** | Dashboard → Copilot CLI | `scripts/export-copilot-usage.mjs` reads your local Copilot CLI history and writes an aggregates-only JSON file; drop it into the page and it never leaves the browser. See [docs/copilot-cli-import.md](docs/copilot-cli-import.md). |
| **Easter eggs** | Everywhere | The Konami code, a Mona cameo and a New Year toast. Reduced-motion safe. |

`#/demo?variant=heavy|light|no-copilot|boost` renders the whole dashboard from sample data with no network.

| Dashboard | Video studio |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Video studio](docs/screenshots/video.png) |
| ![Card gallery](docs/screenshots/cards.png) | ![Copilot chapter](docs/screenshots/copilot.png) |

| Years | Boost |
| --- | --- |
| ![Years on GitHub](docs/screenshots/years.png) | ![Boost](docs/screenshots/boost.png) |
| ![Compare](docs/screenshots/compare.png) | ![Repo Wrapped](docs/screenshots/repo.png) |

![README badge](docs/screenshots/badge.png)

Screenshots are rendered from the demo routes (sample data). Re-render them with `node e2e/readme-shots.mjs` while `npm run preview -- --port 5211` is serving.

## Privacy model

- Data comes from `api.github.com` and, for the contribution calendar and the years chart, the **third-party** `github-contributions-api.jogruber.de` (it receives the username and year; a search-based fallback is used for the calendar if it is down).
- All stats are computed locally. Nothing is sent anywhere else, and there are no analytics.
- **Boost token:** held in memory in this tab only. It is never written to storage, URLs or logs, is scrubbed from error messages and is sent only to `api.github.com`. Boost results are not cached or persisted, and token runs skip the shared cache. Close the tab and it is gone.
- **Copilot CLI import:** parsed in the browser. The export script emits aggregates only (counts, models, hours), never prompts, code, paths or session names. By default it is held in memory; "Remember on this device" is an opt-in that saves only the validated numbers to `localStorage`, with a **Forget** button.
- **Badge:** generated locally. Nothing is uploaded; you commit the SVG yourself.
- Stored locally: a short-lived cache in IndexedDB (`github-wrapped`; results 1 h for the current year, 24 h for past years). The About page has a **Clear cached data** button.
- The production build ships a CSP `<meta>` and `referrer: no-referrer`. GitHub Pages cannot set HTTP headers, so `frame-ancestors`, HSTS etc. are not enforceable.

## Accuracy and limits

- Public mode sees public activity only. Boost adds the private **counts** that GitHub reports for the token owner; SAML-protected orgs can hide activity, so numbers can be lower than github.com.
- Commit search covers default branches only, so counts can differ from the profile graph.
- Search results are capped at 1,000 per query; large accounts are sampled and labelled as such. Boost reads at most 300 pull requests for line counts.
- "Conversations joined" counts threads, not individual comments.
- Unauthenticated limits: about 60 requests/hour/IP and 10 searches/minute. When hit, the app shows a countdown to the reset time. Comparing two people takes a couple of minutes for this reason.
- Repo Wrapped's "stars gained" uses an **undocumented** GitHub endpoint (`/stargazers/history`); when it is unavailable the page says so instead of guessing. GitHub restricts stargazer and watcher lists to admins.
- Boost's Copilot premium-request numbers only exist for personally billed plans; org-billed plans show an empty state.
- The in-progress year is computed "through today".
- The README badge is a snapshot; download a fresh one whenever you like.

## Architecture

```
src/
  app/        shell, router (hash routes), screens (landing, loading, results, about, errors), dashboard, styles
  brand/      brand.config.ts: names, disclaimer flag, siteUrl, assets, mascot slots
  data/       GitHub + calendar clients, GraphQL, rate-limit handling, IndexedDB cache, fixtures
  stats/      pure stat computation, Copilot detection, Boost + years computation
  boost/      token store (memory only), token panel, Boost section
  years/      year-history chart
  compare/    head-to-head screen, scoring, share card
  repo/       Repo Wrapped screen, collector, share card
  badge/      SVG badge renderer + download/snippet UI
  copilotCli/ JSON import (drop zone, validation, store) + section
  easter/     Konami, Mona cameo, New Year toast
  render/     canvas render toolkit (fonts, text, themes)
  cards/      image card definitions and renderCard
  video/      scenes, timeline, audio, preview panel, WebCodecs/mediabunny MP4 export
  share/      share panel (link, text, preview)
scripts/    export-copilot-usage.mjs (local Copilot CLI history → aggregates JSON)
e2e/        Playwright specs and QA scripts (axe, video, golden cards, README shots)
harness/    standalone dev pages (asset generation)
docs/       launch checklist, Copilot CLI import guide, screenshots
```

Routes: `#/`, `#/u/<user>?year=YYYY`, `#/demo`, `#/compare[/<a>/<b>]`, `#/repo[/<owner>/<name>]`, `#/about` (+ `#/about/methodology`, `#/about/privacy`, ...).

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

Link previews use one generic image (`public/og-image.png`) because the site is static and cannot render per-user previews.

## Brand layer

`src/brand/brand.config.ts` is the single place for product name, disclaimer text, `showUnofficialDisclaimer` (now `false`), `siteUrl` and asset paths. Mascot slots (`monaDefault`, `monaPearl`) are `null` by default and render a graphic fallback; point them at approved artwork to swap it in. When the repo moves to the GitHub org, update `siteUrl` and the Pages variables (see the [launch checklist](docs/launch-checklist.md)).

## MP4 export browser support

| Browser | Export |
| --- | --- |
| Chrome / Edge (Chromium) | WebCodecs H.264 + AAC via mediabunny (tested) |
| Chromium without H.264/AAC (e.g. some Linux builds) | Falls back to MediaRecorder WebM |
| Firefox, Safari | Untested / limited |

## Ideas for later

- A Copilot CLI card and video scene (the import currently has its own dashboard chapter)
- Self-hosting the contributions calendar so no third party sees usernames
- Per-user link previews (needs a server, so out of scope for a static site)
