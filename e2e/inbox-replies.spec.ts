import { calls, expect, fake, test, type Page } from "./helpers";

const section = (page: Page, title: string) => page.locator(".pd-section", { hasText: title });
const DRAFT = "Hi Priya,\n\nThe 21st works for me.\n\nBest,";

test.describe("Draft replies on Today", () => {
  test("shows the email, what it asks, and the drafted reply ready to edit", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await expect(drafts.getByRole("link", { name: "Offsite dates" })).toHaveAttribute(
      "href",
      "https://mail.google.com/mail/u/0/#inbox/th-e3",
    );
    await expect(
      drafts.getByText("Wants to know if the 21st works for the offsite."),
    ).toBeVisible();
    await expect(drafts.getByRole("textbox", { name: "Reply to Priya Shah" })).toHaveValue(DRAFT);
    await expect(drafts.getByText("EA draft").first()).toBeVisible();
    await expect(drafts.getByText("Parents evening slot")).toBeVisible();
  });

  test("edit and save: posts the edited text and the draft leaves at once", async ({ page }) => {
    await page.route("**/api/dash/inbox/reply/act", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    const box = drafts.getByRole("textbox", { name: "Reply to Priya Shah" });
    await box.fill("Hi Priya,\n\nThe 22nd is better for me.\n\nBest,");
    await expect(drafts.getByText("Edited")).toBeVisible();
    await drafts.getByRole("button", { name: "Save reply to Priya Shah as a Gmail draft" }).click();
    await expect(drafts.getByText("Offsite dates")).toBeHidden({ timeout: 600 });
    await expect(page.getByRole("status").filter({ hasText: "Draft saved in Gmail" })).toBeVisible({
      timeout: 5000,
    });
    expect((await calls("inbox/reply/act")).at(-1)?.body).toMatchObject({
      id: "rp1",
      decision: "draft",
      body: "Hi Priya,\n\nThe 22nd is better for me.\n\nBest,",
    });
    await page.reload();
    await expect(section(page, "Draft replies").getByText("Parents evening slot")).toBeVisible();
    await expect(page.getByText("Offsite dates")).toHaveCount(0);
  });

  test("saving without editing posts the draft as written", async ({ page }) => {
    await page.goto("/");
    await section(page, "Draft replies")
      .getByRole("button", { name: "Save reply to Priya Shah as a Gmail draft" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Draft saved in Gmail" }),
    ).toBeVisible();
    expect((await calls("inbox/reply/act")).at(-1)?.body).toMatchObject({
      id: "rp1",
      decision: "draft",
      body: DRAFT,
    });
  });

  test("Save draft is off while the reply is empty", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await drafts.getByRole("textbox", { name: "Reply to Priya Shah" }).fill("   ");
    await expect(
      drafts.getByRole("button", { name: "Save reply to Priya Shah as a Gmail draft" }),
    ).toBeDisabled();
    await expect(drafts.getByRole("button", { name: "Reply later to Priya Shah" })).toBeEnabled();
  });

  test("Reply later logs a task in Twenty and nothing is sent", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await drafts.getByRole("button", { name: "Reply later to Priya Shah" }).click();
    await expect(drafts.getByText("Offsite dates")).toBeHidden();
    await expect(
      page.getByRole("status").filter({ hasText: "Task added to Twenty" }),
    ).toBeVisible();
    const sent = await calls("inbox/reply/act");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({ id: "rp1", decision: "log", body: DRAFT });
    await expect(
      section(page, "Your tasks").getByText("Reply to Priya Shah: Offsite dates"),
    ).toBeVisible();
  });

  test("Deny drops the draft, sends nothing, and records the decision", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await drafts.getByRole("button", { name: "Deny reply to Priya Shah" }).click();
    await expect(drafts.getByText("Offsite dates")).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "Dismissed" })).toBeVisible();
    const body = (await calls("inbox/reply/act")).at(-1)?.body;
    expect(body).toMatchObject({ id: "rp1", decision: "reject" });
    expect(body).not.toHaveProperty("body");
    await page.goto("/agents");
    await expect(
      section(page, "Decision history").getByText("Reply to Priya Shah: Offsite dates"),
    ).toBeVisible();
  });

  test("a refused save brings the draft back with the edit and the server's reason", async ({
    page,
  }) => {
    await fake("fail", {
      path: "inbox/reply/act",
      times: 1,
      code: "NOT_CONNECTED",
      message: "Gmail is connected without permission to create drafts.",
      source: "gmail",
    });
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await drafts.getByRole("textbox", { name: "Reply to Priya Shah" }).fill("My own words");
    await drafts.getByRole("button", { name: "Save reply to Priya Shah as a Gmail draft" }).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Gmail is connected without permission to create drafts." }),
    ).toBeVisible();
    await expect(drafts.getByRole("textbox", { name: "Reply to Priya Shah" })).toHaveValue(
      "My own words",
    );
  });

  test("there is no way to send from the dashboard", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await expect(drafts.getByRole("button", { name: /^send/i })).toHaveCount(0);
    await expect(drafts.getByRole("button", { name: /as a Gmail draft/ }).first()).toBeVisible();
  });

  test("a stale client that asks to send is refused before n8n sees it", async ({ page }) => {
    const res = await page.request.post("/api/dash/inbox/reply/act", {
      data: { id: "rp1", decision: "send", body: DRAFT },
    });
    expect(res.status()).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: { code: "BAD_REQUEST" } });
    expect(await calls("inbox/reply/act")).toHaveLength(0);
  });

  test("follows the focus filter", async ({ page }) => {
    await page.goto("/");
    const drafts = section(page, "Draft replies");
    await expect(drafts.getByText("Parents evening slot")).toBeVisible();
    await page.getByRole("button", { name: "Work" }).click();
    await expect(drafts.getByText("Parents evening slot")).toBeHidden();
    await expect(drafts.getByText("Offsite dates")).toBeVisible();
  });

  test("an n8n that doesn't draft replies yet shows the empty state, and the rest still works", async ({
    page,
  }) => {
    await page.route("**/api/dash/inbox/digest", async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      delete json.data.replies;
      delete json.data.counts.replies;
      await route.fulfill({ response: res, json });
    });
    await page.goto("/");
    await expect(section(page, "Draft replies").getByText("No replies to review")).toBeVisible();
    await expect(
      section(page, "Suggested tasks").getByText("Send Kev the signed Q4 budget"),
    ).toBeVisible();
  });
});
