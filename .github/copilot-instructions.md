# Copilot instructions for GitHub Flashback

GitHub Flashback is an **independent, unofficial** project (not affiliated with GitHub, Inc.) by James Montemagno / Refractored LLC, built with GitHub Copilot. It is a static React 19 + Vite SPA (built for `https://githubflashback.com/` at the GitHub Pages root) that collects a user's or repository's GitHub year **in the browser**, computes stats, and renders a dashboard, canvas share cards, and an MP4 video. A small Azure Functions app in `auth-broker/` handles GitHub App sign-in, public share snapshots, and anonymous counters.

Keep `README.md` a short, public-facing introduction: a brief description, a clear unofficial/independent notice, a link to the live app, one screenshot, and the "Made by / © / Built with" line. Put setup, deployment, and feature details in the relevant docs, and keep privacy and accuracy notes in the app's disclosures and FAQs. See `docs/launch-checklist.md` for deployment and `docs/copilot-export.md` for AI usage exports.

## Commands

Node 20.19+, 22.12+, or 24 (CI uses 24).

```bash
npm run dev                 # Vite dev server
npm run typecheck           # tsc -b
npm run lint                # oxlint (existing warnings are expected; no new errors)
npm test                    # vitest run (jsdom), src/**/*.test.{ts,tsx}
npm run build               # tsc -b && vite build -> dist/
npm run test:e2e            # Playwright; builds + `vite preview` on :4173 itself
```

Single tests:

```bash
npx vitest run src/app/router.test.ts           # one file
npx vitest run src/copilotCli                   # one folder
npx vitest run src/app/router.test.ts -t "repo" # by test name
npx playwright test e2e/repo.spec.ts --reporter=line
E2E_BASE_URL=http://localhost:5173/ npx playwright test e2e/repo.spec.ts  # reuse a running server
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, test, build, then `npx playwright test e2e/polish-smoke.spec.ts`.

Other QA scripts (need a running dev/preview server):
- `npm run test:golden` – pixel-diffs share cards against `e2e/__golden__`.
- `npm run test:video` (`e2e/qa-video.mjs`) – exports MP4s headlessly and validates with ffprobe (needs Edge + ffmpeg). Headless Edge cannot show the Save dialog, so the app falls back to a normal download; add `-- --save-dialog` to swap in a stand-in dialog and validate the file written through it.
- `node e2e/readme-shots.mjs` – regenerates `docs/screenshots/*` from demo routes (with `npm run preview -- --port 5211`).
- `node harness/polish-assets.mjs featured` – regenerates the landing "Featured Flashbacks" WebP cards (dev server on :5210).

Auth broker (separate package): `cd auth-broker; npm test` (tsc + `node --test`), `npm start` (`func start`), deploy with `azd provision; azd deploy`.

## Architecture

Data flows one way: **collect → compute → present (DOM / canvas cards / video)**.

- `src/app/router.ts` – tiny hash router (`#/`, `#/u/<user>?year=`, `#/share/<user>`, `#/compare/<a>/<b>`, `#/repo/<owner>/<name>`, `#/copilot`, `#/demo?variant=`, `#/saved`). `App.tsx` lazy-loads every screen except `Landing`; keep heavy code (mediabunny, fflate, video, cards, share, Phase 2 chapters) behind `lazy()`/dynamic `import()` so the landing bundle stays small.
- `src/app/wrappedStore.ts` + `useWrapped.ts` – job store that de-dupes in-flight runs (StrictMode double effects + 60 req/h anon limit), fans out progress, aborts when the last subscriber leaves. `pipeline.ts` dynamically imports `data/collect.ts` and `stats/compute/index.ts`.
- `src/data/` – GitHub REST/GraphQL clients, `collectors/*`, rate-limit pacing, and the IndexedDB cache (`cache.ts`, db `github-wrapped`) with freshness rules in `freshness.ts`. Produces `CollectedData`.
- `src/stats/compute/` – **pure, synchronous** `computeStats(CollectedData, { now }) → WrappedStats`. Inject the clock via `now`; no I/O here.
- `src/render/` – canvas toolkit (text layout, themes, shapes, motion). `src/cards/` – card definitions registered in `cards/registry.ts` (`draw` is pure/sync; async prep happens in `renderCard`; `available(stats)` hides cards lacking data; `group: 'copilot'` keeps local-export cards out of the main ZIP). `src/video/` – scene painters (`timeline/scenes.ts`, pure functions of local time), cue-synced synthesized audio (`audio/`), and WebCodecs/mediabunny export (`export/`, MediaRecorder WebM fallback). Preview and export share the same scenes. The studio and the full-screen end screen both save through `useVideoSave.ts` + `saveVideo.ts`: Download opens the browser's Save dialog (`showSaveFilePicker`) straight from the click, before any `await`, because a render outlasts the click's user activation; the render then streams into the chosen file. Browsers without the dialog, or where it is blocked (rejected at once), download normally. There is no preview step.
- Feature folders are self-contained: `compare/`, `repo/` (Repo Flashback has its own collector, stats, cards, and videos), `copilotCli/` (local AI usage import; schema produced by `scripts/export-copilot-usage.mjs` and `prompts/export-agent-usage.md`), `profileFile/` (profile data file download and reopen; format `github-flashback.profile/1`, opened copies stay in memory only), `share/` (public snapshot contract + publish jobs), `boost/` (token-only extras), `badge/`, `years/`, `easter/`.
- `src/auth/` – PKCE GitHub App sign-in via the broker; `VITE_GITHUB_APP_CLIENT_ID` and `VITE_AUTH_BROKER_URL` enable it. `VITE_AUTH_BROKER_URL` alone enables the landing page's Flashback Stats strip via `stats/useActivityCounts.ts`. Read `/api/stats` without credentials; never replace missing counts with zeros. Vite's `htmlPlugin` injects a production CSP whose `connect-src` only allows `api.github.com`, `github.com` (just for the public `<login>.contribs` profile graph), and the broker origin — new network origins must be added there.
- `harness/` holds standalone dev pages used by screenshot/asset scripts, not app code.

## Key conventions

- **Privacy invariants (enforced by tests):** the Boost token lives only in memory (`boost/tokenStore.ts`), read just-in-time in `pipeline.ts`, scrubbed from errors, never persisted, logged, or put in URLs. Token runs never touch the shared HTTP cache; Boost results are keyed by the token owner's login. Private contributions are off by default. Public share snapshots are allow-listed (`share/publicSnapshot.ts`, size-capped and mirrored by the broker). Copilot export data is aggregates-only.
- **Compatibility:** the product is "GitHub Flashback" / `#GitHubFlashback` and new downloads use `github-flashback-…` names (`brandConfig.fileSlug`), but **never rename** storage keys (`wrapped:v1:`, IndexedDB `github-wrapped`), schema/format IDs (e.g. `github-wrapped.agent-usage/1`), hash routes, or the legacy `wrapped.json` import path. Source, issue, and export links target `jamesmontemagno/github-flashback` via `brandConfig.repoUrl` and `brandConfig.rawRepoUrl`. Use `brandConfig.siteUrl` for public links and `brandConfig.siteLabel` for the printed `GitHubFlashback.com` address. The production and local base is `/`; keep `VITE_BASE` and `VITE_SITE_URL` overrides for project Pages and forks. Bump `CACHE_VERSION` / schema versions instead of changing shapes silently.
- **Provenance:** Copilot and estimate numbers carry labels (`exact`, `sampled`, `detected`, `estimated`); lower bounds keep a `+` suffix and unknowns are never shown as zero.
- **Demo/offline paths:** every live feature has a no-network path (`#/demo?variant=heavy|light|no-copilot|boost` with optional `&year=`, `&demo=1` on compare/repo, `stats/sample.ts`, `data/__fixtures__`). Keep them working; e2e tests rely on them and on `e2e/qa-mock.mjs` network mocks.
- **Tests:** colocated `*.test.ts(x)` next to source, vitest with `globals: false` (import `describe/it/expect`). The vitest env blanks the sign-in env vars; auth tests opt in with `setAuthConfigForTests`. Primer `Hero` calls `matchMedia`, so screen tests stub it. `tokenStore` hooks return server snapshots under `renderToStaticMarkup`; tests needing a held token render with `createRoot` + `act`.
- **CSS:** one stylesheet per feature, classes prefixed by area (`wr-` app-wide, `rp-` repo, etc.). Imports use explicit `.ts`/`.tsx` extensions.

## Design guidelines (follow these for all UI work)

GitHub Flashback is an **unofficial, independent** project. Design it like a personal mixtape, not a GitHub product page. Use the original rewind mark (`src/brand/flashbackMark.ts`), **Geist and Geist Mono** (`public/fonts/`), and the spot colors in `src/index.css`. Never imply GitHub affiliation or approval.

1. **Primer Brand components** for buttons, forms, headings, heroes, and sections (`Button`, `FormControl`, `TextInput`, `Heading`, `Hero`, `SectionIntro`, `Pillars`, …). Always import from `@primer/react-brand/esm` — the root entry ships no CSS and renders unstyled. No custom button CSS. Shared heroes for tools use `app/components/ToolHero.tsx`; shell is `SiteChrome.tsx` (custom Flashback header with an "Unofficial" pill, and footer). Section-nav items stay `<button>`s, not `href` anchors (they'd fight the hash router).
2. **No hard-coded hex in site CSS.** Use Primer Brand tokens or the semantic variables in `src/index.css` (`--surface-*`, `--text-*`, `--border-*`, `--accent`, `--space-*`, `--fs-*`). Exceptions are only the palette definitions, the badge color that must match `badge/svg.ts`, and `::backdrop` fallbacks.
3. **Design and motion.** Pair a short headline with the year-labeled cassette (`FlashbackTape.tsx`). Keep the four report choices, their sample routes, and their short stat lists in `app/reportKinds.ts`. Cover graphics are decorative. Report meters (`dashboard/MonthlyMix.tsx`) use real counts only: expose values to keyboards and screen readers, preserve estimates and lower bounds, and omit unavailable months. Keep data backgrounds quiet. Prefer one-shot motion that settles in place. Respect `prefers-reduced-motion`, avoid flashing, and provide Pause for loops longer than five seconds. Playback is user-initiated.
4. **Flashback palette.** Use the ink background, cream type, and distinct tape colors: sunset gold to pink for profiles, pink versus cyan for comparisons, orange to yellow for repositories, and lilac for AI usage. `--kind-from` and `--kind-to` in `app/styles/kinds.css` carry each selection through the experience. Use `--spot` for the colors of individual tracks, `ReportSun` for the horizon, and the corresponding legend for every calendar. Keep status colors separate from chart colors. `--appd-*` and `appd` in `brand/colors.ts` are for share artwork only.
5. **Canvas colors come only from `src/brand/colors.ts`.** Keep `render/themes.ts` plain data and use `defaultCardTheme` (Sunset) in the galleries, quick share, and downloads. Copilot and AI cards force `themeOverride: 'pearl'`, the violet sunset edition. `cards/analog.ts` frames profile, comparison, and repo data as a VHS cassette or a signed instant print. Paint the stock, data, and imprint first; `cards/themeFx.ts` denoises before adding the finishing texture. Check `brand/contrast.test.ts` and `e2e/__golden__`. Profile films use `video/drive.ts`, `cassette.ts`, and `highway.ts`. Both repo cuts use `repo/album.ts` and the same `render/instant.ts` mountain exposure as the cards. Keep motion deterministic on seek, sync the first mechanical cue to `LATCH_AT`, and compose for the 2.2-second poster and still slides at 80% of each scene.
6. **Dark color mode only** (`ThemeProvider colorMode="dark"` in `main.tsx`).
7. **Accessibility:** every new surface must pass axe at WCAG 2.2 AA (add it to `e2e/a11y-brand.spec.ts`) and respect `prefers-reduced-motion` (animations, count-ups, carousels, video autoplay). Playback is always user-initiated.
8. **Marks and icons.** SVG icons, no emoji, in UI controls (`app/components/icons.tsx`, `share/icons.tsx`). GitHub's unmodified Invertocat appears only on "Sign in with GitHub" / "View on GitHub" controls, to point at GitHub; everywhere else the logo is the original Flashback mark (`src/brand/flashbackMark.ts`, `src/render/logo.ts`, `app/components/Logo.tsx`). Copilot imagery is the animated, blinking 3D Copilot head (`brandConfig.assets.copilotHead`, from DanWahlin/agent-buddy, drawn by `render/copilotHead.ts`): `CopilotHeadIcon` in DOM, `drawMascot(env, 'pearl', …)` on canvas after `loadCopilotHead()`; both fall back to the Copilot octicon (`brand/copilotMark.ts`), and `CopilotIcon` stays for small UI glyphs. The `monaDefault` mascot slot in `brand.config.ts` may be `null` and renderers must draw a fallback.
9. **Pill controls** for option choices (format, theme, size, cut), consistent with the Share tab. For expandable sections, use `app/components/TrackDisclosure.tsx` with the Side B treatment: group numbered tracks in `.wr-tracks` or supply an icon for a standalone row. Keep the native disclosure, keyboard focus, and reduced-motion behavior.
10. **Naming and legal copy:** "GitHub Flashback" / `#GitHubFlashback` in all copy ("Flashback" where space is tight; report noun "Flashback", verb "flash back on"). Brand strings, author/company, notices, and asset paths live in `src/brand/brand.config.ts`. The footer reads "Made by James Montemagno", "© 2026 Refractored LLC", and "Built with GitHub Copilot", plus the unofficial and trademark notices.
11. **Writing style:** Use the Oxford (serial) comma in every English list of three or more items, including UI copy, accessibility labels, share text, help, and documentation. Write “commits, PRs, and reviews” or “profile, repository, or comparison,” but “commits and PRs.” Use `formatList()` from `src/stats/format.ts` for generated lists in prose. Keep copy short, specific, and friendly. Do not edit user content or machine-readable delimiters.
12. **Docs follow UI:** update the relevant docs or in-app help when behavior changes. Refresh the README screenshot if the view it shows changes; don't add more screenshots to the README.
