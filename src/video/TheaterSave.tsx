import { Button } from '@primer/react-brand/esm'
import {
  useCallback,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import type { MouseEvent } from "react";
import type { WrappedStats } from "../stats/types.ts";
import type { VideoAspectId } from "../render/types.ts";
import type { ExportProgress, VideoProject } from "./types.ts";
import { Icon } from "../app/components/icons.tsx";
import { downloadBlob } from "../cards/export.ts";
import { buildShareText } from "../stats/copy.ts";
import { deepLinkFor } from "../share/link.ts";
import { NetworkGlyph } from "../share/icons.tsx";
import {
  MASTODON_STORAGE_KEY,
  buildNetworkIntent,
  networkIds,
  networks,
  normalizeInstance,
} from "../share/intents.ts";
import type { NetworkId } from "../share/intents.ts";
import { copyPlainText, detectCaps, nativeShare } from "../share/flow.ts";
import {
  canPublishSnapshot,
  prepareWrappedShare,
  warmPublicShare,
} from "../share/publicShareApi.ts";
import { startPublish, usePublishJob } from "../share/publishJobs.ts";
import { PublishProgress } from "../share/PublishProgress.tsx";
import { isPrivateInclusive } from "../share/publicSnapshot.ts";
import {
  getPrepared,
  getVersion,
  mainFlavor,
  setPrepared,
  subscribe,
  videoKey,
} from "../share/exportStore.ts";
import type { PreparedVideo } from "../share/exportStore.ts";

const fileOf = (v: PreparedVideo) =>
  new File([v.blob], v.fileName, { type: v.blob.type || "video/mp4" });

function savedInstance(): string | null {
  try {
    return normalizeInstance(
      window.localStorage.getItem(MASTODON_STORAGE_KEY) ?? "",
    );
  } catch {
    return null;
  }
}

/** Export only on Download; sharing a link never needs a video render. */
export default function TheaterSave({
  stats,
  project,
  aspect,
  audio,
}: {
  stats: WrappedStats;
  project: VideoProject;
  aspect: VideoAspectId;
  audio: () => Promise<AudioBuffer | null>;
}) {
  const key = videoKey(stats.username, stats.year, aspect, mainFlavor(stats));
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const prepared = getPrepared(key);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [instance] = useState(savedInstance);
  const shareId = useId();
  const [storedLink, setLink] = useState(() => deepLinkFor(stats));
  const [isStoredPublic, setIsPublic] = useState(false);
  const job = usePublishJob(stats.username, stats.year);
  const publishing = job?.status === "running";
  const jobUrl = job?.status === "done" ? job.url : null;
  const isPublic = isStoredPublic || jobUrl !== null;
  const link = jobUrl ?? storedLink;
  useEffect(() => {
    let active = true;
    void warmPublicShare(stats.username, stats.year).then(
      (state) => {
        if (active && state.url) {
          setLink(state.url);
          setIsPublic(true);
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [stats.username, stats.year]);
  const text = buildShareText(stats, link);
  const title = `My ${stats.year} GitHub Unwrapped`;
  const shownNetworks = networkIds.filter((n) => n !== "mastodon" || instance);

  const createPublicLink = async () => {
    setStatus("");
    const result = await startPublish(stats);
    setStatus(result.status === "done" ? "Your public link is live. Pick a platform to share it." : (result.error ?? ""));
  };

  const download = useCallback((v: PreparedVideo) => {
    downloadBlob(v.blob, v.fileName);
    setStatus("Downloaded. Find it in your downloads folder.");
  }, []);

  const shareNative = async () => {
    const file = prepared ? fileOf(prepared) : null;
    const files = file && detectCaps(file).fileShare ? [file] : undefined;
    try {
      const shareUrl = (await prepareWrappedShare(stats)) ?? link;
      setLink(shareUrl);
      if (shareUrl !== deepLinkFor(stats)) setIsPublic(true);
      const res = await nativeShare({
        files,
        text: buildShareText(stats, shareUrl),
        url: shareUrl,
        title,
      });
      if (res.status === "shared")
        setStatus(
          files
            ? "Shared. Thanks for spreading the word!"
            : "Shared your Unwrapped link. Download the video to attach it to a post.",
        );
      else if (res.status === "failed") setStatus(res.message);
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not prepare this share.",
      );
    }
  };

  const shareNetwork = async (n: NetworkId, popup: Window | null) => {
    try {
      const shareUrl = (await prepareWrappedShare(stats)) ?? link;
      setLink(shareUrl);
      const intent = buildNetworkIntent(n, {
        text: buildShareText(stats, shareUrl),
        url: shareUrl,
        instance: instance ?? undefined,
      });
      if (intent.href && popup) popup.location.href = intent.href;
    } catch (error) {
      popup?.close();
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not prepare this share.",
      );
    }
  };

  useEffect(() => {
    if (!generating) return;
    const ac = new AbortController();
    void (async () => {
      try {
        const exp = await import("./export/index.ts");
        const support = await exp.detectExportSupport();
        if (ac.signal.aborted) return;
        if (!support.mp4 && !support.webm) {
          setUnsupported(true);
          setStatus(
            "This browser cannot export video. You can still share your Unwrapped link.",
          );
          return;
        }
        setProgress({ phase: "preparing", fraction: 0 });
        const buf = await audio();
        await project.preload();
        if (ac.signal.aborted) return;
        const res = await exp.exportVideo({
          project,
          audio: buf,
          meta: { username: stats.username, year: stats.year },
          videoBitrate: project.size.width >= 1920 ? 6_000_000 : 4_500_000,
          onProgress: (p) => !ac.signal.aborted && setProgress(p),
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        const video: PreparedVideo = {
          blob: res.blob,
          fileName: res.fileName,
          aspect,
          source: "studio",
        };
        setPrepared(key, video);
        download(video);
      } catch {
        if (ac.signal.aborted) return;
        setFailed(true);
        setStatus(
          "We couldn’t make the video file in this browser. Your stats and cards still work.",
        );
      } finally {
        if (!ac.signal.aborted) {
          setProgress(null);
          setGenerating(false);
        }
      }
    })();
    return () => ac.abort();
  }, [
    generating,
    key,
    project,
    aspect,
    audio,
    stats.username,
    stats.year,
    download,
  ]);

  const pct = Math.round((progress?.fraction ?? 0) * 100);
  const onDownload = () => {
    if (generating) return;
    if (prepared) download(prepared);
    else {
      setStatus("");
      setFailed(false);
      setGenerating(true);
    }
  };

  return (
    <div className="vt-save" data-testid="theater-save">
      <div className="vt-save-actions">
        <Button variant="secondary" size="medium"
          type="button"
          className="vt-btn vt-btn--save"
          onClick={onDownload}
          disabled={generating || unsupported}
          aria-busy={generating}
        >
          <Icon name="download" size={18} />
          {generating
            ? "Preparing download…"
            : failed
              ? "Retry download"
              : "Download video"}
        </Button>
        <Button variant="secondary" size="medium"
          type="button"
          className="vt-btn vt-btn--save"
          onClick={() => setShowShare(!showShare)}
          aria-expanded={showShare}
          aria-controls={shareId}
        >
          <Icon name="share" size={18} />
          Share video
        </Button>
      </div>
      {showShare && (
        <div
          className="vt-share-options"
          id={shareId}
          role="group"
          aria-label="Share platforms"
        >
          {!isPublic && canPublishSnapshot(stats) && (
            <div className="vt-upsell" data-testid="theater-publish">
              <p className="vt-upsell-title">
                <Icon name="globe" size={18} /> Create your public link first
              </p>
              <p className="vt-upsell-copy">
                Every share below uses your link. Make it public so anyone can
                watch this video and see your highlights, no sign-in needed.
                Public activity only: private contributions and local Copilot
                imports stay out. Unpublish anytime.
              </p>
              <Button variant="primary" size="medium"
                type="button"
                className="vt-play vt-upsell-btn"
                onClick={() => void createPublicLink()}
                disabled={publishing}
                aria-busy={publishing}
              >
                {publishing
                  ? isPrivateInclusive(stats)
                    ? "Making a public-only copy…"
                    : "Publishing…"
                  : "Create public link"}
              </Button>
              {publishing && <PublishProgress className="vt-upsell-progress" />}
              {publishing && (
                <p className="vt-upsell-copy" data-testid="theater-publish-background">
                  You can close the video. Publishing keeps going, and its status shows in the Share section.
                </p>
              )}
            </div>
          )}
          <p className="vt-save-status">
            {isPublic
              ? "Your public link is ready. "
              : "Share your Unwrapped link below. "}
            To post the video, download it and attach the file.
          </p>
          <div className="vt-share-networks">
            {shownNetworks.map((n) => {
              const href = buildNetworkIntent(n, {
                text,
                url: link,
                instance: instance ?? undefined,
              }).href;
              if (!href) return null;
              return (
                <Button as="a" variant="secondary" size="medium"
                  key={n}
                  className="vt-btn vt-btn--save"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                    event.preventDefault();
                    const popup = window.open("about:blank", "_blank");
                    if (popup) popup.opener = null;
                    void shareNetwork(n, popup);
                  }}
                  aria-label={`Share on ${networks[n].label} (opens in a new tab)`}
                >
                  <NetworkGlyph id={n} size={18} /> {networks[n].label}
                </Button>
              );
            })}
          </div>
          <div className="vt-save-actions">
            <Button variant="secondary" size="medium"
              type="button"
              className="vt-btn"
              onClick={() => {
                void (async () => {
                  try {
                    const shareUrl = (await prepareWrappedShare(stats)) ?? link;
                    setLink(shareUrl);
                    const ok = await copyPlainText(shareUrl);
                    setStatus(
                      ok
                        ? "Link copied."
                        : "Could not copy the link. Pick a platform above instead.",
                    );
                  } catch (error) {
                    setStatus(
                      error instanceof Error
                        ? error.message
                        : "Could not prepare this share.",
                    );
                  }
                })();
              }}
            >
              Copy link
            </Button>
            {typeof navigator.share === "function" && (
              <Button variant="secondary" size="medium"
                type="button"
                className="vt-btn"
                onClick={() => void shareNative()}
              >
                More sharing options
              </Button>
            )}
          </div>
        </div>
      )}
      {generating && progress && (
        <div
          className="vt-save-progress"
          role="progressbar"
          aria-label="Preparing your video file"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <span style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      )}
      <p className="vt-save-status" role="status" aria-live="polite">
        {status || (generating ? `Making your video file · ${pct}%` : "")}
      </p>
    </div>
  );
}
