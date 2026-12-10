# Copilot instructions for GitHub Unwrapped

GitHub Unwrapped is a static React 19 + Vite SPA (deployed to GitHub Pages at base `/wrapped/`) that collects a user's or repository's GitHub year **in the browser**, computes stats, and renders a dashboard, canvas share cards and an MP4 video. A small Azure Functions app in `auth-broker/` handles GitHub App sign-in, public share snapshots and anonymous counters.

Keep `README.md` a short, public-facing introduction: a brief description, a link to the live app, one screenshot, and optional contribution or license links. Put setup, deployment, and feature details in the relevant docs, and keep privacy and accuracy notes in the app's disclosures and FAQs. See `docs/launch-checklist.md` for deployment and `docs/copilot-export.md` for AI usage exports.

## Commands

Node 20.19+, 22.12+ or 24 (CI uses 24).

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
E2E_BASE_URL=http://localhost:5173/wrapped/ npx playwright test e2e/repo.spec.ts  # reuse a running server
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, test, build, then `npx playwright test e2e/polish-smoke.spec.ts`.

Other QA scripts (need a running dev/preview server):
- `npm run test:golden` – pixel-diffs share cards against `e2e/__golden__`.
- `npm run test:video` (`e2e/qa-video.mjs`) – exports MP4s headlessly and validates with ffprobe (needs Edge + ffmpeg).
- `node e2e/readme-shots.mjs` – regenerates `docs/screenshots/*` from demo routes (with `npm run preview -- --port 5211`).
- `node harness/polish-assets.mjs featured` – regenerates the landing "Featured Unwrapped" WebP cards (dev server on :5210).

Auth broker (separate package): `cd auth-broker; npm test` (tsc + `node --test`), `npm start` (`func start`), deploy with `azd provision; azd deploy`.

## Architecture

Data flows one way: **collect → compute → present (DOM / canvas cards / video)**.

- `src/app/router.ts` – tiny hash router (`#/`, `#/u/<user>?year=`, `#/share/<user>`, `#/compare/<a>/<b>`, `#/repo/<owner>/<name>`, `#/copilot`, `#/demo?variant=`, `#/saved`). `App.tsx` lazy-loads every screen except `Landing`; keep heavy code (mediabunny, fflate, video, cards, share, Phase 2 chapters) behind `lazy()`/dynamic `import()` so the landing bundle stays small.
- `src/app/wrappedStore.ts` + `useWrapped.ts` – job store that de-dupes in-flight runs (StrictMode double effects + 60 req/h anon limit), fans out progress, aborts when the last subscriber leaves. `pipeline.ts` dynamically imports `data/collect.ts` and `stats/compute/index.ts`.
- `src/data/` – GitHub REST/GraphQL clients, `collectors/*`, rate-limit pacing, and the IndexedDB cache (`cache.ts`, db `github-wrapped`) with freshness rules in `freshness.ts`. Produces `CollectedData`.
- `src/stats/compute/` – **pure, synchronous** `computeStats(CollectedData, { now }) → WrappedStats`. Inject the clock via `now`; no I/O here.
- `src/render/` – canvas toolkit (text layout, themes, shapes, motion). `src/cards/` – card definitions registered in `cards/registry.ts` (`draw` is pure/sync; async prep happens in `renderCard`; `available(stats)` hides cards lacking data; `group: 'copilot'` keeps local-export cards out of the main ZIP). `src/video/` – scene painters (`timeline/scenes.ts`, pure functions of local time), cue-synced synthesized audio (`audio/`), and WebCodecs/mediabunny export (`export/`, MediaRecorder WebM fallback). Preview and export share the same scenes.
- Feature folders are self-contained: `compare/`, `repo/` (Repo Unwrapped has its own collector, stats, cards and videos), `copilotCli/` (local AI usage import; schema produced by `scripts/export-copilot-usage.mjs` and `prompts/export-agent-usage.md`), `offline/` (ZIP save/import), `share/` (public snapshot contract + publish jobs), `boost/` (token-only extras), `badge/`, `years/`, `easter/`.
- `src/auth/` – PKCE GitHub App sign-in via the broker; `VITE_GITHUB_APP_CLIENT_ID` and `VITE_AUTH_BROKER_URL` enable it. Vite's `htmlPlugin` injects a production CSP whose `connect-src` only allows `api.github.com` plus the broker origin — new network origins must be added there.
- `harness/` holds standalone dev pages used by screenshot/asset scripts, not app code.

## Key conventions

- **Privacy invariants (enforced by tests):** the Boost token lives only in memory (`boost/tokenStore.ts`), read just-in-time in `pipeline.ts`, scrubbed from errors, never persisted, logged or put in URLs. Token runs never touch the shared HTTP cache; Boost results are keyed by the token owner's login. Private contributions are off by default. Public share snapshots are allow-listed (`share/publicSnapshot.ts`, size-capped and mirrored by the broker). Copilot export data is aggregates-only.
- **Compatibility:** the product is "GitHub Unwrapped" / `#GitHubUnwrapped` and new downloads use `github-unwrapped-…` names, but **never rename** storage keys (`wrapped:v1:`, IndexedDB `github-wrapped`), schema/format IDs, the legacy `wrapped.json` import path, or deployment URLs. Bump `CACHE_VERSION` / schema versions instead of changing shapes silently.
- **Provenance:** Copilot and estimate numbers carry labels (`exact`, `sampled`, `detected`, `estimated`); lower bounds keep a `+` suffix and unknowns are never shown as zero.
- **Demo/offline paths:** every live feature has a no-network path (`#/demo?variant=heavy|light|no-copilot|boost`, `&demo=1` on compare/repo, `stats/sample.ts`, `data/__fixtures__`). Keep them working; e2e tests rely on them and on `e2e/qa-mock.mjs` network mocks.
- **Tests:** colocated `*.test.ts(x)` next to source, vitest with `globals: false` (import `describe/it/expect`). The vitest env blanks the sign-in env vars; auth tests opt in with `setAuthConfigForTests`. Primer `Hero` calls `matchMedia`, so screen tests stub it. `tokenStore` hooks return server snapshots under `renderToStaticMarkup`; tests needing a held token render with `createRoot` + `act`.
- **CSS:** one stylesheet per feature, classes prefixed by area (`wr-` app-wide, `rp-` repo, etc.). Imports use explicit `.ts`/`.tsx` extensions.

## Design guidelines (official — follow these for all UI work)

The site follows GitHub's official brand (Mona Sans, GitHub Green, Invertocat) via **Primer Brand**, signed off by Brand & Marketing Design.

1. **Primer Brand components** for buttons, forms, headings, heroes and sections (`Button`, `FormControl`, `TextInput`, `Heading`, `Hero`, `SectionIntro`, `Pillars`, …). Always import from `@primer/react-brand/esm` — the root entry ships no CSS and renders unstyled. No custom button CSS. Shared heroes for tools use `app/components/ToolHero.tsx`; shell is `SiteChrome.tsx` (`SubdomainNavBar` / `MinimalFooter`). Section-nav items stay `<button>`s, not `href` anchors (they'd fight the hash router).
2. **No hard-coded hex in site CSS.** Use Primer Brand tokens or the semantic variables in `src/index.css` (`--surface-*`, `--text-*`, `--border-*`, `--accent`, `--space-*`, `--fs-*`). Exceptions are only the palette definitions, the badge color that must match `badge/svg.ts`, and `::backdrop` fallbacks.
3. **Flat style:** no glows or decorative shadows; square corners (`--radius-sm/lg/xl` are `0`; only `--radius-md` small and `--radius-pill` exist).
4. **App'd campaign colors** (`--appd-*`, `appd` in `brand/colors.ts`) are for share artwork (cards, video) only; site UI uses Primer's semantic palette.
5. **Canvas colors come only from `src/brand/colors.ts`** — do not invent new colours. Themes in `render/themes.ts` are plain data. The **Pearl** theme is reserved for Copilot/AI content (Copilot cards force `themeOverride: 'pearl'`). Contrast is guarded by `brand/contrast.test.ts`.
6. **Dark color mode only** (`ThemeProvider colorMode="dark"` in `main.tsx`).
7. **Accessibility:** every new surface must pass axe at WCAG 2.2 AA (add it to `e2e/a11y-brand.spec.ts`) and respect `prefers-reduced-motion` (animations, count-ups, carousels, video autoplay). Playback is always user-initiated.
8. **SVG icons, no emoji** in UI controls (`app/components/icons.tsx`, `share/icons.tsx`). Copilot imagery is always the Copilot octicon (`brand/copilotMark.ts`): `CopilotIcon` in DOM, `drawMascot(env, 'pearl', …)` on canvas. The `monaDefault` mascot slot in `brand.config.ts` may be `null` and renderers must draw a fallback.
9. **Pill controls** for option choices (format, theme, size, cut), consistent with the Share tab.
10. **Naming:** "GitHub Unwrapped" / `#GitHubUnwrapped` in all copy; brand strings and asset paths live in `src/brand/brand.config.ts`.
11. **Docs follow UI:** update the relevant docs or in-app help when behavior changes. Refresh the README screenshot if the view it shows changes; don't add more screenshots to the README.
