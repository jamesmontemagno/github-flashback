import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { FormControl, Heading, Select } from "@primer/react-brand/esm";
import {
  PHONE_MEDIA_QUERY,
  useDocumentTitle,
  useMatchMedia,
} from "../hooks.ts";
import { routeHref, type Navigate } from "../router.ts";
import { UsernameForm } from "../components/UsernameForm.tsx";
import { isOwnProfile } from "../username.ts";
import { MoreStatsDialog, type SavedChoice } from "../components/MoreStatsDialog.tsx";
import { findSavedComparison, findSavedProfile, findSavedRepo, type SavedCopy } from "../savedCopy.ts";
import { getFastPref } from "../speedPref.ts";
import { compareRefreshKey, profileRefreshKey, repoRefreshKey, requestRefresh } from "../refreshIntent.ts";
import { FeaturedWraps } from "../components/FeaturedWraps.tsx";
import { FlashbackStats } from "../components/FlashbackStats.tsx";
import { ReportKindPicker } from "../components/ReportKindPicker.tsx";
import { TapeArtwork } from "../components/FlashbackTape.tsx";
import { Icon } from "../components/icons.tsx";
import { reportKinds, type ReportKind } from "../reportKinds.ts";
import { homeTitle } from "../../brand/site.ts";
import {
  getIncludePrivate,
  getTokenLogin,
  setIncludePrivate,
  useHasBoostToken,
  useIncludePrivate,
  useTokenLogin,
} from "../../boost/tokenStore.ts";
import {
  takeUnwrapRequest,
  useUnwrapRequestVersion,
} from "../unwrapRequest.ts";
import { getPublicBrokerUrl, isSignInEnabled } from "../../auth/config.ts";
import { SignInPanel } from "../../auth/SignIn.tsx";
import { LandingImport } from "../../copilotCli/LandingImport.tsx";
import { OpenProfileFile } from "../../profileFile/OpenProfileFile.tsx";
import { clearOpenedProfile } from "../../profileFile/openedStore.ts";
import { getCopilotCliState } from "../../copilotCli/store.ts";
import { currentYear, yearOptions } from "../years.ts";
import { CompareForm } from "../../compare/CompareForm.tsx";
import { RepoForm } from "../../repo/RepoForm.tsx";
import "../../boost/boost.css";
import "../../compare/compare.css";
import "../styles/landing.css";
import "../styles/motion.css";

const AiUsageStart = lazy(() => import("../../copilotCli/AiUsageStart.tsx").then((module) => ({ default: module.AiUsageStart })));
type WrapKind = ReportKind;

interface PendingWrapped {
  route: PendingRoute;
  missingCopilot: boolean;
  offerPrivate: boolean;
  importedYear: number | null;
  /** A usable copy saved in this browser, and whether to refresh it instead. */
  saved: SavedChoice | null;
}

type PendingRoute =
  | { name: "results"; username: string; year: number }
  | { name: "compare"; a: string; b: string; year: number }
  | { name: "repo"; owner: string; repo: string; year: number };

const refreshKeyFor = (route: PendingRoute): string =>
  route.name === "results"
    ? profileRefreshKey(route.username, route.year)
    : route.name === "compare"
      ? compareRefreshKey(route.a, route.b, route.year)
      : repoRefreshKey(route.owner, route.repo, route.year);

const savedChoice = (saved: SavedCopy | null): SavedChoice | null => (saved ? { ...saved, refresh: false } : null);

export function Landing({ navigate, initialKind = "profile", initialYear }: { navigate: Navigate; initialKind?: WrapKind; initialYear?: number }) {
  useDocumentTitle(homeTitle);
  const year = currentYear();
  const kindId = useId();
  const [kind, setKind] = useState<WrapKind>(initialKind);
  const [suggestedYear, setSuggestedYear] = useState<
    { year: number } | undefined
  >();
  // A remembered export brings its year back with it.
  const [rememberedYear] = useState(() => {
    const state = getCopilotCliState();
    return state.usage && state.source === "saved"
      ? state.usage.year
      : undefined;
  });
  const [selectedYear, setSelectedYear] = useState(initialYear ?? rememberedYear ?? year);
  const [pending, setPending] = useState<PendingWrapped | null>(null);
  const [copilotOpenRequest, setCopilotOpenRequest] = useState(0);
  const report = reportKinds[kind];
  const signIn = isSignInEnabled();
  const holding = useHasBoostToken();
  const login = useTokenLogin();
  const includePrivate = useIncludePrivate();
  const phone = useMatchMedia(PHONE_MEDIA_QUERY);
  const gated = kind !== "ai" && signIn && !holding;
  // Only the latest submit may open the pop-up or navigate once its saved-copy lookup settles.
  const lookup = useRef(0);
  const unwrap = async (username: string, selected: number) => {
    const seq = ++lookup.current;
    // A typed lookup always asks GitHub, even for the profile a data file opened.
    clearOpenedProfile();
    const ownAccount = isOwnProfile(username, getTokenLogin());
    const cli = ownAccount && !phone ? getCopilotCliState() : null;
    const importedYear = cli?.source === "file" || cli?.source === "saved" ? cli.usage?.year ?? null : null;
    const missingCopilot = cli !== null && importedYear !== selected;
    // Signed in and wrapping their own account without private data: ask once in the power-ups.
    const offerPrivate = ownAccount && !getIncludePrivate();
    const saved = await findSavedProfile(username, selected, ownAccount && getIncludePrivate(), getFastPref());
    if (seq !== lookup.current) return;
    const route = { name: "results", username, year: selected } as const;
    if (offerPrivate || missingCopilot || saved) {
      // The header can request your profile while a different report type is selected.
      setKind("profile");
      setPending({
        route,
        missingCopilot,
        offerPrivate,
        importedYear,
        saved: savedChoice(saved),
      });
    } else {
      navigate(route);
    }
  };
  /** Compare and Repo only ask when a saved copy would be shown. */
  const unwrapOther = async (route: Exclude<PendingRoute, { name: "results" }>) => {
    const seq = ++lookup.current;
    const saved = route.name === "compare"
      ? await findSavedComparison(route.a, route.b, route.year)
      : await findSavedRepo(route.owner, route.repo, route.year);
    if (seq !== lookup.current) return;
    if (saved) {
      setPending({ route, missingCopilot: false, offerPrivate: false, importedYear: null, saved: savedChoice(saved) });
    } else {
      navigate(route);
    }
  };
  // Turning private contributions on or off in the pop-up changes which saved copy the run would use.
  const privateRoute = pending?.offerPrivate && pending.route.name === "results" ? pending.route : null;
  const privateUser = privateRoute?.username ?? null;
  const privateYear = privateRoute?.year ?? null;
  useEffect(() => {
    if (privateUser === null || privateYear === null) return;
    let live = true;
    void findSavedProfile(privateUser, privateYear, includePrivate, getFastPref()).then((saved) => {
      if (!live) return;
      setPending((current) =>
        current && current.route.name === "results" && current.route.username === privateUser && current.route.year === privateYear
          ? { ...current, saved: saved ? { ...saved, refresh: current.saved?.refresh ?? false } : null }
          : current,
      );
    });
    return () => {
      live = false;
    };
  }, [privateUser, privateYear, includePrivate]);
  // The header's account link hands its click to this page so the same power-ups can be offered.
  const unwrapRequest = useUnwrapRequestVersion();
  const unwrapRef = useRef(unwrap);
  const yearRef = useRef(selectedYear);
  useEffect(() => {
    unwrapRef.current = unwrap;
    yearRef.current = selectedYear;
  });
  useEffect(() => {
    const username = takeUnwrapRequest();
    if (username) void unwrapRef.current(username, yearRef.current);
  }, [unwrapRequest]);
  return (
    <>
      <section className={`wr-hero wr-hero--lookup fb-kind-scope--${kind}`} aria-labelledby="hero-title">
        <div className="wr-container wr-hero__inner">
          <div className="wr-hero__copy">
            <div className="fb-sleeve">
              <Heading as="h1" size="1" id="hero-title" tabIndex={-1} className="wr-hero__heading">
                {report.heading[0]} <span>{report.heading[1]}</span>
              </Heading>
              <p className="wr-hero__lead">{report.lead}</p>
            </div>
            <div className="wr-start-panel">
              <div className="wr-start-panel__choice">
                <Heading as="h2" size="3" id={kindId} className="wr-start-panel__heading">1. Choose a Flashback</Heading>
                <ReportKindPicker value={kind} onChange={setKind} labelledBy={kindId} />
              </div>
              <div className="wr-start-panel__action" role="group" aria-labelledby={`${kindId}-action`}>
                <Heading as="h2" size="3" id={`${kindId}-action`} className="wr-start-panel__heading">
                  2. {gated ? "Sign in with GitHub" : report.actionHeading}
                </Heading>
                <div className="wr-lookup">
                  <div className="wr-lookup__selectors">
                    <FormControl id={`${kindId}-year`} fullWidth>
                      <FormControl.Label>Year</FormControl.Label>
                      <Select size="medium" fullWidth name="year" value={String(selectedYear)} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                        {[...new Set([selectedYear, ...yearOptions()])].map((item) => <Select.Option key={item} value={String(item)}>{item}</Select.Option>)}
                      </Select>
                    </FormControl>
                  </div>
                  {kind === "ai" && (
                    <p className="wr-start-panel__hint">No sign-in needed. Choose a year for the export instructions.</p>
                  )}
                  {gated ? (
                    <SignInPanel />
                  ) : kind === "profile" ? (
                    <UsernameForm
                      key={`${login ?? ""}:${unwrapRequest}`}
                      initialUsername={login ?? undefined}
                      privateFor={login}
                      ownProfileExtras={!phone && (
                        <LandingImport
                          year={selectedYear}
                          openRequest={copilotOpenRequest}
                          onYear={(y) => {
                            setSuggestedYear({ year: y });
                            setSelectedYear(y);
                          }}
                        />
                      )}
                      initialYear={initialYear ?? rememberedYear}
                      selectedYear={selectedYear}
                      suggestedYear={suggestedYear}
                      onYearChange={setSelectedYear}
                      actionExtras={
                        <OpenProfileFile
                          onOpen={({ stats }) => navigate({ name: "results", username: stats.username, year: stats.year })}
                        />
                      }
                      onSubmit={(username, selected) => void unwrap(username, selected)}
                    />
                  ) : kind === "compare" ? (
                    <CompareForm selectedYear={selectedYear} onSubmit={(a, b, selected) => void unwrapOther({ name: "compare", a, b, year: selected })} />
                  ) : kind === "repo" ? (
                    <RepoForm selectedYear={selectedYear}
                      onSubmit={(owner, repo, selected) => void unwrapOther({ name: "repo", owner, repo, year: selected })} />
                  ) : (
                    <Suspense fallback={<p role="status">Loading AI usage import…</p>}>
                      <AiUsageStart year={selectedYear} onUnwrap={(usageYear) => navigate({ name: "copilotReport", year: usageYear })} />
                    </Suspense>
                  )}
                </div>
              </div>
            </div>
            <div className="wr-hero__art">
              <TapeArtwork year={selectedYear} kind={kind} />
              <a className="fb-sleeve__sample" href={routeHref(report.sample(selectedYear))}>
                View sample <Icon name="arrow-right" size={17} />
              </a>
            </div>
          </div>
        </div>
      </section>
      {getPublicBrokerUrl() && <div className="wr-container wr-activity-lane"><FlashbackStats /></div>}
      <FeaturedWraps />
      {pending && (
        <MoreStatsDialog
          year={pending.route.year}
          missingCopilot={pending.missingCopilot}
          offerPrivate={pending.offerPrivate}
          includePrivate={includePrivate}
          onIncludePrivate={setIncludePrivate}
          saved={pending.saved}
          onSavedRefresh={(refresh) =>
            setPending((current) => (current?.saved ? { ...current, saved: { ...current.saved, refresh } } : current))
          }
          importedYear={pending.importedYear}
          onDismiss={() => setPending(null)}
          onContinue={() => {
            setPending(null);
            if (pending.saved?.refresh) requestRefresh(refreshKeyFor(pending.route));
            navigate(pending.route);
          }}
          onAdd={() => {
            setPending(null);
            setCopilotOpenRequest((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
