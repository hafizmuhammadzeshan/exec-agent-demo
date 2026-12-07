import { calls, expect, test, type Page } from "./helpers";

const toggle = (page: Page, title: string) =>
  page.locator(".pd-section-toggle").getByText(title, { exact: true }).locator("..");

test.describe("collapsed sections are remembered", () => {
  test("a collapsed section stays collapsed after a reload", async ({ page }) => {
    await page.goto("/");
    await toggle(page, "Calendar").click();
    await expect(toggle(page, "Calendar")).toHaveAttribute("aria-expanded", "false");

    await expect.poll(async () => (await calls("settings/update")).length).toBe(1);
    const [save] = await calls("settings/update");
    expect(save!.body.patch).toEqual({ security: { collapsed: { "today.calendar": true } } });

    await page.reload();
    await expect(toggle(page, "Calendar")).toHaveAttribute("aria-expanded", "false");
    await expect(toggle(page, "Your tasks")).toHaveAttribute("aria-expanded", "true");
  });

  test("another device picks it up from settings, and opening it again is saved", async ({
    page,
    browser,
  }) => {
    await page.goto("/");
    await toggle(page, "Needs you").click();
    await expect.poll(async () => (await calls("settings/update")).length).toBe(1);

    const other = await browser.newContext(); // its own localStorage: a second device
    const second = await other.newPage();
    await second.goto("/");
    await expect(toggle(second, "Needs you")).toHaveAttribute("aria-expanded", "false");

    await toggle(second, "Needs you").click();
    await expect.poll(async () => (await calls("settings/update")).length).toBe(2);
    await page.reload();
    await expect(toggle(page, "Needs you")).toHaveAttribute("aria-expanded", "true");
    await other.close();
  });

  test("the same title on another page is remembered on its own", async ({ page }) => {
    await page.goto("/");
    await toggle(page, "Replies").click();
    await expect(toggle(page, "Replies")).toHaveAttribute("aria-expanded", "false");
    await page.goto("/brain");
    await expect(toggle(page, "Replies")).toHaveAttribute("aria-expanded", "true");
  });
});
