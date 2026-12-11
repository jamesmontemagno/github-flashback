import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VideoTheater, { ProjectTheater } from "./VideoTheater.tsx";
import { sampleStats } from "../stats/sample.ts";
import { buildVideoProject } from "./timeline/index.ts";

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
vi.mock("./audio/index.ts", () => ({
  renderSoundtrack: vi.fn(async () => null),
  playSoundtrack: vi.fn(),
}));
const detectExportSupport = vi.fn(async () => ({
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

describe("video theater", () => {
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

  it.each(["profile", "repository", "shared"])("ends a %s video with only Go to stats and no sharing or downloads", async (kind) => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const onClose = vi.fn();
    await act(async () => root.render(
      kind === "repository"
        ? <ProjectTheater project={buildVideoProject(stats, { aspect: "landscape" })} year={2025} repo="octocat/Hello-World" onClose={onClose} />
        : <VideoTheater stats={stats} onClose={onClose} viewer={kind === "shared" ? { name: "Mona" } : undefined} />,
    ),
    );
    const play = host.querySelector<HTMLButtonElement>(".vt-play")!;
    await act(async () => play.click());
    const frame = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0];
    await act(async () => {
      for (let i = 1; i <= 25; i++) frame(i * 100);
      await vi.dynamicImportSettled();
    });
    const end = host.querySelector(".vt-overlay--end")!;
    expect(end).not.toBeNull();
    expect(host.textContent).not.toMatch(/share|download|publish|replay|flash back on my year/i);
    expect([...host.querySelectorAll("button")].map((button) => button.textContent?.trim())).toEqual(["Go to stats"]);
    expect(host.querySelector("a")).toBeNull();
    expect(detectExportSupport).not.toHaveBeenCalled();
    await act(async () => end.querySelector<HTMLButtonElement>("button")!.click());
    expect(onClose).toHaveBeenCalledOnce();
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
