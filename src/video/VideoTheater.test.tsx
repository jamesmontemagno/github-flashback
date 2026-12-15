import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VideoTheater from "./VideoTheater.tsx";
import { sampleStats } from "../stats/sample.ts";
import RepoTheater from "../repo/RepoTheater.tsx";
import { demoRepoStats } from "../repo/demo.ts";
import { buildVideoProject } from "./timeline/index.ts";
import { prepareSoundtrack } from "./audio/prepare.ts";
import { playSoundtrack } from "./audio/playback.ts";
import { exportVideo } from "./export/index.ts";
import { holdStep, renderedVideo, stubDismissedSavePicker, stubLinkDownloads, stubSavePicker } from "./testSavePicker.ts";
import type { ExportOptions, ExportSupport } from "./types.ts";

const renderFrame = vi.fn();
vi.mock("./timeline/index.ts", () => ({
  buildVideoProject: vi.fn(() => ({
    aspect: "landscape",
    size: { width: 1920, height: 1080 },
    duration: 2,
    fps: 30,
    seed: 1,
    scenes: [
      { id: "intro", title: "Intro", start: 0, end: 1 },
      { id: "outro", title: "Outro", start: 1, end: 2 },
    ],
    cues: [],
    preload: async () => {},
    renderFrame,
  })),
}));
vi.mock("../repo/video.ts", () => ({
  buildRepoVideoProject: () => buildVideoProject(stats, { aspect: "landscape" }),
}));
vi.mock("./audio/prepare.ts", () => ({
  prepareSoundtrack: vi.fn(async () => null),
}));
vi.mock("./audio/playback.ts", () => ({
  playSoundtrack: vi.fn(),
}));
const detectExportSupport = vi.fn(async (): Promise<ExportSupport> => ({
  mp4: true,
  webm: false,
  preferred: "mp4",
}));
vi.mock("./export/index.ts", () => ({
  detectExportSupport: () => detectExportSupport(),
  exportVideo: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const stats = sampleStats();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  detectExportSupport.mockClear();
  vi.mocked(exportVideo).mockReset();
  vi.mocked(prepareSoundtrack).mockReset().mockRejectedValue(new Error("Audio unavailable"));
  vi.mocked(playSoundtrack).mockReset().mockImplementation((buffer) => ({
    stop: vi.fn(), setMuted: vi.fn(), currentTime: 0, running: false,
    ready: Promise.resolve(buffer).then((value) => { if (!value) throw new Error("Audio unavailable"); }),
    ended: new Promise(() => {}),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.documentElement.style.overflow = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim());
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;

async function playToTheEnd() {
  await act(async () => host.querySelector<HTMLButtonElement>(".vt-play")!.click());
  const frame = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0];
  await act(async () => {
    for (let i = 1; i <= 25; i++) frame(i * 100);
    await vi.dynamicImportSettled();
  });
}

/** Plays a profile video to its end screen and starts a download whose render never finishes by itself. */
async function startPendingDownload() {
  const picked = stubSavePicker();
  let options!: ExportOptions;
  vi.mocked(exportVideo).mockImplementation((given) => new Promise((_, reject) => {
    options = given;
    given.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
  await playToTheEnd();
  await vi.waitFor(() => expect(button("Download MP4").disabled).toBe(false));
  await act(async () => button("Download MP4").click());
  await vi.waitFor(() => expect(exportVideo).toHaveBeenCalledOnce());
  return { ...picked, options: () => options };
}

describe("video theater", () => {
  it("holds the opening frame during synthesis and cancels pending audio on close", async () => {
    let resolve!: (buffer: AudioBuffer) => void;
    const pending = new Promise<AudioBuffer>((done) => { resolve = done; });
    vi.mocked(prepareSoundtrack).mockReturnValue(pending);
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    expect(prepareSoundtrack).toHaveBeenCalledOnce();
    await act(async () => host.querySelector<HTMLButtonElement>(".vt-play")!.click());
    expect(playSoundtrack).toHaveBeenCalledWith(expect.any(Promise), { offset: 0, muted: false });
    const frame = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0];
    await act(async () => { for (let i = 1; i <= 60; i++) frame(i * 100); });
    expect(host.querySelector<HTMLInputElement>(".vt-progress")?.value).toBe("0");
    const playback = vi.mocked(playSoundtrack).mock.results[0].value;
    await act(async () => {
      [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Back to my stats"))!.click();
    });
    expect(playback.stop).toHaveBeenCalledOnce();
    await act(async () => resolve({} as AudioBuffer));
    expect(playSoundtrack).toHaveBeenCalledOnce();
  });

  it("opens full screen with the local badge, a play button, and a skip to the stats", async () => {
    const onClose = vi.fn();
    await act(async () =>
      root.render(<VideoTheater stats={stats} onClose={onClose} />),
    );
    await vi.waitFor(() => expect(host.textContent).toContain("Play my 2025"));
    expect(host.querySelector('[data-testid="video-theater"]')).not.toBeNull();
    const play = host.querySelector(".vt-play")!;
    expect(play.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(play.textContent).not.toContain("▶");
    expect(host.textContent).toContain("Rendered locally in your browser");
    expect(document.documentElement.style.overflow).toBe("hidden");

    const skip = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Back to my stats"),
    )!;
    await act(async () => skip.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores page scrolling when it closes", async () => {
    await act(async () =>
      root.render(<VideoTheater stats={stats} onClose={() => {}} />),
    );
    await act(async () => root.render(<div />));
    expect(document.documentElement.style.overflow).toBe("");
  });

  it.each(["profile", "repository", "shared"])("ends a %s video with download and stats actions, and only shares reports from the dashboard", async (kind) => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const onClose = vi.fn();
    await act(async () => root.render(
      kind === "repository"
        ? <RepoTheater stats={demoRepoStats(2024)} onClose={onClose} />
        : <VideoTheater stats={stats} onClose={onClose} viewer={kind === "shared" ? { name: "Mona" } : undefined} />,
    ),
    );
    expect(detectExportSupport).not.toHaveBeenCalled();
    expect(host.querySelector(".vt-share")).toBeNull();
    await playToTheEnd();
    const end = host.querySelector(".vt-overlay--end")!;
    expect(end).not.toBeNull();
    await vi.waitFor(() => expect(buttons()).toEqual(["Go to stats", "Download MP4"]));
    const links = [...end.querySelectorAll<HTMLAnchorElement>(".vt-share a")];
    if (kind === "shared") {
      expect(links).toHaveLength(0);
    } else {
      expect(links.map((link) => new URL(link.href).hostname)).toEqual([
        "x.com", "www.linkedin.com", "bsky.app", "www.threads.net",
      ]);
      const [x, linkedIn, ...textComposers] = links.map((link) => new URL(link.href).searchParams);
      const home = "https://githubflashback.com";
      const cta = `Get yours at ${home}`;
      const highlights = kind === "profile"
        ? /^My #GitHubFlashback 2025: .+ commits, .+ PRs, and my busiest day/
        : /^octocat\/Hello-World in 2024 \(sample data\): .+ commits, .+ merged PRs, and .+ contributors/;
      expect(x.get("url")).toBe(home);
      expect(x.get("text")).toMatch(highlights);
      expect(x.get("text")).toMatch(/Get yours at$/);
      expect(linkedIn.get("url")).toBe(home);
      expect(linkedIn.has("text")).toBe(false);
      for (const composer of textComposers) {
        const text = composer.get("text")!;
        expect(text).toMatch(highlights);
        expect(text.endsWith(cta)).toBe(true);
        expect(text.match(/https?:\/\/\S+/g)).toEqual([home]);
      }
    }
    expect(detectExportSupport).toHaveBeenCalledOnce();
    await act(async () => end.querySelector<HTMLButtonElement>("button")!.click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("copies the stats and homepage for LinkedIn, with feedback if copying fails", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Clipboard blocked"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    await playToTheEnd();
    const link = host.querySelector<HTMLAnchorElement>('a[aria-label^="Share on LinkedIn"]')!;
    link.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link.click());
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/commits.*Get yours at https:\/\/githubflashback\.com$/));
    expect(host.querySelector(".vt-share-status")?.textContent).toBe("Stats copied. Paste them into your LinkedIn post.");
    await act(async () => link.click());
    expect(host.querySelector(".vt-share-status")?.textContent).toBe("Could not copy the stats for LinkedIn.");
  });

  it("saves the video from the end screen: the Save dialog opens first, then the render goes into the chosen file", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const { picker, written } = stubSavePicker({ name: "my-year.mp4" });
    const result = renderedVideo();
    vi.mocked(exportVideo).mockResolvedValue(result);
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    await playToTheEnd();
    await vi.waitFor(() => expect(button("Download MP4").disabled).toBe(false));
    await act(async () => button("Download MP4").click());
    await vi.waitFor(() => expect(host.querySelector(".vt-end-note")?.textContent).toBe("Saved my-year.mp4."));
    expect(picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: "github-flashback-2025-octocat-landscape.mp4" }));
    expect(picker.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(exportVideo).mock.invocationCallOrder[0]);
    expect(written).toEqual([result.blob]);
  });

  it("shows the render's progress, and Cancel stops it and removes the empty file", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const { file, written, options } = await startPendingDownload();
    await act(async () => options().onProgress?.({ phase: "rendering", fraction: 0.4 }));
    expect(host.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("40");
    expect(host.querySelector(".vt-end-note")?.textContent).toBe("Rendering frames… 40%");
    expect(buttons()).toEqual(["Go to stats", "Cancel"]);
    await act(async () => button("Cancel").click());
    await vi.waitFor(() => expect(file.remove).toHaveBeenCalledOnce());
    expect(written).toEqual([]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(buttons()).toEqual(["Go to stats", "Download MP4"]);
  });

  it("stops rendering and removes the empty file when the video is closed mid-download", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const { file, written, options } = await startPendingDownload();
    await act(async () => root.render(<div />));
    expect(options().signal?.aborted).toBe(true);
    await vi.waitFor(() => expect(file.remove).toHaveBeenCalledOnce());
    expect(written).toEqual([]);
  });

  it("leaves the chosen file as it was when the video is closed while it is being written", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const picked = stubSavePicker({ existing: "last year" });
    const downloads = stubLinkDownloads();
    const { began, release } = holdStep(picked, "write");
    vi.mocked(exportVideo).mockResolvedValue(renderedVideo());
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    await playToTheEnd();
    await vi.waitFor(() => expect(button("Download MP4").disabled).toBe(false));
    await act(async () => button("Download MP4").click());
    await began;
    await act(async () => root.render(<div />));
    await act(async () => release());
    await vi.waitFor(() => expect(picked.writable.abort).toHaveBeenCalledOnce());
    expect(picked.writable.close).not.toHaveBeenCalled();
    expect(downloads).toEqual([]);
  });

  it("leaves the end screen alone when the Save dialog is dismissed", async () => {
    stubDismissedSavePicker(5000);
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    await playToTheEnd();
    await vi.waitFor(() => expect(button("Download MP4").disabled).toBe(false));
    await act(async () => button("Download MP4").click());
    expect(exportVideo).not.toHaveBeenCalled();
    expect(buttons()).toEqual(["Go to stats", "Download MP4"]);
    expect(host.querySelector(".vt-end-note")).toBeNull();
  });

  it("offers no download where the browser cannot export video", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    detectExportSupport.mockResolvedValueOnce({ mp4: false, webm: false, preferred: null, reason: "No encoder." });
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />));
    await playToTheEnd();
    await vi.waitFor(() => expect(buttons()).toEqual(["Go to stats"]));
  });

  it("uses the keyboard to seek between scenes and replays from the end", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    await act(async () =>
      root.render(<VideoTheater stats={stats} onClose={() => {}} />),
    );
    const button = (label: string) =>
      [...host.querySelectorAll("button")].find(
        (b) =>
          b.textContent?.includes(label) ||
          b.getAttribute("aria-label") === label,
      )!;
    await vi.waitFor(() => expect(button("Play my 2025")).toBeTruthy());
    await act(async () => button("Play my 2025").click());
    const progress = host.querySelector<HTMLInputElement>(".vt-progress")!;
    const press = async (key: string) => {
      await act(async () => {
        host.querySelector("dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      });
    };

    await press("ArrowRight");
    expect(progress.value).toBe("1");
    await press("ArrowRight");
    expect(host.textContent).toContain("That was your 2025.");

    await press("ArrowLeft");
    expect(host.querySelector<HTMLInputElement>(".vt-progress")?.value).toBe("1");
    expect(host.textContent).not.toContain("That was your 2025.");
  });
});
