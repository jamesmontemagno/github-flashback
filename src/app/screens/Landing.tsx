import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { FormControl, Heading, Select } from "@primer/react-brand/esm";
import {
  PHONE_MEDIA_QUERY,
  useDocumentTitle,
  useMatchMedia,
} from "../hooks.ts";
import type { Navigate } from "../router.ts";
import { UsernameForm } from "../components/UsernameForm.tsx";
import { MoreStatsDialog } from "../components/MoreStatsDialog.tsx";
import {
  getBoostToken,
  getIncludePrivate,
  setIncludePrivate,
  useHasBoostToken,
  useIncludePrivate,
  useTokenLogin,
} from "../../boost/tokenStore.ts";
import {
  takeUnwrapRequest,
  useUnwrapRequestVersion,
} from "../unwrapRequest.ts";
import { isSignInEnabled } from "../../auth/config.ts";
import { SignInPanel } from "../../auth/SignIn.tsx";
import { LandingImport } from "../../copilotCli/LandingImport.tsx";
import { getCopilotCliState, useCopilotCliUsage } from "../../copilotCli/store.ts";
import { OpenSaved } from "../../offline/OpenSaved.tsx";
import { currentYear, yearOptions } from "../years.ts";
import { CompareForm } from "../../compare/CompareForm.tsx";
import { RepoForm } from "../../repo/RepoForm.tsx";
import "../../boost/boost.css";
import "../../compare/compare.css";
import "../styles/landing.css";

const CopilotCliSection = lazy(() => import("../../copilotCli/CopilotCliSection.tsx").then((module) => ({ default: module.CopilotCliSection })));
type WrapKind = "profile" | "compare" | "repo" | "ai";
const headings: Record<WrapKind, string> = {
  profile: "Your year, wrapped",
  compare: "Compare two developers",
  repo: "Wrap a public repository",
  ai: "Your Copilot usage, wrapped",
};

interface PendingWrapped {
  username: string;
  year: number;
  missingCopilot: boolean;
  offerPrivate: boolean;
  copilotOnDesktop: boolean;
  importedYear: number | null;
}

export function Landing({ navigate, initialKind = "profile", initialYear, initialHideBots = false }: { navigate: Navigate; initialKind?: WrapKind; initialYear?: number; initialHideBots?: boolean }) {
  useDocumentTitle("GitHub Wrapped");
  const year = currentYear();
  const cli = useCopilotCliUsage();
  const kindId = useId();
  const [kind, setKind] = useState<WrapKind>(initialKind);
  const [hideBots, setHideBots] = useState(initialHideBots);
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
  const heroRef = useRef<HTMLElement>(null);
  const signIn = isSignInEnabled();
  const holding = useHasBoostToken();
  const login = useTokenLogin();
  const includePrivate = useIncludePrivate();
  const phone = useMatchMedia(PHONE_MEDIA_QUERY);
  const gated = signIn && !holding;
  const unwrap = (username: string, selected: number) => {
    const cli = getCopilotCliState();
    const imported =
      cli.source === "file" || cli.source === "saved" ? cli.usage : null;
    const missingCopilot = imported?.year !== selected;
    const ownAccount =
      !!getBoostToken() && login?.toLowerCase() === username.toLowerCase();
    // Signed in and wrapping their own account without private data: ask once in the power-ups.
    const offerPrivate = ownAccount && !getIncludePrivate();
    // On phones AI usage is only a "do it on your desktop" note, so it never opens the popup by itself.
    if (offerPrivate || (missingCopilot && !phone)) {
      setPending({
        username,
        year: selected,
        missingCopilot,
        offerPrivate,
        copilotOnDesktop: phone,
        importedYear: imported?.year ?? null,
      });
    } else {
      navigate({ name: "results", username, year: selected });
    }
  };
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
    if (username) unwrapRef.current(username, yearRef.current);
  }, [unwrapRequest]);
  return (
    <>
      <section ref={heroRef} className="wr-hero wr-hero--lookup" aria-labelledby="hero-title">
        <div className="wr-container wr-hero__inner">
          <div className="wr-hero__copy">
            <Heading
              as="h1"
              size="1"
              id="hero-title"
              tabIndex={-1}
              className="wr-hero__heading"
            >
              {headings[kind]}
            </Heading>
            <div className="wr-lookup">
              <div className="wr-lookup__selectors">
              <FormControl id={kindId} fullWidth>
                <FormControl.Label>What do you want wrapped?</FormControl.Label>
                <Select fullWidth value={kind} onChange={(event) => {
                  const value = event.target.value;
                  if (value === "profile" || value === "compare" || value === "repo" || value === "ai") setKind(value);
                }}>
                  <Select.Option value="profile">Wrapped</Select.Option>
                  <Select.Option value="compare">Compare</Select.Option>
                  <Select.Option value="repo">Repo</Select.Option>
                  <Select.Option value="ai">AI usage</Select.Option>
                </Select>
              </FormControl>
              <FormControl id={`${kindId}-year`} fullWidth>
                <FormControl.Label>Year</FormControl.Label>
                <Select size="medium" fullWidth name="year" value={String(selectedYear)} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                  {[...new Set([selectedYear, ...yearOptions()])].map((item) => <Select.Option key={item} value={String(item)}>{item}</Select.Option>)}
                </Select>
              </FormControl>
              </div>
              {kind !== "ai" && gated ? (
                <SignInPanel compact />
              ) : kind === "profile" ? (
                <UsernameForm
                  key={login ?? "anon"}
                  initialUsername={login ?? undefined}
                  privateFor={login}
                  initialYear={initialYear ?? rememberedYear}
                  selectedYear={selectedYear}
                  suggestedYear={suggestedYear}
                  onYearChange={setSelectedYear}
                  onSubmit={unwrap}
                />
              ) : kind === "compare" ? (
                <CompareForm selectedYear={selectedYear} onSubmit={(a, b, selected) => navigate({ name: "compare", a, b, year: selected })} />
              ) : kind === "repo" ? (
                <RepoForm selectedYear={selectedYear} hideBots={hideBots} onHideBotsChange={setHideBots}
                  onSubmit={(owner, repo, selected) => navigate({ name: "repo", owner, repo, year: selected, hideBots })}
                  onDemo={(selected) => navigate({ name: "repo", year: selected, demo: true, hideBots })} />
              ) : (
                <>
                  <Suspense fallback={<p role="status">Loading AI usage import…</p>}>
                    <CopilotCliSection year={selectedYear} standalone embedded />
                  </Suspense>
                </>
              )}
            </div>
            {kind === "profile" && (copilotOpenRequest > 0 || cli.usage) && <div className="wr-hero__invite">
              <LandingImport
                year={selectedYear}
                openRequest={copilotOpenRequest}
                onYear={(y) => {
                  setSuggestedYear({ year: y });
                  setSelectedYear(y);
                }}
              />
            </div>}
            <div className="wr-hero__saved">
              <OpenSaved acceptDrop={false} onOpened={() => navigate({ name: "saved" })} />
            </div>
          </div>
        </div>
      </section>
      {pending && (
        <MoreStatsDialog
          year={pending.year}
          missingCopilot={pending.missingCopilot}
          offerPrivate={pending.offerPrivate}
          copilotOnDesktop={pending.copilotOnDesktop}
          includePrivate={includePrivate}
          onIncludePrivate={setIncludePrivate}
          importedYear={pending.importedYear}
          onDismiss={() => setPending(null)}
          onContinue={() => {
            setPending(null);
            navigate({
              name: "results",
              username: pending.username,
              year: pending.year,
            });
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
