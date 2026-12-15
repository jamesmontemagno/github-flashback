import { Button } from '@primer/react-brand/esm'
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { buildShareText } from "../stats/copy.ts";
import type { WrappedStats } from "../stats/types.ts";
import { soundtrackInputFor, type ExportMeta, type VideoProject } from "./types.ts";
import { prepareSoundtrack } from "./audio/prepare.ts";
import { playSoundtrack } from "./audio/playback.ts";
import { theaterAspect } from "./theaterPrefs.ts";
import { buildVideoProject } from "./timeline/index.ts";
import { nextPlayhead, type AudioClock } from "./clock.ts";
import { Icon } from "../app/components/icons.tsx";
import { PreparingAudio } from "./PreparingAudio.tsx";
import { VideoEndShare } from "./VideoEndShare.tsx";
import { savedMessage } from "./saveVideo.ts";
import { exportPhaseLabel, useVideoSave, type VideoSave } from "./useVideoSave.ts";
import "./VideoTheater.css";

type Playback = AudioClock & { stop(): void; setMuted(m: boolean): void };

const POSTER_T = 2.2;
const LONG_EDGE = 1280;
/** Tapping back within this many seconds of a scene's start goes to the previous scene instead. */
const BACK_GRACE = 1.2;

/**
 * The finished report opens on its video, full screen. Playback waits for a click so the soundtrack can play
 * (browsers block autoplay with sound), and every state offers a way through to the stats. The end screen also
 * offers the video as a download and lets report viewers share their own stats.
 */
export default function VideoTheater({
  stats,
  onClose,
  viewer,
}: {
  stats: WrappedStats;
  onClose: () => void;
  /** Set on a public share page: the video belongs to `viewer.name`. */
  viewer?: { name: string };
}) {
  const aspect = useMemo(() => theaterAspect(), []);
  const project = useMemo(
    () => buildVideoProject(stats, { aspect, kind: "main" }),
    [stats, aspect],
  );
  const exportMeta = useMemo(() => ({ username: stats.username, year: stats.year }), [stats.username, stats.year]);
  return <ProjectTheater project={project} year={stats.year} viewer={viewer} exportMeta={exportMeta}
    shareText={viewer ? undefined : buildShareText(stats, "")} onClose={onClose} />;
}

export function ProjectTheater({ project, year, viewer, repo, exportMeta, shareText, onClose }: {
  project: VideoProject;
  year: number;
  viewer?: { name: string };
  repo?: string;
  /** Names the file when the video is downloaded from the end screen. */
  exportMeta: ExportMeta;
  shareText?: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const label = repo ? `${repo}'s ${year} Repo Flashback recap` : viewer ? `${viewer.name}'s ${year} GitHub Flashback video` : `Your ${year} GitHub Flashback video`;
  const [loadError, setLoadError] = useState(false);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<"start" | "playing" | "paused" | "ended">(
    "start",
  );
  const [time, setTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [audioStatus, setAudioStatus] = useState<{ project: VideoProject; state: "ready" | "unavailable" } | null>(null);
  const audioState = audioStatus?.project === project ? audioStatus.state : "loading";
  const tRef = useRef(0);
  const playingRef = useRef(false);
  const mutedRef = useRef(false);
  const lastRef = useRef(0);
  const playbackRef = useRef<Playback | null>(null);

  const draw = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      ctx.setTransform(
        canvas.width / project.size.width,
        0,
        0,
        canvas.height / project.size.height,
        0,
        0,
      );
      project.renderFrame(ctx, Math.min(Math.max(0, t), project.duration));
    },
    [project],
  );

  const stopAudio = useCallback(() => {
    playbackRef.current?.stop();
    playbackRef.current = null;
  }, []);

  const loadAudio = useCallback(() => {
    return prepareSoundtrack(soundtrackInputFor(project)).catch(() => null);
  }, [project]);

  const save = useVideoSave({ project, audio: loadAudio, meta: exportMeta, probe: phase === "ended" });

  useEffect(() => {
    let cancelled = false;
    void loadAudio().then((buffer) => {
      if (!cancelled && !playbackRef.current) setAudioStatus((current) => current?.project === project && current.state === "unavailable"
        ? current : { project, state: buffer ? "ready" : "unavailable" });
    });
    return () => { cancelled = true; };
  }, [loadAudio, project]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (canvas) {
      const k = Math.min(
        1,
        LONG_EDGE / Math.max(project.size.width, project.size.height),
      );
      canvas.width = Math.round(project.size.width * k);
      canvas.height = Math.round(project.size.height * k);
    }
    project.preload().then(
      () => {
        if (cancelled) return;
        setReady(true);
        draw(POSTER_T);
      },
      () => {
        if (cancelled) return;
        if (repo) setLoadError(true);
        else onClose();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [project, draw, onClose, repo]);

  useEffect(() => () => stopAudio(), [project, stopAudio]);

  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    const loop = (now: number) => {
      if (playingRef.current) {
        tRef.current = nextPlayhead(
          tRef.current,
          (now - lastRef.current) / 1000,
          playbackRef.current,
        );
        if (tRef.current >= project.duration) {
          tRef.current = project.duration;
          playingRef.current = false;
          stopAudio();
          setPhase("ended");
        }
        setTime(tRef.current);
        draw(tRef.current);
      }
      lastRef.current = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ready, project, draw, stopAudio]);

  const startAudio = useCallback(() => {
    stopAudio();
    try {
      setAudioStatus(null);
      const playback = playSoundtrack(loadAudio(), {
        offset: tRef.current,
        muted: mutedRef.current,
      });
      playbackRef.current = playback;
      void playback.ready.then(() => {
        if (playbackRef.current === playback) setAudioStatus({ project, state: "ready" });
      }).catch(() => {
        if (playbackRef.current !== playback) return;
        playbackRef.current = null;
        setAudioStatus({ project, state: "unavailable" });
      });
    } catch {
      setAudioStatus({ project, state: "unavailable" });
    }
  }, [loadAudio, stopAudio, project]);

  const play = useCallback(() => {
    if (!ready) return;
    if (tRef.current >= project.duration - 0.05) tRef.current = 0;
    playingRef.current = true;
    lastRef.current = performance.now();
    setPhase("playing");
    startAudio();
  }, [ready, project, startAudio]);

  /** Jumps to a time and keeps playing; jumping past the last scene lands on the end screen. */
  const seek = useCallback(
    (t: number) => {
      if (!ready) return;
      const next = Math.min(Math.max(0, t), project.duration);
      tRef.current = next;
      setTime(next);
      draw(next);
      if (next >= project.duration) {
        playingRef.current = false;
        stopAudio();
        setPhase("ended");
        return;
      }
      if (playingRef.current) {
        lastRef.current = performance.now();
        startAudio();
      } else {
        play();
      }
    },
    [ready, project, draw, stopAudio, startAudio, play],
  );

  const sceneIndexAt = useCallback(
    (t: number) => {
      const i = project.scenes.findIndex((sc) => t < sc.end);
      return i === -1 ? project.scenes.length - 1 : i;
    },
    [project],
  );

  const nextScene = useCallback(() => {
    const next = project.scenes[sceneIndexAt(tRef.current) + 1];
    seek(next ? next.start : project.duration);
  }, [project, sceneIndexAt, seek]);

  const prevScene = useCallback(() => {
    const last = project.scenes.at(-1);
    if (tRef.current >= project.duration && last) return seek(last.start);
    const t = tRef.current;
    const i = sceneIndexAt(t);
    const scene = project.scenes[i];
    if (!scene) return seek(0);
    seek(
      t - scene.start > BACK_GRACE || i === 0
        ? scene.start
        : project.scenes[i - 1].start,
    );
  }, [project, sceneIndexAt, seek]);

  const pause = useCallback(() => {
    playingRef.current = false;
    stopAudio();
    setPhase("paused");
  }, [stopAudio]);

  const close = useCallback(() => {
    playingRef.current = false;
    stopAudio();
    onClose();
  }, [stopAudio, onClose]);

  const toggleMute = () => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    playbackRef.current?.setMuted(mutedRef.current);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === " " && e.target instanceof Element && !e.target.closest("button, a")) {
      e.preventDefault();
      if (phase === "playing") pause();
      else play();
    } else if (e.key.toLowerCase() === "m") {
      toggleMute();
    } else if (
      e.key === "ArrowRight" &&
      phase !== "start" &&
      phase !== "ended"
    ) {
      e.preventDefault();
      nextScene();
    } else if (e.key === "ArrowLeft" && phase !== "start") {
      e.preventDefault();
      prevScene();
    }
  };

  const { width: w, height: h } = project.size;
  const scene = project.scenes[sceneIndexAt(time)];

  return (
    <dialog
      ref={dialogRef}
      className="vt"
      data-testid="video-theater"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={onKeyDown}
    >
      <div className="vt-top">
        <p className="vt-badge">
          Rendered locally in your browser
        </p>
        {phase !== "ended" && <Button variant="secondary" size="medium" type="button" className="vt-skip" onClick={close}>
          {repo ? "Skip to repo stats" : viewer ? "Close" : "Back to my stats"}
        </Button>}
      </div>

      <div className="vt-stage">
        <canvas
          ref={canvasRef}
          className="vt-canvas"
          style={{ aspectRatio: `${w} / ${h}` }}
          role="img"
          aria-label={scene ? `${label}, scene ${scene.alt ?? scene.title}` : label}
        />
        {!ready && (
          <div className="vt-overlay" role="status">
            {loadError ? "The recap could not load. Your repo stats are still available." : "Loading your story…"}
          </div>
        )}
        {ready && phase === "playing" && audioState === "loading" && <PreparingAudio />}
        {ready && phase === "start" && (
          <div className={`vt-overlay${repo ? " vt-overlay--repo-start" : ""}`}>
            <Button variant="primary" size="medium" type="button" className="vt-play" leadingVisual={<Icon name="play" />} onClick={play} autoFocus>
              {repo ? "Play recap" : viewer
                ? `Play ${viewer.name}'s ${year}`
                : `Play my ${year}`}
            </Button>
          </div>
        )}
        {phase === "ended" && (
          <div className="vt-overlay vt-overlay--end">
            <p className="vt-end-title">
              {repo ? project.scenes.at(-1)?.title : viewer
                ? `That was ${viewer.name}'s ${year}.`
                : `That was your ${year}.`}
            </p>
            <div className="vt-end-actions">
              <Button variant="primary" size="medium" type="button" className="vt-play"
                trailingVisual={<Icon name="arrow-right" />} onClick={close} autoFocus>
                Go to stats
              </Button>
              {(!save.support || save.canExport) && (
                <Button variant="secondary" size="medium" type="button" className="vt-btn"
                  leadingVisual={save.busy ? undefined : <Icon name="download" />}
                  onClick={save.busy ? save.cancel : save.start} disabled={!save.support}>
                  {save.busy ? "Cancel" : `Download ${save.formatLabel}`}
                </Button>
              )}
            </div>
            {shareText && <VideoEndShare text={shareText} />}
            <DownloadStatus save={save} />
          </div>
        )}
      </div>

      {phase !== "ended" && <div className="vt-controls">
        {audioState === "unavailable" && <span role="status">Audio unavailable</span>}
        <Button variant="secondary" size="medium"
          type="button"
          className="vt-btn"
          onClick={phase === "playing" ? pause : play}
          disabled={!ready}
        >
          {phase === "playing" ? "Pause" : "Play"}
        </Button>
        <Button variant="secondary" size="medium"
          type="button"
          className="vt-btn"
          onClick={toggleMute}
          aria-pressed={muted}
        >
          {muted ? "Unmute" : "Mute"}
        </Button>
        <input
          type="range"
          className="vt-progress"
          aria-label="Seek video"
          min={0}
          max={project.duration}
          step={0.1}
          value={time}
          onChange={(event) => seek(Number(event.target.value))}
          disabled={!ready}
        />
      </div>}
    </dialog>
  );
}

/** Progress while the video renders, then where it went (or why it did not). */
function DownloadStatus({ save }: { save: VideoSave }) {
  const pct = save.progress ? Math.round(save.progress.fraction * 100) : 0;
  if (save.busy && save.progress) {
    return (
      <>
        <div className="vt-save-progress" role="progressbar" aria-label="Export progress"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <p className="vt-end-note">{exportPhaseLabel[save.progress.phase]} {pct}%</p>
      </>
    );
  }
  if (save.error) return <p className="vt-end-note vt-end-note--error" role="alert">{save.error}</p>;
  if (save.saved && !save.busy) return <p className="vt-end-note" role="status">{savedMessage(save.saved)}</p>;
  return null;
}
