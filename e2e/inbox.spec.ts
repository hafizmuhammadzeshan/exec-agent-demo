import { calls, expect, fake, test, type Page } from "./helpers";

const section = (page: Page, title: string) => page.locator(".pd-section", { hasText: title });

test.describe("Inbox on Today", () => {
  test("shows n8n's summary, highlights, important email and suggested tasks", async ({ page }) => {
    await page.goto("/");
    const inbox = section(page, "Inbox");
    await expect(inbox.getByTestId("inbox-summary")).toHaveText(
      "A quiet morning: 6 emails, mostly project updates. Kev needs the signed Q4 budget before Friday.",
    );
    await expect(inbox.getByText("School trip form due Wednesday")).toBeVisible();
    await expect(inbox.getByText("6 emails", { exact: true })).toBeVisible();
    await expect(inbox.getByRole("link", { name: "Q4 budget sign-off" })).toHaveAttribute(
      "href",
      "https://mail.google.com/mail/u/0/#inbox/th-e1",
    );
    // Today's window: the older school email is not listed as important.
    await expect(inbox.getByText("Year 5 trip form")).toHaveCount(0);

    const suggested = section(page, "Suggested tasks");
    await expect(suggested.getByText("Send Kev the signed Q4 budget")).toBeVisible();
    await expect(suggested.getByText("Fri", { exact: true })).toBeVisible(); // dueLabel as given
    await expect(suggested.getByText("Pay for the Year 5 school trip")).toBeVisible();
    expect((await calls("inbox/digest")).at(-1)?.body).toMatchObject({ range: "today" });
  });

  test("the Last 3 days tab asks for that range", async ({ page }) => {
    await page.goto("/");
    const inbox = section(page, "Inbox");
    await inbox.getByRole("radio", { name: "Last 3 days" }).click();
    await expect(inbox.getByTestId("inbox-summary")).toHaveText(
      "18 emails over three days. Budget sign-off and the school trip need you.",
    );
    await expect(inbox.getByText("Year 5 trip form")).toBeVisible();
    expect((await calls("inbox/digest")).at(-1)?.body).toMatchObject({ range: "3days" });
  });

  test("approving leaves at once, creates the task, and it shows in Your tasks", async ({
    page,
  }) => {
    await page.route("**/api/dash/inbox/act", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto("/");
    const suggested = section(page, "Suggested tasks");
    await suggested.getByRole("button", { name: "Approve Send Kev the signed Q4 budget" }).click();
    await expect(suggested.getByText("Send Kev the signed Q4 budget")).toBeHidden({
      timeout: 600,
    });
    await expect(page.getByRole("status").filter({ hasText: "Task added to Twenty" })).toBeVisible({
      timeout: 5000,
    });
    expect((await calls("inbox/act")).at(-1)?.body).toMatchObject({
      id: "s1",
      decision: "approve",
    });
    await expect(
      section(page, "Your tasks").getByText("Send Kev the signed Q4 budget"),
    ).toBeVisible();
  });

  test("denying drops it and records the decision", async ({ page }) => {
    await page.goto("/");
    const suggested = section(page, "Suggested tasks");
    await suggested.getByRole("button", { name: "Deny Pay for the Year 5 school trip" }).click();
    await expect(suggested.getByText("Pay for the Year 5 school trip")).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "Dismissed" })).toBeVisible();
    expect((await calls("inbox/act")).at(-1)?.body).toMatchObject({
      id: "s2",
      decision: "reject",
    });
    await page.reload();
    await expect(
      section(page, "Suggested tasks").getByText("Send Kev the signed Q4 budget"),
    ).toBeVisible();
    await expect(page.getByText("Pay for the Year 5 school trip")).toHaveCount(0);
    await page.goto("/agents");
    await expect(
      section(page, "Decision history").getByText(
        "Task from email: Pay for the Year 5 school trip",
      ),
    ).toBeVisible();
  });

  test("a refused decision brings the suggestion back with the server's reason", async ({
    page,
  }) => {
    await fake("fail", {
      path: "inbox/act",
      times: 1,
      code: "NOT_CONNECTED",
      message: "Twenty is not connected (set integrations.twentyUrl in settings)",
      source: "twenty",
    });
    await page.goto("/");
    const suggested = section(page, "Suggested tasks");
    await suggested.getByRole("button", { name: "Approve Send Kev the signed Q4 budget" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Twenty is not connected" }),
    ).toBeVisible();
    await expect(suggested.getByText("Send Kev the signed Q4 budget")).toBeVisible();
  });

  test("Scan now runs the scan and says what it found", async ({ page }) => {
    await page.goto("/");
    await expect(section(page, "Inbox").getByTestId("inbox-summary")).toBeVisible();
    const before = (await calls("inbox/digest")).length;
    await section(page, "Inbox").getByRole("button", { name: "Scan now" }).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "2 new emails, 0 suggested tasks, 1 draft reply" }),
    ).toBeVisible();
    expect(await calls("inbox/scan")).toHaveLength(1);
    await expect.poll(async () => (await calls("inbox/digest")).length).toBeGreaterThan(before);
  });

  test("follows the focus filter", async ({ page }) => {
    await page.goto("/");
    const suggested = section(page, "Suggested tasks");
    await expect(suggested.getByText("Pay for the Year 5 school trip")).toBeVisible();
    await page.getByRole("button", { name: "Work" }).click();
    await expect(suggested.getByText("Pay for the Year 5 school trip")).toBeHidden();
    await expect(suggested.getByText("Send Kev the signed Q4 budget")).toBeVisible();
    expect((await calls("inbox/digest")).at(-1)?.body).toMatchObject({ focus: "work" });
  });

  test("before the first scan it says so instead of showing an empty summary", async ({ page }) => {
    await fake("state", { inboxNeverScanned: true });
    await page.goto("/");
    await expect(
      section(page, "Inbox").getByText("Your inbox hasn't been scanned yet."),
    ).toBeVisible();
    await expect(section(page, "Suggested tasks").getByText("No suggested tasks")).toBeVisible();
  });
});
