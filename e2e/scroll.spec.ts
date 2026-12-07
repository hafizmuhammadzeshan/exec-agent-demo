import { expect, fake, test } from "./helpers";

// A short window makes every page tall enough to scroll and every list taller than its cap.
test.use({ viewport: { width: 1280, height: 500 } });

test.describe("long lists and back to top", () => {
  test("decisions scroll inside the card, not the page", async ({ page }) => {
    await page.goto("/");
    const decisions = page.locator(".pd-section", { hasText: "Decisions" });

    const list = decisions.locator(".pd-scroll");
    await expect(list.locator(".pd-decision")).toHaveCount(7);
    const { client, scrollable, overflowY } = await list.evaluate((el) => ({
      client: el.clientHeight,
      scrollable: el.scrollHeight,
      overflowY: getComputedStyle(el).overflowY,
    }));
    expect(overflowY).toBe("auto");
    expect(client).toBeLessThanOrEqual(500 * 0.6 + 1);
    expect(scrollable).toBeGreaterThan(client);
  });

  test("agent issues scroll inside their card, not the page, however many there are", async ({
    page,
  }) => {
    await fake("state", { issuesExtra: 150 });
    await page.goto("/agents");
    const issues = page.locator(".pd-section", { hasText: "Agent issues" });
    await expect(issues.getByText("151", { exact: true })).toBeVisible(); // the count badge
    const list = issues.locator(".pd-scroll");
    await expect(list.locator(".pd-capture")).toHaveCount(151);
    const { client, scrollable, overflowY } = await list.evaluate((el) => ({
      client: el.clientHeight,
      scrollable: el.scrollHeight,
      overflowY: getComputedStyle(el).overflowY,
    }));
    expect(overflowY).toBe("auto");
    expect(client).toBeLessThanOrEqual(500 * 0.6 + 1);
    expect(scrollable).toBeGreaterThan(client * 3);
  });

  test("back to top appears after scrolling and scrolls smoothly to the top", async ({ page }) => {
    await page.goto("/");
    const toTop = page.getByRole("button", { name: "Back to top" });
    await expect(toTop).toHaveCount(0);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(toTop).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    await toTop.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(toTop).toHaveCount(0);
  });

  test("back to top is on the Tasks page too", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 240 });
    await page.goto("/tasks");
    await expect(page.locator(".pd-taskrow").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole("button", { name: "Back to top" })).toBeVisible();
  });
});
