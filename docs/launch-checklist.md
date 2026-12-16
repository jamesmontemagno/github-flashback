# Launch checklist

GitHub Flashback is an independent, unofficial project by James Montemagno / Refractored LLC. It has no GitHub brand or legal sign-off, and must never imply it does.

## Sign-offs

- [ ] **Privacy** review of the About → Privacy text. Distinguish aggregate counts already visible on the public GitHub profile from private repository access, which is off by default.
- [ ] **Accessibility** sign-off. Automated axe passes on all screens (1440 and 390) except the share-panel issue below; no independent audit has been done. Check the Flashback effects (scanlines, grain, glow, one-shot motion) with `prefers-reduced-motion` on, and confirm nothing flashes more than 3 times per second or loops for more than 5 seconds without a Pause control.
- [ ] **Content:** Use Oxford commas in all English lists of three or more items (for example, “stats, a video, and share cards”). Check UI text, generated captions, alt text, and documentation. Keep two-item pairs comma-free.
- [ ] **Flashback:** Change the report type and year. Check the cassette label, sample link, and form. Hover or select a report type: its cover artwork should animate once and settle without a playback control. With reduced motion on, the artwork stays still. On desktop, the cassette should stay in place even when you expand the AI instructions. Check that the year and account or repository fields line up above the primary action.
- [ ] At the end of each report, check that the other Flashback cards return to the home page with the chosen report and year selected.
- [ ] **Report navigation:** In the profile, repository, and AI samples, scroll through the full report without changing tabs. The chapter bar stays below the site header, highlights the section being read, and keeps its active button in view on a phone. Click a chapter to jump beneath the bar; arrow keys, Home, and End work on its buttons. Use the arrow keys to read the monthly meters. With reduced motion on, artwork stays still.
- [ ] Takedown/contact path decided and published (About currently says "open an issue in the repository").

## Unofficial status

- [ ] The site, README, About, and footer say the project is independent and unofficial (`unofficialNotice` in `src/brand/brand.config.ts`), with the GitHub trademark line (`trademarkNotice`) and "Made by James Montemagno · © 2026 Refractored LLC · Built with GitHub Copilot".
- [ ] The GitHub App is renamed "GitHub Flashback (unofficial)" and its description says it is an independent project not affiliated with GitHub, Inc.; the sign-in consent text matches.
- [ ] The GitHub App uses the Flashback rewind mark (`public/brand/github-app-logo.png`), never a GitHub logo. The unmodified Invertocat is used only on "Sign in with GitHub" / "View on GitHub" controls.
- [ ] Copilot imagery is the 3D Copilot head (`public/brand/copilot-head.png`, from DanWahlin/agent-buddy; GitHub's character artwork), used only to refer to Copilot, with the Copilot octicon (`src/brand/copilotMark.ts`) as the fallback. The Mona art slot (`monaDefault`) stays `null`.
- [ ] Fonts are Geist and Geist Mono (`public/fonts/`, license in `GEIST-LICENSE.txt`); no Mona Sans files remain.
- [ ] Trademark search done for "GitHub Flashback" before promoting the name. Plan B if it is challenged: **Flashback for GitHub** (change `productName`, `shortName`, `hashtag`, and `fileSlug` in `brand.config.ts`; preserve storage keys, schema IDs, and hash routes).
- [ ] Review the trademark and UDRP risk of using GitHub's mark in `githubflashback.com`. Domain registration does not imply GitHub endorsement.

## Domain and repository cutover

- [ ] Rename the repository to [jamesmontemagno/github-flashback](https://github.com/jamesmontemagno/github-flashback) before publishing the new links. Check the issue tracker, the prompt, the troubleshooting guide, and the raw export script on `main`. The Pages workflow identifies this repository by its stable ID, not its name.
- [ ] Remind users that cached reports and saved AI totals stay with the old origin. Download any cards, badges, and videos you want to keep, and keep the original AI export for re-import. Card ZIPs contain images, not restorable reports.
- [ ] Verify `githubflashback.com` in the owner's GitHub Pages settings. In the repository, select **Settings → Pages → GitHub Actions**, then save `githubflashback.com` as the custom domain **before** pointing DNS at Pages. An Actions deployment does not use a repository `CNAME` file.
- [ ] At the DNS provider, configure the apex with an `ALIAS` or `ANAME` to `jamesmontemagno.github.io` or the [current GitHub Pages A records](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Do not include the repository path. After the certificate is issued, enable **Enforce HTTPS**.
- [ ] Set the production GitHub App homepage and callback to `https://githubflashback.com/`. In the active `azd` environment, remove stale overrides or set `ALLOWED_ORIGINS=https://githubflashback.com` and `ALLOWED_REDIRECT_URIS=https://githubflashback.com/` before provisioning and deploying the broker. Only the callback ends in `/`. Reserve `http://localhost:5173` and `http://localhost:5173/` for local development.
- [ ] Deploy Pages with `VITE_GITHUB_APP_CLIENT_ID` and `VITE_AUTH_BROKER_URL` configured for sign-in. The defaults are `VITE_BASE=/` and `VITE_SITE_URL=https://githubflashback.com/`. Clear conflicting repository variables. Forks default to their project Pages address; to host elsewhere, set both variables together (e.g. `/demo/` and `https://example.org/demo/`) and align the callback and broker allow-lists.
- [ ] Check the live site's sign-in round trip, asset paths, canonical URL, and social image (`https://githubflashback.com/og-image.png`). Open copied profile, comparison, repository, and enabled snapshot links in a fresh browser and confirm the report and year survive.
- [ ] Check that `/robots.txt` advertises `/sitemap.xml` and that the sitemap lists only the canonical homepage. Reports and demos are hash routes, not separate indexable pages. Submit the sitemap in Search Console after deployment. For subpath hosts that cannot control the domain-root `/robots.txt`, submit the subpath sitemap directly.

## Hosting

- [ ] CSP is a `<meta>` tag only. GitHub Pages cannot send HTTP headers, so `frame-ancestors`, HSTS, and `X-Content-Type-Options` are not enforced. Put a CDN/proxy in front if these are required.
- [ ] With a dev server on port 5210 (or set `POLISH_BASE`), refresh the social poster and icons with `node harness/polish-assets.mjs` and only the Octocat featured samples with `node harness/polish-assets.mjs featured`. Regenerate them for a different public address. `og-image.png` is a single 1200 × 630 poster, never a user's report.
- [ ] Curate submitted cards alongside the Octocat samples in `src/app/featured.ts`, preserving a variety of subjects, report types, themes, and aspect ratios. Optimize PNGs with `node harness/optimize-featured.mjs input.png src/assets/featured/descriptive-name.webp` (additional input/output pairs are supported; set `CHROMIUM_PATH` if needed). This produces WebPs up to 480 pixels tall at quality 0.82, capped at 80 KiB each. Use the printed dimensions in the manifest, describe the actual card in its alt text, and keep lazy loading and async decoding. Submitted artwork is a dated snapshot, not regenerated demo data; do not commit the source PNGs.
- [ ] Auth broker: register the `Microsoft.App` resource provider once (`az provider register -n Microsoft.App --subscription <subscription-id>`), then run `azd provision` from `auth-broker/`. There is no Key Vault or VNet: the broker's only secret is `GITHUB_CLIENT_SECRET`, and requests reach it only through Front Door. Provisioning disables basic (publishing-credential) auth for scm and FTP, so deployments use Microsoft Entra ID.
- [ ] `azd provision` leaves `GITHUB_CLIENT_SECRET` in the Function App's Azure Portal app settings untouched. Set the secret there for a new app and rotate it there, never in the frontend or in source control. Run `azd deploy`, then point the `VITE_AUTH_BROKER_URL` repo variable at the Front Door `AUTH_BROKER_URL` output and redeploy Pages (the function rejects direct traffic).
- [ ] Leave `PUBLIC_SHARE_LINKS_ENABLED` (Function App) and `VITE_PUBLIC_SHARE_LINKS_ENABLED` (Pages build) unset or `false` unless published snapshots are intended. With both off, an old `#/share/` URL should show links are disabled, snapshot requests should return 404, and `/api/stats` should still return the totals.
- [ ] Set `VITE_AUTH_BROKER_URL` to show **Flashback Stats** between the home entry form and **Featured Flashbacks**. Its public `GET /api/stats` needs neither a client ID nor a signed-in visitor. It displays `wrapped`, `repo`, and `compare` as all-time report counts, not unique visitors. Public totals are cached in memory and localStorage for five minutes, including across reloads; the stored copy is scoped to the broker URL. Successful counter writes update that copy immediately. Blocked storage falls back to memory. Without a broker, the strip is omitted. Check that zero is displayed as `0`, a failed read without a fresh cached copy shows unavailable totals, and reduced motion skips the count-up.
- [ ] Request a Flex Consumption regional core quota increase if traffic may need more than ~250 × 2 GB instances (default quota 250 cores, 1 core per 2 GB instance).
- [ ] Alerts: `azd env set ALERT_EMAIL <address>` (optionally `MONTHLY_BUDGET` and a fixed `BUDGET_START_DATE`, `yyyy-MM-01`), then `azd provision`.

### Personal-subscription launch deployment

The live broker in `rg-wrapped-auth` uses a direct Function App URL, **not Front Door**. The template defaults above do not describe this deployment. Its launch settings are 512 MB per instance, a maximum of 40 instances, and one always-ready HTTP instance. Always-ready instances incur a baseline charge even without requests.

The resource group has a monthly budget of 20 in the subscription's billing currency, with email notifications at 80% and 100% actual spend and 100% forecast spend. Budgets notify; they do not stop resources. Log Analytics has a 0.25 GB/day ingestion cap; reaching it can pause diagnostics, and ingestion can overshoot the cap before collection stops. These settings were applied directly in Azure. Reconcile them before any future `azd provision`: the checked-in defaults enable Front Door, increase instance size and scale limits, and use a higher logging cap.

## Dependencies and limits

- [ ] No ads, tracking pixels, or analytics scripts. Report data comes from GitHub. The configured broker handles anonymous totals, sign-in, and optional snapshots.
- [ ] Profiles and Compare read the public profile graph and the signed-in GraphQL calendar in parallel, even when including private details. Use the complete public graph first, so totals match the profile, then the complete signed-in calendar, then a labelled search estimate. Never mix daily counts from different sources. Older history timing out must not lose a usable calendar. The selected year, heatmap, and headline should agree.
- [ ] Read `https://github.com/<login>.contribs` without credentials or a referrer, in parallel with the API requests. This undocumented graph spans about 53 weeks and gets up to 10 extra seconds after other requests finish. Reject missing report dates, duplicate dates, and days that do not fit the stated total (an exact match when the whole window is present; GitHub sometimes omits its first week); never fill gaps with invented zeros. Public snapshots never use signed-in calendars.
- [ ] **Fast is the default.** Up to 100 profile commit matches need one search; up to 1,000 can be read in full. Above that, Fast samples ten equal date ranges (fewer for shorter spans) and spends unused sample slots on busier ranges. Timing and message stats use the distinct commits among up to 1,000 sampled matches. In either mode, the Copilot trailer search reads one page and estimates unread matches. A short, inconsistent, or failed search must not become an estimate or a known zero.
- [ ] On a partial signed-in profile search, check that GitHub’s `commitContributionsByRepository` totals for up to 100 repositories supplement the repository rankings and language weights, not the headline or the sample. Use only confirmed public repositories from this lookup. Use the higher commit count per repo, never the sum, then add authored PRs and issues. Keep the sample for missing repos, signed-out profiles, and failed queries. Incomplete activity keeps its `+`.
- [ ] Switching to **Exact** warns before changing the remembered choice (`wrapped:speed`); cancel keeps Fast selected. Signed-in Exact reads available profile commits, subdividing ranges over 1,000 matches. Anonymous Exact paging is bounded. Both count each SHA once. The loading screen offers **Skip the exact count** if skipping profile commit pages would save more than about 30 seconds. Check the `≈` projection, accessible skip announcement, and that Exact does not reuse a Fast profile estimate. A Copilot-only estimate is valid in either mode.
- [ ] During a profile or comparison load, each commit page updates the matches checked and distinct commits found, even when a page contains only duplicates. Show “of N matches” only after every date range reports a consistent total. Keep the report-wide progress bar based on completed steps; a partial search ends with “at least” or an unavailable count.
- [ ] Check all-time public stars: owned non-forks, owned forks, and other public `type=member` repositories. The combined count excludes stars given. Check the `+` marker for a capped list and `n/a` for a missing list.
- [ ] Copilot usage: `GET /users/{u}/settings/billing/ai_credit/usage` is documented but empty for enterprise-managed seats; the non-empty response shape is unverified. The *Copilot Requests* PAT permission adds no stats and is deliberately never requested; the one Copilot-related permission to suggest is **Plan: read**.
- [ ] Rate limits: unauthenticated is ~60 requests/hour/IP and 10 searches/minute; shared networks (offices, events) will hit it. Mitigations: result cache, cheaper search budget, and the optional token ("Boost"). Token runs also batch issue/PR/repository searches, profile, repositories, stars, and languages into a few aliased GraphQL queries (REST stays the fallback), so only commit searches (no GraphQL equivalent) use the paced Search API. Anonymous runs stay on REST: GraphQL needs a token, and REST GETs keep ETag caching. Compare uses a separate quick collection: 11 searches per person (commit ranges, pull requests, issues opened, reviews, conversations, and the two Copilot checks), a projected commit count, and no closed issues, open-source pull requests, collaboration stars, or Copilot co-author trailers. That is about 90 seconds per new anonymous profile, shown as the time left, and a saved full profile is reused when there is one. Signed-in comparisons use the same quick collection. Commits in Compare name a leader only when the gap clears 30%. When the calendar is a search estimate rebuilt from a partial read, active days, the longest streak, and the busiest day show as `+` lower bounds and are not scored. When either side is a quick collection, both sides' Copilot rows depend only on coding agent PRs and Copilot reviews.
- [ ] Browser matrix: MP4 export is tested in Chromium (Edge) only; Firefox and Safari are untested. Chrome and Edge open their Save dialog when Download is pressed; other browsers download straight to the downloads folder, which is also untested.
- [ ] `GET /repos/{owner}/{repo}/stargazers/history` is undocumented and verified only with a token. Check the month and year axes and dots in the Repo Flashback Timeline, the Star History card, and the recap scene. Dots mark cumulative counts for stars GitHub still counts, grouped by when they were added; they do not reconstruct unstars. Lifetime pagination reuses the year’s pages and uses spare request capacity; missing ranges are labeled unavailable, not zero.
- [ ] Boost: the non-empty Copilot premium-billing response shape is unverified (the test account has none); SAML-hidden activity is detected heuristically. Verified with a real token only for the author's own account.
- [ ] Copilot export (app, CLI, and VS Code): the commands in `docs/copilot-export.md` and the app should download the same `scripts/export-copilot-usage.mjs` from `main`. On desktop, check that only your signed-in profile offers the import and uses your local totals. Standalone AI usage should work without signing in.

## Testing complete-year collection locally

Use Node 24, then run these commands from the repository root:

```powershell
npm ci
npm run dev -- --port 5173 --strictPort
```

Open `http://localhost:5173/#/u/rajbos?year=2026`. Sign in with GitHub and refresh the report. Sign-in requires `VITE_GITHUB_APP_CLIENT_ID` and `VITE_AUTH_BROKER_URL`, plus a broker configured to allow the localhost origin and callback listed above.

For a developer-only test without setting up the broker, open DevTools on **your local Vite server**, run this snippet, and paste your own GitHub token into the prompt, not into the console command or this repository. Use a token that can read the public data; private access is not needed for this test.

```javascript
const { setBoostToken } = await import('/src/boost/tokenStore.ts')
setBoostToken(prompt('GitHub token for this local tab only'), { login: 'rajbos', source: 'github' })
location.hash = '#/u/rajbos?year=2026'
```

The login must be the token owner's actual login. The token stays in the tab's memory; reloading clears it. Never put it in a `VITE_*` environment variable, URL, source file, or saved browser storage. Private contributions stay off by default.

In **What you built, and where**, the repository ranking should say **All available results for the selected year** and count all collected commits, authored PRs, and authored issues. If a number has a `+`, check the report's accuracy notes for missing pages or rate limits. Repository Flashback includes other authors, so its counts will still differ. The lifetime chart continues to use yearly contribution totals.

Large years can take longer because full collection fetches more pages; rate-limit waits are shown during loading. Completed signed-in reports are cached separately for the token owner. Old sampled caches are invalidated automatically; use **Refresh** to request current data. Review/comment highlights, language-byte lookups, and owner-only Boost details retain their existing limits.

Run the focused regression checks with:

```powershell
npx vitest run src/data/collectors/activity.test.ts src/data/collect.test.ts src/data/cache.test.ts src/app/dashboard/Work.test.tsx
```

## Measured performance (production preview, headless Chromium, local)

| Page | LCP | CLS | Long tasks | JS decoded |
| --- | --- | --- | --- | --- |
| Landing | 216 ms | 0 | none of note | 295 KB (~96 KB gzip) |
| Landing, 4x CPU throttle | 668 ms | 0 | TBT-ish 117 ms | 295 KB |
| `#/demo` idle | 884 ms | 0 | TBT-ish 49 ms | 1.2 MB (lazy) |
| `#/demo` scrolled through all sections | 900 ms | 0.19 (fast programmatic scroll) | TBT-ish 190 ms | 1.27 MB |
| `#/demo` + 8 s video preview | 892 ms | 0.002 | TBT-ish 417 ms; one 261 ms task | 1.29 MB; heap 8.4 / 17 MB |

Before the layout-reservation fix, `#/demo` CLS was 0.22 to 0.74. Lazy panels now reserve their measured height.

## Known gaps (for owners of those areas)

- Check touch targets in the video player, card gallery, and share panel at small widths. Play, seek, and format controls should be at least 44 px tall.
- Share panel buttons: `aria-label` does not start with the visible text ("Copy image", "Download PNG"), flagged by axe `label-content-name-mismatch`.

## Post-launch smoke

Automated parts: `POLISH_BASE=<site url> node e2e/live-smoke.mjs` (demo routes, fonts, no failed requests) and `POLISH_BASE=<site url> node e2e/live-lookup.mjs <user> <year>` (a real, unmocked lookup; needs unused unauthenticated API budget).

- [ ] Open the live URL; landing renders, title and OG tags correct (`view-source`), the header shows the "Unofficial" pill, and the footer shows "Made by James Montemagno", "© 2026 Refractored LLC", "Built with GitHub Copilot", and the unofficial notice.
- [ ] Look up a known user for the current and a past year; dashboard loads.
- [ ] `#/demo`, `#/demo?variant=boost`, `#/compare/octocat/hubot?demo=1`, `#/repo/octocat/Hello-World?demo=1`, and `#/about/privacy` load; "Clear cached data" works.
- [ ] Boost with a real read-only token: the exact-numbers chapter appears, the token is not in the URL, Local/Session Storage, or IndexedDB, and reloading drops it. With "Include private contributions" off, compare the public year-to-date total signed out, signed in, in Compare, and in the Years chapter. Turn it on to check eligible private work and the note for contributions GitHub only reports in aggregate.
- [ ] Check that conflicting PR searches never show more merged than opened. The unreliable count and merge rate should be unavailable, not zero or 100%.
- [ ] On desktop, confirm the header says “No Ads. No Tracking. Just Stats” and still fits with account controls. The public stats read sends no cookies, authorization, or referrer. Anonymous lookups do not increment the counters.
- [ ] Start a full-year profile video. After the cassette clicks, the developer archetype puts you in a coupe, a camper, or a rally 4x4. Check that the same profile and year keep their paint, trim, and route across formats, replays, and downloads. The sky follows commit timing: dawn, gold, or night, with sunset when timing is unknown.
- [ ] On **Busiest day**, compare the city windows, highlighted date, and legend with the contribution calendar. Check a partial year, an estimate, a lower bound, and a quiet year. On **Rhythm**, check the stereo against the sampled commit hours or, without timestamps, weekday contributions. With neither, the video skips the stereo. The same ride should return on the next road shot.
- [ ] Check the slide captions, transitions, and sign-off. Seek back to the same frame and export an MP4 in Chrome or Edge. Both repository cuts open with an instant camera and developing photo. Keep the recap within 45 seconds and contributor thanks within 20 seconds.
- [ ] Download the video from the studio and from the end of the full-screen video in Chrome or Edge. The Save dialog opens at once, with no preview step, then the progress runs and the status confirms the saved file. Cancelling the dialog renders nothing, and cancelling or closing the video mid-render leaves no empty file behind. A second Download after saving reuses the render. In another browser, check that the file lands in the downloads folder. `npm run test:video -- --save-dialog` covers the Save dialog path headlessly.
- [ ] On profile and repository recap end screens, check that X, LinkedIn, Bluesky, and Threads share the homepage, not the report URL. The post keeps the stat highlights and ends with “Get yours at https://githubflashback.com”. LinkedIn opens the homepage share dialog and copies the post text for pasting. Sharing does not attach the video; use Download for the video file.
- [ ] In both repository cuts, check that the closing frame shows everyone on the available list once, including the named contributors. Check a small team, a large team, and a partial list. Portrait prints vary in size independently of rank, show initials when photos are missing, and leave the total and any partial-list note visible.
- [ ] When commit counts are incomplete or estimated, check that the wall, both videos, the Crew card, and the text credits use the same shuffled order without individual counts or ranks. This includes weekly counts without a matching independent yearly total. Frequent contributors have better odds of appearing early, but nobody has a reserved spot. Replaying or reopening the same report keeps the order. With exact counts, the wall shows commit counts and ties share a rank in the videos.
- [ ] When GitHub's contributor statistics are capped at 100 or unavailable, check that the report adds authors from up to 500 dated default-branch commits. For a busy year, the first five pages should cover different date ranges through the report date, even signed out. Small histories page straight through. All-time names never stand in for yearly credits.
- [ ] Signed in, check that GitHub-linked co-authors appear even below the statistics cap. Count each login once per commit, never infer a profile from a name or email, and don't mark someone new based on the scan alone. If GraphQL is unavailable, keep the weekly statistics or fall back to the public primary-author scan. A normal signed-in visit should check for co-authors if the saved report was collected signed out or before co-author scans were added. **Load last Flashback** should still reopen either copy without new requests.
- [ ] If any window still has pages after the standard scan, the signed-in loading screen offers **Find more contributors** (up to 2,000 commits total) or **Continue with current list**. Only unfinished windows should get more requests. Check that **Show all**, the videos, and the Crew card include the extra profiles once each.
- [ ] Interrupt **Find more contributors** on an extra page. A temporary failure can be retried from that page without refetching languages or releases. Finishing without the extra pages should keep the standard list in the displayed and saved report. Check that cancelling from the loading screen still cancels the entire report.
- [ ] Open the profile, comparison, and repository galleries. Sunset starts selected. Check a PNG, the selected-size ZIP, and the separate Pearl AI set. On VHS, check the reels, label, and activity meter. On Polaroid, check the photo border, signed caption, and report cutoff. Check the DevTools console for CSP violations.
- [ ] In the repository gallery, switch between Landscape (1200 × 630), Square (1080 × 1080), and Portrait (1080 × 1350). Check all six designs, the preview, and PNG and ZIP downloads in the selected size.
- [ ] Listen in the studio and in the exported file. Audio prepares alongside the visuals, and the theater and studio reuse the same soundtrack across formats. On a cold Play, check for the centered “Preparing audio…” status and spinner (static with reduced motion). The picture waits for audio rather than skipping the opening sounds; pausing or closing during preparation must prevent delayed playback. The rhythm starts after the deck clicks or camera shutter, and the closing chord lands on the sign-off. Profile music follows the developer archetype, and the AI-only cut uses Afterglow. Each repository and year gets a steady pick: recaps draw from City Drive, Daily Driver, The Pioneer, Polyglot, or The Closer, and contributor thanks draw from Victory Lap, The Pioneer, or Weekend Warrior, never matching that repo's recap. Check mute, seek, and replay.
- [ ] Confirm `GitHubFlashback.com` is readable on cards, video frames, and SVG badges. PNGs and videos show the address as text; captions and README snippets carry the clickable link. Check that turning off the badge link removes the wrapper, and share a link in Slack or Teams to confirm the preview image.
- [ ] In **Wear it on your profile**, check Card, Wide, and Pill. Classic offers a light/dark pair or single-file Markdown. Sunset, VHS tape, and Polaroid each use one SVG on both README backgrounds. Confirm its filename matches the Markdown. Opt into **Shimmer** and check that only active dates highlight, the reduced-motion preview stays still, and Pill stays static.
