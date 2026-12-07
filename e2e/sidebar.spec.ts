import { expect, test, type Page } from "./helpers";

const sidebarWidth = (page: Page) =>
  page.locator(".pd-sidebar").evaluate((el) => Math.round(el.getBoundingClientRect().width));
const mainLeft = (page: Page) =>
  page.locator(".pd-main").evaluate((el) => Math.round(el.getBoundingClientRect().left));

/** Drag the resize handle from its current position to x (screen px), in small steps. */
async function dragHandleTo(page: Page, x: number) {
  const handle = (await page.getByRole("separator", { name: "Resize sidebar" }).boundingBox())!;
  const startX = handle.x + handle.width / 2;
  const y = 400;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move((startX + x) / 2, y, { steps: 4 });
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test.describe("sidebar toggle", () => {
  test("is a small icon button beside the name, and the name still fits", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Collapse sidebar" });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveText("");
    const name = (await page.locator(".pd-brand-name").boundingBox())!;
    const button = (await toggle.boundingBox())!;
    expect(Math.abs(name.y + name.height / 2 - (button.y + button.height / 2))).toBeLessThan(24); // same row
    expect(button.x).toBeGreaterThan(name.x);
    // Not truncated: measure the real text width (scrollWidth rounds, and can hide a sub-pixel clip).
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const fit = await page.locator(".pd-brand-name").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        text: range.getBoundingClientRect().width,
        box: el.getBoundingClientRect().width,
        room: el.parentElement!.parentElement!.getBoundingClientRect().width,
      };
    });
    expect(fit.text).toBeLessThanOrEqual(fit.box + 0.01);
  });

  test("collapsing does not instantly re-open on hover, and the rail keeps the toggle", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.waitForTimeout(400); // longer than the hover delay, with the mouse still over it
    expect(await sidebarWidth(page)).toBe(64);
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  });
});

test.describe("resizing by hand", () => {
  test("dragging the edge changes the width and the content follows", async ({ page }) => {
    await page.goto("/");
    await dragHandleTo(page, 320);
    expect(Math.abs((await sidebarWidth(page)) - 320)).toBeLessThanOrEqual(2);
    expect(Math.abs((await mainLeft(page)) - 320)).toBeLessThanOrEqual(2);
  });

  test("stops at the maximum and the minimum", async ({ page }) => {
    await page.goto("/");
    await dragHandleTo(page, 900);
    expect(await sidebarWidth(page)).toBe(400);
    await dragHandleTo(page, 150); // just above the collapse threshold
    expect(await sidebarWidth(page)).toBe(200);
  });

  test("dragging narrower than the threshold collapses it to the rail", async ({ page }) => {
    await page.goto("/");
    await dragHandleTo(page, 60);
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
    await page.waitForTimeout(400);
    expect(await sidebarWidth(page)).toBe(64);
  });

  test("dragging a collapsed rail wide expands it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.mouse.move(700, 400);
    await dragHandleTo(page, 300);
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
    expect(Math.abs((await sidebarWidth(page)) - 300)).toBeLessThanOrEqual(2);
  });

  test("the width is remembered across reloads, and double-click resets it", async ({ page }) => {
    await page.goto("/");
    await dragHandleTo(page, 340);
    await page.reload();
    expect(Math.abs((await sidebarWidth(page)) - 340)).toBeLessThanOrEqual(2);
    await page.getByRole("separator", { name: "Resize sidebar" }).dblclick();
    expect(await sidebarWidth(page)).toBe(232);
  });

  test("works from the keyboard", async ({ page }) => {
    await page.goto("/");
    const handle = page.getByRole("separator", { name: "Resize sidebar" });
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    expect(await sidebarWidth(page)).toBe(248);
    await page.keyboard.press("End");
    expect(await sidebarWidth(page)).toBe(400);
    await expect(handle).toHaveAttribute("aria-valuenow", "400");
    await page.keyboard.press("Home");
    expect(await sidebarWidth(page)).toBe(200);
    await page.keyboard.press("ArrowLeft"); // below the minimum
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  });

  test("a long name can be shown by widening the sidebar", async ({ page }) => {
    await page.goto("/");
    const truncated = () =>
      page.locator(".pd-brand-name").evaluate((el) => el.scrollWidth > el.clientWidth);
    // Same layout, but with a name too long for the default width.
    await page.locator(".pd-brand-name").evaluate((el) => {
      el.textContent = "Alexandria Montgomery-Featherstonehaugh";
    });
    expect(await truncated()).toBe(true);
    await dragHandleTo(page, 400);
    expect(await sidebarWidth(page)).toBe(400);
  });
});

test.describe("collapsed sidebar: hover and tap", () => {
  async function collapse(page: Page) {
    await page.goto("/");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.mouse.move(900, 500); // pointer out in the page
    await page.waitForTimeout(350);
    expect(await sidebarWidth(page)).toBe(64);
  }

  test("hovering opens it over the page without moving the content, leaving closes it", async ({
    page,
  }) => {
    await collapse(page);
    const contentLeft = await mainLeft(page);

    await page.mouse.move(30, 500);
    await expect.poll(() => sidebarWidth(page)).toBe(232);
    expect(await mainLeft(page)).toBe(contentLeft); // overlay: the page does not shift
    await expect(page.locator(".pd-brand-text")).toBeVisible();
    await expect(page.getByRole("link", { name: "Tasks" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed"); // still "collapsed"

    await page.mouse.move(900, 500);
    await expect.poll(() => sidebarWidth(page)).toBe(64);
  });

  test("a quick pass of the mouse does not open it", async ({ page }) => {
    await collapse(page);
    await page.mouse.move(30, 500);
    await page.mouse.move(900, 500);
    await page.waitForTimeout(500);
    expect(await sidebarWidth(page)).toBe(64);
  });

  test("tapping empty space expands it for good, and it is remembered", async ({ page }) => {
    await collapse(page);
    await page.mouse.move(30, 700);
    await expect.poll(() => sidebarWidth(page)).toBe(232); // peeking
    await page.mouse.click(120, 700); // empty area, not an item
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
    await page.mouse.move(900, 500);
    await page.waitForTimeout(400);
    expect(await sidebarWidth(page)).toBe(232);
    expect(await mainLeft(page)).toBe(232);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
  });

  test("clicking a nav item in the rail navigates and does not expand it", async ({ page }) => {
    await collapse(page);
    await page.mouse.move(30, 200);
    await page.getByRole("link", { name: "Tasks" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  });

  test("keyboard focus opens it too, so labels are reachable without a mouse", async ({ page }) => {
    await collapse(page);
    await page.keyboard.press("Tab"); // skip link
    await page.keyboard.press("Tab"); // toggle
    await page.keyboard.press("Tab"); // first nav item
    await expect.poll(() => sidebarWidth(page)).toBe(232);
  });
});

test.describe("mobile", () => {
  test("has neither the toggle nor a resize handle", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: /sidebar/i })).toBeHidden();
    await expect(page.getByRole("separator", { name: "Resize sidebar" })).toBeHidden();
  });
});

test.describe("sidebar motion", () => {
  test.use({ reducedMotion: "no-preference" });

  const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
  const EASE_IN = "cubic-bezier(0.64, 0, 0.78, 0)";
  /** The easing curve(s) in effect. One entry per animated property, so de-duplicate. */
  const timing = (page: Page) =>
    page
      .locator(".pd-sidebar")
      .evaluate((el) => [
        ...new Set(getComputedStyle(el).transitionTimingFunction.split(/,\s*(?=cubic)/)),
      ]);

  async function sampleWidths(page: Page, run: () => Promise<void>) {
    const samples: number[] = [];
    const sampling = (async () => {
      for (let i = 0; i < 12; i++) {
        samples.push(await sidebarWidth(page));
        await page.waitForTimeout(25);
      }
    })();
    await run();
    await sampling;
    return samples;
  }

  test("collapsing glides through in-between widths and eases in", async ({ page }) => {
    await page.goto("/");
    const samples = await sampleWidths(page, () =>
      page.getByRole("button", { name: "Collapse sidebar" }).click(),
    );
    const between = samples.filter((w) => w > 64 && w < 232);
    expect(between.length, `widths seen: ${samples.join(", ")}`).toBeGreaterThan(0);
    expect(samples.at(-1)).toBe(64);
    expect(await timing(page)).toEqual([EASE_IN]);
  });

  test("expanding glides through in-between widths and eases out", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect.poll(() => sidebarWidth(page)).toBe(64);
    await page.mouse.move(900, 500);
    const samples = await sampleWidths(page, () =>
      page.getByRole("button", { name: "Expand sidebar" }).click(),
    );
    expect(samples.filter((w) => w > 64 && w < 232).length, samples.join(", ")).toBeGreaterThan(0);
    expect(samples.at(-1)).toBe(232);
    expect(await timing(page)).toEqual([EASE_OUT]);
  });

  test("the hover peek animates open (ease out) and closed (ease in)", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.mouse.move(900, 500);
    await expect.poll(() => sidebarWidth(page)).toBe(64);

    const opening = await sampleWidths(page, () => page.mouse.move(30, 500));
    expect(opening.filter((w) => w > 64 && w < 232).length, opening.join(", ")).toBeGreaterThan(0);
    expect(await timing(page)).toEqual([EASE_OUT]);

    await expect.poll(() => sidebarWidth(page)).toBe(232);
    const closing = await sampleWidths(page, () => page.mouse.move(900, 500));
    expect(closing.filter((w) => w > 64 && w < 232).length, closing.join(", ")).toBeGreaterThan(0);
    await expect.poll(() => sidebarWidth(page)).toBe(64); // after the grace period and the glide
  });

  test("the content column follows the animation instead of jumping", async ({ page }) => {
    await page.goto("/");
    const lefts: number[] = [];
    const sampling = (async () => {
      for (let i = 0; i < 12; i++) {
        lefts.push(await mainLeft(page));
        await page.waitForTimeout(25);
      }
    })();
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await sampling;
    expect(lefts.filter((x) => x > 64 && x < 232).length, lefts.join(", ")).toBeGreaterThan(0);
    expect(lefts.at(-1)).toBe(64);
  });

  test("dragging tracks the pointer with no lag", async ({ page }) => {
    await page.goto("/");
    await dragHandleTo(page, 330);
    expect(Math.abs((await sidebarWidth(page)) - 330)).toBeLessThanOrEqual(2); // read immediately
  });

  test("a label fades rather than popping", async ({ page }) => {
    await page.goto("/");
    const seen: string[] = [];
    const sampling = (async () => {
      for (let i = 0; i < 12; i++) {
        seen.push(
          await page
            .locator(".pd-nav-label")
            .first()
            .evaluate((el) => getComputedStyle(el).opacity),
        );
        await page.waitForTimeout(25);
      }
    })();
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await sampling;
    expect(
      seen.some((o) => Number(o) > 0.05 && Number(o) < 0.95),
      seen.join(", "),
    ).toBe(true);
    expect(seen.at(-1)).toBe("0");
  });
});
