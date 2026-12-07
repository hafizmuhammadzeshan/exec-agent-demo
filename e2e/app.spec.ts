import { calls, expect, test, type Page } from "./helpers";

const PAGES = [
  { path: "/", nav: "Today", title: /^Today · Alex Morgan$/ },
  { path: "/tasks", nav: "Tasks", title: /^Tasks · Alex Morgan$/ },
  { path: "/signals", nav: "Signals", title: /^Signals · Alex Morgan$/ },
  { path: "/brain", nav: "Brain", title: /^Brain · Alex Morgan$/ },
  { path: "/agents", nav: "Agents", title: /^Agents · Alex Morgan$/ },
  { path: "/whatsapp", nav: "WhatsApp", title: /^WhatsApp · Alex Morgan$/ },
  { path: "/find", nav: "Find", title: /^Find · Alex Morgan$/ },
  { path: "/settings", nav: "Settings", title: /^Settings · Alex Morgan$/ },
];

test.describe("every page uses the shell", () => {
  for (const entry of PAGES) {
    test(`${entry.nav} renders with sidebar, header and focus filter`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        // A failed fetch of an intentionally unconnected source logs a network line; ignore those.
        if (m.type() === "error" && !/Failed to load resource/.test(m.text()))
          errors.push(m.text());
      });

      await page.goto(entry.path);
      await expect(page).toHaveTitle(entry.title);
      await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("group", { name: "Focus" })).toBeVisible();
      await expect(page.locator('a.pd-nav-item[aria-current="page"]')).toHaveText(
        new RegExp(entry.nav),
      );
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  }
});

test.describe("sidebar order", () => {
  test("Today, Tasks, Signals, Brain, Agents, WhatsApp, and no Life tab", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText([
      /^Today/,
      /^Tasks/,
      /^Signals/,
      /^Brain/,
      /^Agents/,
      /^WhatsApp/,
    ]);
    await expect(nav.getByRole("link", { name: "Life" })).toHaveCount(0);
  });
});

test.describe("white-label", () => {
  test("the owner name drives the sidebar, greeting and settings copy", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".pd-brand-name")).toHaveText("Alex Morgan");
    await expect(page.locator(".pd-monogram")).toHaveText("AM");
    await expect(page.getByText(/Good (morning|afternoon|evening), Alex/)).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByText("How long Alex Morgan waits before locking")).toBeVisible();
    expect((await page.content()).toLowerCase()).not.toContain("jstack");
  });

  test("the favicon is generated from the monogram", async ({ request }) => {
    const res = await request.get("/icon");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  });
});

test.describe("theme", () => {
  test("defaults to dark; the header button switches it and it persists", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("Settings offers Auto / Light / Dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/settings");
    const group = page.getByRole("radiogroup", { name: "Theme" });
    await group.getByRole("radio", { name: "Auto" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await group.getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});

test.describe("interactions", () => {
  test("/ jumps to Find, and Brain's Find box opens Find with the query", async ({ page }) => {
    await page.goto("/tasks");
    await page.keyboard.press("/");
    await expect(page).toHaveURL(/\/find$/);

    await page.goto("/brain");
    await page.getByRole("searchbox", { name: "Find" }).fill("kev");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/find\?q=kev/);
    await expect(page.getByRole("searchbox", { name: "Find" })).toHaveValue("kev");
  });

  test("the Today badge in the sidebar is the live needs-you count", async ({ page }) => {
    await page.goto("/");
    const badge = page.locator('a.pd-nav-item[aria-current="page"] .pd-badge');
    await expect(badge).toHaveText("2");
    await page
      .getByRole("checkbox", { name: "Complete Approve reply to Kev about Q4 budget" })
      .click();
    await expect(badge).toHaveText("1");
  });

  test("the help button points at the shortcuts", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Help" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Press /" })).toBeVisible();
    expect((await calls("security/emergency-lock")).length).toBe(0);
  });
});

test.describe("responsive shell", () => {
  test("icon rail at tablet width", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/");
    expect((await page.locator(".pd-sidebar").boundingBox())!.width).toBeLessThanOrEqual(64);
    await expect(page.locator(".pd-brand-text")).toBeHidden();
    await expect(page.getByRole("link", { name: "Tasks" })).toBeVisible();
  });

  test("bottom tab bar on mobile, with no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    const box = (await page.locator(".pd-sidebar").boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(790);
    expect(box.width).toBe(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });

  for (const width of [390, 768, 1024, 1280, 1920, 2558]) {
    test(`no horizontal scroll on any page at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/", "/tasks", "/signals", "/brain", "/agents", "/find", "/settings"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("fluid layout", () => {
  const columnCount = (page: Page) =>
    page
      .locator(".pd-grid3")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);

  test("the content fills a very wide window", async ({ page }) => {
    await page.setViewportSize({ width: 2558, height: 1301 });
    await page.goto("/");
    const grid = (await page.locator(".pd-grid3").boundingBox())!;
    expect(grid.x + grid.width).toBeGreaterThan(2558 - 64);
  });

  test("single column on a phone, two on a small tablet, three on desktop", async ({ page }) => {
    await page.goto("/");
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await columnCount(page)).toBe(1);
    await page.setViewportSize({ width: 820, height: 900 });
    expect(await columnCount(page)).toBe(2);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await columnCount(page)).toBe(3);
  });
});

test.describe("chat is gone", () => {
  test("there is no Chat link in the sidebar and /chat does not exist", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Chat" }),
    ).toHaveCount(0);
    const res = await page.goto("/chat");
    expect(res?.status()).toBe(404);
  });
});
