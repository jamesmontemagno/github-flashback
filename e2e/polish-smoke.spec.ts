import { expect, test } from "@playwright/test";
import { mockActivityCounts, showChapter } from "./qa-mock.mjs";

// Smoke tests for CI. Network is mocked: no request ever leaves the machine.
const user = {
  login: "monalisa",
  id: 1,
  avatar_url: "https://avatars.githubusercontent.com/u/1",
  html_url: "https://github.com/monalisa",
  type: "User",
  name: "Mona Lisa",
  created_at: "2011-01-25T18:44:36Z",
  public_repos: 1,
  followers: 1,
  following: 1,
};

test.beforeEach(async ({ page }) => {
  await mockActivityCounts(page);
  await page.route("https://avatars.githubusercontent.com/**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>',
    }),
  );
});

test.describe("crawlable homepage", () => {
  test.use({ javaScriptEnabled: false });

  test("serves an introduction and consistent discovery metadata without JavaScript", async ({ page, request }) => {
    await page.goto("./");
    const title = "GitHub Flashback | Your GitHub Year in Review";
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1, name: /GitHub Year in Review/ })).toBeVisible();
    await expect(page.getByText(/independent, unofficial project/)).toBeVisible();
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description).toContain("GitHub year in review");
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);

    const canonical = (await page.locator('link[rel="canonical"]').getAttribute("href"))!;
    expect(new URL(canonical).hash).toBe("");
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", canonical);
    expect(JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)).toMatchObject({
      "@type": "WebSite",
      name: "GitHub Flashback",
      url: canonical,
    });

    const robots = await request.get("./robots.txt");
    expect(robots.ok()).toBe(true);
    expect(await robots.text()).toContain(`Sitemap: ${new URL("sitemap.xml", canonical).href}\n`);
    const sitemap = await request.get("./sitemap.xml");
    expect(sitemap.ok()).toBe(true);
    const urls = await page.evaluate((xml) => {
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      return [...doc.getElementsByTagNameNS("http://www.sitemaps.org/schemas/sitemap/0.9", "loc")].map((loc) => loc.textContent);
    }, await sitemap.text());
    expect(urls).toEqual([canonical]);
  });
});

test("landing offers all report types from one form", async ({ page }) => {
  await page.goto("./#/");
  await expect(page.getByRole("heading", { level: 1, name: "Your year on rewind." })).toBeVisible();
  await expect(page).toHaveTitle("GitHub Flashback | Your GitHub Year in Review");
  await expect(page.getByTestId("open-saved")).toHaveCount(0);
  const kinds = page.getByRole("radiogroup", { name: "1. Choose a Flashback" });
  await expect(kinds.getByRole("radio")).toHaveText([
    /Developer profile/,
    /Head to head/,
    /Repository/,
    /AI usage/,
  ]);
  await kinds.getByRole("radio", { name: "Head to head" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Two devs. One tape." })).toBeVisible();
  await kinds.getByRole("radio", { name: "Repository" }).click();
  await expect(page.getByRole("heading", { name: "Your repo on replay." })).toBeVisible();
  await kinds.getByRole("radio", { name: "AI usage" }).click();
  await expect(page.getByRole("heading", { name: "AI usage on rewind." })).toBeVisible();
});

test("the desktop cassette stays in place when the year, report, or form height changes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  const tape = page.locator(".wr-hero .fb-tape");
  await tape.evaluate(async (element) => {
    await document.fonts.ready;
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const tapeTop = () => tape.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const initial = await tapeTop();
  const [year] = await page.getByRole("combobox", { name: "Year", exact: true }).selectOption({ index: 1 });
  await expect(tape.locator(".fb-tape__year")).toHaveText(year);
  expect(await tapeTop()).toBeCloseTo(initial, 0);

  await expect(page.getByTestId("landing-copilot")).toHaveCount(0);
  await page.getByRole("radio", { name: "AI usage" }).click();
  await expect(page.getByRole("button", { name: "Choose usage files" })).toBeVisible();
  expect(await tapeTop()).toBeCloseTo(initial, 0);

  const panel = page.locator(".wr-start-panel");
  const collapsedHeight = (await panel.boundingBox())!.height;
  await page.getByRole("heading", { name: "Export your usage" }).click();
  await expect(page.getByRole("combobox", { name: "Export method" })).toBeVisible();
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(collapsedHeight);
  expect(await tapeTop()).toBeCloseTo(initial, 0);
});

test("desktop lookup fields line up with the year above a full-width action", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("./");
  const year = page.getByRole("combobox", { name: "Year", exact: true });
  const form = page.locator(".wr-lookup form");
  for (const name of ["Developer profile", "Head to head", "Repository"]) {
    await page.getByRole("radio", { name }).click();
    await year.click({ trial: true });
    const selector = (await year.boundingBox())!;
    const fields = form.getByRole("textbox");
    await expect(fields).toHaveCount(name === "Head to head" ? 2 : 1);
    for (const field of await fields.all()) {
      const box = (await field.boundingBox())!;
      expect(box.y).toBeCloseTo(selector.y, 0);
      expect(box.width).toBeGreaterThan(selector.width);
    }
    const action = (await form.locator('button[type="submit"]').boundingBox())!;
    expect(action.y).toBeGreaterThan(selector.y + selector.height);
    const formBox = (await form.boundingBox())!;
    const folder = form.getByRole("button", { name: "Open a saved Flashback data file" });
    if (name === "Developer profile") {
      // The data-file folder shares the action row, so together they span the form.
      const extra = (await folder.boundingBox())!;
      expect(action.x).toBeCloseTo(formBox.x, 0);
      expect(extra.x + extra.width).toBeCloseTo(formBox.x + formBox.width, 0);
      expect(extra.x).toBeGreaterThan(action.x + action.width);
      expect(extra.y + extra.height / 2).toBeCloseTo(action.y + action.height / 2, 0);
    } else {
      await expect(folder).toHaveCount(0);
      expect(action.width).toBeCloseTo(formBox.width, 0);
    }
  }
});

test("the Repository picker keeps its branch nodes round at different card widths", async ({ page }) => {
  await page.goto("./");
  const nodes = page.getByRole("radio", { name: "Repository" }).locator(".fb-kind__art circle");
  await expect(nodes.first()).toBeVisible();
  for (const width of [1440, 950, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const sizes = await nodes.evaluateAll((circles) => circles.map((circle) => circle.getBoundingClientRect()));
    for (const size of sizes) expect(size.width).toBeCloseTo(size.height, 1);
  }
});

test("report type blocks list their stats and are keyboard operable", async ({ page }) => {
  await page.goto("./#/");
  const kinds = page.getByRole("radiogroup", { name: "1. Choose a Flashback" });
  const profile = kinds.getByRole("radio", { name: "Developer profile" });
  await expect(profile).toHaveAttribute("aria-checked", "true");
  await expect(profile).toHaveAccessibleDescription(/Commits/);
  await profile.focus();
  await page.keyboard.press("ArrowRight");
  const compare = kinds.getByRole("radio", { name: "Head to head" });
  await expect(compare).toBeFocused();
  await expect(compare).toHaveAttribute("aria-checked", "true");
  await expect(profile).toHaveAttribute("aria-checked", "false");
});

test("header and footer say this is an unofficial project made by James Montemagno", async ({ page }) => {
  await page.goto("./#/");
  await expect(page.locator(".wr-header .wr-unofficial")).toHaveText(/Unofficial/);
  const footer = page.locator("footer.wr-footer__bar");
  for (const area of [page.getByRole("banner"), footer]) {
    await expect(area.getByRole("link", { name: "View on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/jamesmontemagno/github-flashback",
    );
  }
  await expect(footer.getByRole("link", { name: "James Montemagno" })).toHaveAttribute(
    "href",
    "https://github.com/jamesmontemagno",
  );
  await expect(footer).toContainText("© 2026 Refractored LLC");
  await expect(footer).toContainText("Built with GitHub Copilot");
  await expect(footer).toContainText(/not affiliated with, endorsed by, or sponsored by GitHub/i);
  const promise = page.getByRole("banner").getByText("No Ads. No Tracking. Just Stats", { exact: true });
  await expect(promise).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(promise).toBeHidden();
});

test("the landing preload serves Geist and the primary action uses the site type", async ({ page }) => {
  const fontResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/Geist-Variable.woff2"),
  );
  await page.goto("./");
  const preload = page.locator('link[rel="preload"][as="font"]');
  await expect(preload).toHaveAttribute("href", new URL("fonts/Geist-Variable.woff2", page.url()).pathname);
  expect((await fontResponse).headers()["content-type"]).toContain("font/woff2");
  expect(await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((face) => face.family === "Geist" && face.status === "loaded");
  })).toBe(true);

  const action = page.getByRole("button", { name: "Start my flashback" });
  await expect(action).toHaveCount(1);
  const style = await action.evaluate((button) => {
    const { backgroundColor, borderRadius, fontFamily } = getComputedStyle(button);
    return { backgroundColor, borderRadius, fontFamily };
  });
  expect(style.fontFamily).toContain("Geist");
  expect(parseFloat(style.borderRadius)).toBeGreaterThan(0);
});

test("the initial Tab reaches the skip link before the form", async ({ page }) => {
  await page.goto("./#/");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page).toHaveURL(/#\/$/);
});

test("share-card preview preserves the image ratio across viewport sizes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./#/demo");
  await showChapter(page, "Share");
  const gallery = page.getByRole("region", { name: "Shareable image cards" });
  const canvas = gallery.locator("canvas.cg-canvas");
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  const measure = () =>
    canvas.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return {
        pixelRatio: element.width / element.height,
        displayRatio: bounds.width / bounds.height,
        withinViewport: bounds.left >= -1 && bounds.right <= window.innerWidth + 1,
      };
    });
  const desktop = await measure();
  expect(desktop.pixelRatio).toBeGreaterThan(1);
  expect(desktop.displayRatio).toBeCloseTo(desktop.pixelRatio, 2);
  expect(desktop.withinViewport).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await measure();
  expect(mobile.displayRatio).toBeCloseTo(mobile.pixelRatio, 2);
  expect(mobile.withinViewport).toBe(true);
});

test("about sub-routes are linkable", async ({ page }) => {
  await page.goto("./#/about/privacy");
  const privacy = page.locator("#wrapped-data-details");
  await expect(page).toHaveTitle("GitHub Flashback | Your GitHub Year in Review");
  await expect(privacy).toHaveJSProperty("open", true);
  await expect(privacy.getByRole("button", { name: "Clear cached data" })).toBeVisible();
});

test("invalid username shows inline validation", async ({ page }) => {
  await page.goto("./");
  const username = page.getByRole("textbox", { name: "GitHub username" });
  const validation = page.locator(".wr-form__error");
  await expect(validation).toHaveAttribute("role", "status");
  await expect(validation).toHaveAttribute("aria-live", "polite");
  expect(
    await validation.evaluate((element) => getComputedStyle(element).display),
  ).not.toBe("none");
  await username.fill("not a user!!");
  await page
    .getByRole("button", { name: /start my flashback/i })
    .first()
    .click();
  await expect(validation).toContainText(
    "Usernames can only contain letters, numbers, and single hyphens.",
  );
  await expect(username).toBeFocused();
  await expect(username).toHaveAttribute(
    "aria-describedby",
    (await validation.getAttribute("id")) as string,
  );
});

test("the entry forms reflow with text spacing on a narrow screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await page.addStyleTag({
    content:
      "* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }",
  });
  const kinds = page.getByRole("radiogroup", { name: "1. Choose a Flashback" });
  for (const option of ["Developer profile", "Head to head", "Repository", "AI usage"]) {
    await kinds.getByRole("radio", { name: option }).click();
    const overflow = await page.locator(".wr-hero__copy").evaluate((copy) => {
      const elements = copy.querySelectorAll(".wr-hero__heading, form, input:not([type=file]), select, button");
      return [...elements]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.left < -1 || box.right > window.innerWidth + 1 || element.scrollWidth > element.clientWidth + 1;
        })
        .map((element) => element.className || element.tagName);
    });
    expect(overflow).toEqual([]);
  }
});

test("long-running hero decoration is limited to pausable report artwork", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./");
  const longAnimations = () => page
    .locator(".wr-hero")
    .evaluate((hero) =>
      hero
        .getAnimations({ subtree: true })
        .filter((animation) => {
          const timing = animation.effect!.getComputedTiming();
          return timing.iterations === Infinity || timing.endTime > 5000;
        })
        .map((animation) => {
          const timing = animation.effect!.getComputedTiming();
          const target = (animation.effect as KeyframeEffect).target;
          return {
            iterations: timing.iterations,
            reportArtwork: target instanceof Element && !!target.closest(".fb-kind-picker .fb-kind__art"),
            running: animation.playState === "running",
          };
        }),
    );
  const runningArtworkCount = async () =>
    (await longAnimations()).filter(
      (animation) => animation.running && animation.reportArtwork && animation.iterations === Infinity,
    ).length;
  const uncontrolled = async () =>
    (await longAnimations()).filter(
      (animation) => !animation.reportArtwork || animation.iterations !== Infinity,
    );
  await expect.poll(runningArtworkCount).toBeGreaterThan(0);
  expect(await uncontrolled()).toEqual([]);

  const picker = page.locator(".fb-kind-picker");
  await picker.getByRole("button", { name: "Pause animations" }).click();
  await expect.poll(runningArtworkCount).toBe(0);
  expect(await uncontrolled()).toEqual([]);
  await picker.getByRole("button", { name: "Play animations" }).click();
  await expect.poll(runningArtworkCount).toBeGreaterThan(0);
  expect(await uncontrolled()).toEqual([]);
});

test("reduced motion drops the cold open and every tape effect", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await expect(page.getByRole("radiogroup", { name: "1. Choose a Flashback" })).toBeVisible();
  const running = await page.evaluate(
    () => document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().endTime) > 50).length,
  );
  expect(running).toBe(0);
});

test("loading shows a decorative rewind counter next to the real progress bar", async ({ page }) => {
  await page.route("https://api.github.com/**", () => {});
  await page.route("https://github.com/*.png*", (route) => route.abort());
  await page.goto("./#/u/monalisa?year=2025");
  const counter = page.getByTestId("rewind-counter");
  await expect(counter).toBeVisible();
  await expect(counter).toHaveAttribute("aria-hidden", "true");
  await expect(counter).toContainText("REW");
  await expect(page.getByRole("progressbar", { name: "Loading progress" })).toBeVisible();
});

test("the featured lane is a film strip with a Pause control", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./");
  const lane = page.getByTestId("featured-wraps");
  await lane.scrollIntoViewIfNeeded();
  await expect(lane.locator(".wr-featured__set").first()).toBeVisible();
  const holes = await lane
    .locator(".wr-featured__set")
    .first()
    .evaluate((set) => getComputedStyle(set, "::before").backgroundImage);
  expect(holes).toContain("repeating-linear-gradient");
  await expect(lane.getByRole("button", { name: /Pause/ })).toBeVisible();
});

test("hero and results titles scale and wrap at 200% text size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const hero = page.locator("#hero-title");
  const before = await hero.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  );
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const after = await hero.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  );
  expect(after).toBeGreaterThanOrEqual(before * 2);
  const textFits = (element: Element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].every(
      (rect) => rect.left >= -1 && rect.right <= window.innerWidth + 1,
    );
  };
  expect(await hero.evaluate(textFits)).toBe(true);
  await page.goto("./#/demo");
  expect(await page.locator(".wr-dash-title").evaluate(textFits)).toBe(true);
});

test("short-viewport chapter navigation stays keyboard accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/demo");
  const nav = page.getByRole("navigation", { name: "Your Flashback chapters" });
  const activity = nav.getByRole("button", { name: "Show Activity chapter" });
  await activity.click();
  await expect(activity).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("group", { name: "Activity", exact: true })).toBeInViewport();
  await expect(page.locator("#section-calendar")).toBeAttached();

  const work = nav.getByRole("button", { name: "Show Work chapter" });
  await activity.press("ArrowRight");
  await expect(work).toBeFocused();
  await expect(work).toHaveAttribute("aria-current", "step");

  const share = nav.getByRole("button", { name: "Show Share chapter" });
  await work.press("End");
  await expect(share).toBeFocused();
  await expect(share).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#section-cards")).toBeAttached();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});

test("tapping a chapter tab jumps to the top of that chapter", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto("./#/demo");
  const nav = page.getByRole("navigation", { name: "Your Flashback chapters" });
  const chapter = page.getByRole("group", { name: "AI", exact: true });
  await expect(chapter).toBeAttached();
  const gapUnderBar = () => chapter.evaluate((element) => {
      const bar = document.querySelector(".wr-chapter-progress")!.getBoundingClientRect();
      return element.getBoundingClientRect().top - bar.bottom;
    });

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await nav.getByRole("button", { name: "Show AI chapter" }).click();
  await expect.poll(async () => Math.abs(await gapUnderBar())).toBeLessThanOrEqual(1);
  await expect(chapter).toBeInViewport();
  await expect(chapter).toBeFocused();

  await page.evaluate(() => window.scrollBy(0, 600));
  expect(await gapUnderBar()).toBeLessThan(-200);
  await nav.getByRole("button", { name: "Show AI chapter" }).click();
  await expect.poll(async () => Math.abs(await gapUnderBar())).toBeLessThanOrEqual(1);

  await page.evaluate(() => window.scrollTo(0, 0));
  await nav.getByRole("button", { name: "Show Work chapter" }).click();
  await expect(page.getByRole("group", { name: "Work", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(page).toHaveURL(/#\/demo$/);
});

for (const [kind, path, navLabel, labels] of [
  ["profile", "./#/demo", "Your Flashback chapters", ["Overview", "Activity", "Work", "AI", "Persona", "Video", "Share"]],
  ["repository", "./#/repo/octocat/Hello-World?year=2024&demo=1", "Repository Flashback chapters", ["Overview", "Timeline", "Contributors", "Releases", "Video", "Share"]],
  ["AI usage", "./#/copilot/report?year=2025&demo=1", "AI usage Flashback chapters", ["Overview", "Rhythm", "Models", "Teamwork", "Persona"]],
] as const) {
  test(`${kind} report scrolls through every chapter with a sticky, synchronized bar`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    const nav = page.getByRole("navigation", { name: navLabel });
    const reportChapter = (label: string) => page.locator(".wr-story__chapter").and(page.getByRole("group", { name: label, exact: true }));
    for (const label of labels) {
      await expect(reportChapter(label)).toBeAttached();
    }
    if (kind === "profile") {
      await expect(page.getByTestId("video-panel")).toHaveCount(0);
      await expect(page.getByTestId("cards-gallery")).toHaveCount(0);
    }
    // Reading with the keyboard must not lose focus when the highlighted chapter changes.
    await page.locator("main").focus();
    for (const label of [...labels, ...[...labels].reverse()]) {
      const chapter = reportChapter(label);
      await chapter.evaluate((element) => {
        const bar = document.querySelector(".wr-chapter-progress")!;
        const pinnedBottom = parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height;
        window.scrollBy({ top: element.getBoundingClientRect().top - pinnedBottom + 1, behavior: "instant" });
      });
      const selected = nav.getByRole("button", { name: `Show ${label} chapter` });
      await expect(selected).toHaveAttribute("aria-current", "step");
      await expect(page.locator("main")).toBeFocused();
      expect(await nav.evaluate((bar) => Math.abs(bar.getBoundingClientRect().top - document.querySelector(".wr-header")!.getBoundingClientRect().bottom))).toBeLessThanOrEqual(1);
      expect(await selected.evaluate((button) => {
        const { left, right } = button.getBoundingClientRect();
        return left >= -1 && right <= window.innerWidth + 1;
      })).toBe(true);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const last = nav.getByRole("button", { name: `Show ${labels.at(-1)} chapter` });
    await last.click();
    await page.setViewportSize({ width: 320, height: 780 });
    await expect.poll(() => last.evaluate((button) => {
      const { left, right } = button.getBoundingClientRect();
      return left >= -1 && right <= window.innerWidth + 1;
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

test("jumping between chapters keeps expanded report details", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/demo");
  await showChapter(page, "Activity");
  const years = page.locator("#section-years details").first();
  await years.locator("summary").click();
  await expect(years).toHaveAttribute("open", "");
  await showChapter(page, "Work");
  await showChapter(page, "Activity");
  await expect(years).toHaveAttribute("open", "");
});

test("summary tiles remain readable at a narrow viewport with enlarged text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 768 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/demo");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const tiles = page.locator(".wr-tiles--summary .wr-tile");
  await expect(tiles).toHaveCount(4);
  for (const tile of await tiles.all()) {
    const overflow = await tile.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const labels = element.querySelectorAll(
        ".wr-tile__label, .wr-tile__value, .wr-tile__sub",
      );
      return [...labels].flatMap((label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return [...range.getClientRects()]
          .filter((rect) => rect.left < bounds.left - 1 || rect.right > bounds.right + 1)
          .map((rect) => ({
            text: label.textContent,
            left: rect.left,
            right: rect.right,
            tileLeft: bounds.left,
            tileRight: bounds.right,
          }));
      });
    });
    expect(overflow, JSON.stringify(overflow)).toEqual([]);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});

test("summary tile text and provenance retain contrast and forced-color focus", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/demo");
  const panels = page.locator(".wr-tiles--summary .wr-tile");
  await expect(panels).toHaveCount(4);
  const ratio = (a: string, b: string) => {
    const luminance = (color: string) =>
      color
        .match(/[\d.]+/g)!
        .slice(0, 3)
        .map(Number)
        .map((channel) => channel / 255)
        .map((channel) =>
          channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4,
        )
        .reduce(
          (sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i]!,
          0,
        );
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light! + 0.05) / (dark! + 0.05);
  };
  const colors = await panels.evaluateAll((elements) =>
    elements.map((panel) => {
      const background = getComputedStyle(panel).backgroundColor;
      const text = [
        ...panel.querySelectorAll(
          ".wr-tile__label, .wr-tile__value, .wr-tile__sub, .wr-delta, .wr-prov",
        ),
      ].map((element) => getComputedStyle(element).color);
      return {
        background,
        text,
      };
    }),
  );
  for (const panel of colors) {
    panel.text.forEach((color) =>
      expect(ratio(color, panel.background)).toBeGreaterThanOrEqual(4.5),
    );
  }

  const focusTarget = page
    .getByRole("navigation", { name: "Your Flashback chapters" })
    .getByRole("button", { name: "Show Overview chapter" });
  await focusTarget.focus();
  const outline = await focusTarget.evaluate((element) => ({
    color: getComputedStyle(element).outlineColor,
    visible: element.matches(":focus-visible"),
  }));
  expect(outline.visible).toBe(true);
  expect(ratio(outline.color, colors[0]!.background)).toBeGreaterThanOrEqual(3);
  await page.emulateMedia({ forcedColors: "active" });
  const forced = await focusTarget.evaluate((element) => ({
    style: getComputedStyle(element).outlineStyle,
    width: getComputedStyle(element).outlineWidth,
  }));
  expect(forced.style).toBe("solid");
  expect(parseFloat(forced.width)).toBeGreaterThanOrEqual(2);
});

test("unknown user shows the friendly not-found screen", async ({ page }) => {
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      status: 404,
      contentType: "application/json",
      body: '{"message":"Not Found"}',
    }),
  );
  await page.goto("./#/u/ghost-user?year=2025");
  await expect(page.getByText("Profile not found")).toBeVisible({
    timeout: 20_000,
  });
});

test("rate limit shows a countdown", async ({ page }) => {
  const reset = String(Math.ceil(Date.now() / 1000) + 600);
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      status: 403,
      contentType: "application/json",
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": reset,
        "access-control-allow-origin": "*",
        "access-control-expose-headers":
          "x-ratelimit-remaining, x-ratelimit-reset",
      },
      body: JSON.stringify({ message: "API rate limit exceeded" }),
    }),
  );
  await page.goto("./#/u/monalisa?year=2025");
  await expect(page.getByText("GitHub needs a breather")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/You can try again in/)).toBeVisible();
});

test("a 200 profile with a failing search degrades to an error screen, not a blank page", async ({
  page,
}) => {
  await page.route("https://api.github.com/**", (r) =>
    r.request().url().endsWith("/users/monalisa")
      ? r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(user),
        })
      : r.abort("failed"),
  );
  await page.goto("./#/u/monalisa?year=2025");
  await expect(page.locator("main")).not.toBeEmpty({ timeout: 40_000 });
});

test("a downloaded data file reopens the profile without asking GitHub", async ({ page }) => {
  const githubCalls: string[] = [];
  await page.route("https://api.github.com/**", (r) => {
    githubCalls.push(r.request().url());
    return r.abort("failed");
  });
  await page.goto("./#/demo?variant=heavy&year=2025");
  const download = page.getByRole("button", { name: /Download 2025 Flashback data/ });
  const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(file.suggestedFilename()).toBe("github-flashback-2025-octocat-data.json");
  const saved = await file.path();

  await page.goto("./");
  await page.getByTestId("profile-file-input").setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.getByRole("alert")).toContainText("not a GitHub Flashback data file");

  await page.getByTestId("profile-file-input").setInputFiles(saved);
  await expect(page).toHaveURL(/#\/u\/octocat\?year=2025$/);
  await page.getByRole("button", { name: "View stats instead" }).click();
  await expect(page.locator("#dash-title")).toContainText("2025 Flashback");
  await expect(page.getByText(/From your file, saved/)).toBeVisible();
  expect(githubCalls).toEqual([]);
});
