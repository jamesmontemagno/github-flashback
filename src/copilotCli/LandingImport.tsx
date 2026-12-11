import { useEffect, useId, useRef, useState } from "react";
import type { DragEvent } from "react";
import { Heading, Button } from "@primer/react-brand/esm";
import { Icon } from "../app/components/icons.tsx";
import { TrackDisclosure } from "../app/components/TrackDisclosure.tsx";
import { formatInt, plural } from "../app/fmt.ts";
import { formatList } from "../stats/format.ts";
import { surfaceShares, usageBrand } from "./blend.ts";
import { ExportInstructions } from "./ExportInstructions.tsx";
import { COPILOT_EXPORT_FILE, useCopilotImport } from "./useCopilotImport.ts";
import { useCopilotCliUsage } from "./store.ts";
import { COPILOT_CLI_LIMITS } from "./types.ts";
import "./copilotCli.css";
import "./landingImport.css";

const hasFiles = (event: Event | DragEvent) =>
  Array.from(
    (event as globalThis.DragEvent).dataTransfer?.types ?? [],
  ).includes("Files");

function UploadIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 16V5M7.5 9.5 12 5l4.5 4.5" />
      <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </svg>
  );
}

interface LandingImportProps {
  /** The year the username form is showing; the how-to command uses it. */
  year: number;
  /** Called with the export's year once a file loads, so the form can follow it. */
  onYear?: (year: number) => void;
  openRequest?: number;
}

/**
 * The landing page's optional Copilot export: a quiet one-line invitation under the username form that opens a drop
 * zone. A loaded export is blended into the video, the cards, and the dashboard. It is read in this tab and never sent
 * anywhere; "Remember on this device" is the only way it outlives the tab.
 */
export function LandingImport({
  year,
  onYear,
  openRequest = 0,
}: LandingImportProps) {
  const panelId = `${useId()}-copilot-panel`;
  const cli = useCopilotCliUsage();
  const imp = useCopilotImport((usage) => onYear?.(usage.year));
  const [open, setOpen] = useState(false);
  // Rematching the owner's login while typing must not replay an earlier dialog request.
  const [dismissedRequest, setDismissedRequest] = useState(openRequest);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement | null>(null);
  const chooseFile = useRef<HTMLButtonElement | null>(null);
  const loaded =
    cli.usage && (cli.source === "file" || cli.source === "saved")
      ? cli.usage
      : null;
  const { acceptFile } = imp;

  useEffect(() => {
    if (openRequest !== dismissedRequest) chooseFile.current?.focus();
  }, [openRequest, dismissedRequest]);

  // A file dropped anywhere on the page is used instead of being opened by the browser.
  useEffect(() => {
    const over = (event: Event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.type === "dragenter") setDragging(true);
    };
    const leave = (event: Event) => {
      if ((event as globalThis.DragEvent).relatedTarget === null)
        setDragging(false);
    };
    const drop = (event: Event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      setOpen(true);
      void acceptFile(
        Array.from((event as globalThis.DragEvent).dataTransfer?.files ?? []),
      );
    };
    window.addEventListener("dragenter", over);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", over);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [acceptFile]);

  const shown = open || openRequest !== dismissedRequest || imp.errors.length > 0;
  const surfaces = loaded ? surfaceShares(loaded).map((s) => s.label) : [];
  const maxMb = COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024;

  return (
    <div
      className={`wr-copbar ${loaded ? "is-on" : ""} ${dragging ? "is-dragging" : ""}`}
      data-testid="landing-copilot"
    >
      <TrackDisclosure
        title={loaded ? `${usageBrand(loaded)} usage added` : "Add AI usage (optional)"}
        icon={loaded ? "check" : "sparkle"}
        open={shown}
        handleOpen={(next) => {
          setOpen(next);
          if (!next) setDismissedRequest(openRequest);
        }}
        panelId={panelId}
      >
        {loaded ? (
          <div className="wr-copbar__loaded">
            <p className="wr-cli-note">
              {formatInt(loaded.totals.turns)} {plural(loaded.totals.turns, "prompt")} in {loaded.year}
              {surfaces.length > 0 ? ` across ${formatList(surfaces)}` : ""}.
            </p>
            <p className="wr-cli-note">
              Blended into your {loaded.year} stats, video, and cards. Counts and
              totals only: no prompts, replies, or file names.
            </p>
            <div className="wr-copbar__actions">
              <label className="wr-cli-remember">
                <input
                  type="checkbox"
                  checked={cli.remembered}
                  onChange={(event) => imp.remember(event.target.checked)}
                />
                <span>Remember on this device</span>
              </label>
              <Button variant="secondary" size="medium"
                ref={chooseFile}
                type="button"
                className="wr-cli-btn--sm"
                onClick={() => picker.current?.click()}
              >
                Choose another file
              </Button>
              <Button variant="secondary" size="medium"
                type="button"
                className="wr-cli-btn--sm"
                onClick={imp.forget}
                data-testid="landing-copilot-remove"
              >
                Remove
              </Button>
            </div>
            <p className="wr-cli-note">
              {imp.rememberFailed
                ? "This browser would not save it, so it stays in memory only."
                : cli.remembered
                  ? "Saved in this browser only (just the totals). Remove deletes it."
                  : "Not saved anywhere. Closing or refreshing this tab forgets it."}
            </p>
          </div>
        ) : (
          <div className="wr-copbar__empty">
            <button
              ref={chooseFile}
              type="button"
              className={`wr-cli-drop ${dragging ? "is-over" : ""}`}
              onClick={() => picker.current?.click()}
              data-testid="landing-copilot-drop"
            >
              <UploadIcon />
              <span className="wr-cli-drop__title">
                Drop your usage files here
              </span>
              <span className="wr-cli-drop__sub">
                {COPILOT_EXPORT_FILE} or agent-usage.*.jsonl, or press to
                choose. Up to {maxMb} MB total, read in this tab only.
              </span>
            </button>
            <section
              className="wr-copbar__how"
              aria-labelledby={`${panelId}-how`}
            >
              <Heading
                as="h4"
                size="6"
                id={`${panelId}-how`}
                className="wr-copbar__how-title"
              >
                How do I make the file?
              </Heading>
              <ExportInstructions year={year} />
            </section>
          </div>
        )}

        {imp.errors.length > 0 && (
          <div className="wr-cli-errors" role="alert">
            <Icon name="info" size={18} />
            <div>
              <strong>That file didn’t work, so nothing was loaded.</strong>
              <ul>
                {imp.errors.map((message, i) => (
                  <li key={i}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </TrackDisclosure>

      <input
        ref={picker}
        type="file"
        accept=".json,.jsonl,application/json"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          setOpen(true);
          void imp.acceptFile(files);
        }}
      />
      <p className="wr-sr-only" role="status" aria-live="polite">
        {imp.status}
      </p>
    </div>
  );
}
