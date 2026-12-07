import { calls, expect, fake, test, type Page } from "./helpers";

const section = (page: Page, title: string) => page.locator(".pd-section", { hasText: title });
const toast = (page: Page, text: string | RegExp) =>
  page.getByRole("status").filter({ hasText: text });

test.describe("Today: decisions from the routing engine", () => {
  test("shows what the agent needs, with a count, every card in one scrolling list", async ({
    page,
  }) => {
    await page.goto("/");
    const decisions = section(page, "Decisions");
    await expect(decisions.locator(".pd-badge")).toHaveText("7");
    await expect(decisions.locator(".pd-decision")).toHaveCount(7);
    await expect(decisions.getByRole("button", { name: /Show (all|fewer)/ })).toHaveCount(0);
    await expect(decisions.getByText("Pay overdue Supabase invoice $45.19")).toBeVisible();
    await expect(decisions.getByText("Priority 1: 1 yours, 1 waiting on someone")).toBeVisible();
  });

  test("each card says where it came from, in the engine's words", async ({ page }) => {
    await page.goto("/");
    const decisions = section(page, "Decisions");
    const source = (title: string) =>
      decisions.locator(".pd-decision", { hasText: title }).getByTestId("decision-source");
    await expect(source("Not picked up: Follow up")).toContainText("Gemini meeting notes");
    await expect(source("Path forward: Revised quote")).toContainText("Email from Priya Shah");
    await expect(source("Pay overdue Supabase invoice")).toContainText("Email");
    // A card with no signal has no source to show; only the time is left.
    await expect(source("Request to change bank details")).not.toContainText("Email");
  });

  test("delegating a card sends the decision, removes the card and says what happened", async ({
    page,
  }) => {
    await page.goto("/");
    const decisions = section(page, "Decisions");
    await decisions.getByRole("button", { name: "Delegate to Ali Khan" }).click();
    await expect(toast(page, "Delegated to Ali Khan")).toBeVisible();
    await expect(decisions.getByText("Pay overdue Supabase invoice $45.19")).toHaveCount(0);
    await expect(decisions.locator(".pd-badge")).toHaveText("6");
    const sent = (await calls("cards/act")).at(-1)?.body;
    expect(sent).toMatchObject({ id: 3, decision: "delegate" });
    expect(sent).not.toHaveProperty("reason");
  });

  test("a reason chosen first is sent with the decision", async ({ page }) => {
    await page.goto("/");
    const decisions = section(page, "Decisions");
    const card = decisions.locator(".pd-decision", { hasText: "Fix second failing CI build" });
    await card.getByRole("button", { name: "Not urgent" }).click();
    await card.getByRole("button", { name: "Hold as Priority 2" }).click();
    await expect(toast(page, /Now priority 2/)).toBeVisible();
    expect((await calls("cards/act")).at(-1)?.body).toMatchObject({
      id: 1,
      decision: "not_p1",
      reason: "not_urgent",
    });
  });

  test("linking to one of the candidate tasks sends that task", async ({ page }) => {
    await page.goto("/");
    const card = section(page, "Decisions").locator(".pd-decision", { hasText: "Same task?" });
    await card.getByRole("button", { name: /Resolve overdue Jira item BLD-1407/ }).click();
    await expect
      .poll(async () => (await calls("cards/act")).at(-1)?.body)
      .toMatchObject({
        id: 2,
        decision: "link",
        taskId: "tc2",
      });
  });

  test("a drafted reply shows who it is for, and can be edited before it is saved as a draft", async ({
    page,
  }) => {
    await page.goto("/");
    const card = section(page, "Decisions").locator(".pd-decision", { hasText: "Reply ready" });
    await expect(card.getByText("priya@northwind.com")).toBeVisible();
    await expect(card.getByText("Check the revised numbers")).toBeVisible();
    await card.getByRole("button", { name: "Edit" }).click();
    const box = card.getByRole("textbox", { name: "Reply" });
    await box.fill("Hi Priya, the numbers are attached.");
    await expect(card.getByRole("button", { name: /^Send/ })).toHaveCount(0);
    await card.getByRole("button", { name: "Save edited draft" }).click();
    await expect(toast(page, "Draft saved in Gmail")).toBeVisible();
    expect((await calls("cards/act")).at(-1)?.body).toMatchObject({
      id: 4,
      decision: "edit",
      body: "Hi Priya, the numbers are attached.",
    });
  });

  test("setting a date on a card that went quiet needs a date first", async ({ page }) => {
    await page.goto("/");
    const card = section(page, "Decisions").locator(".pd-decision", { hasText: "Gone quiet" });
    await card.getByRole("button", { name: "Set a date" }).click();
    const submit = card.getByRole("button", { name: "Set date" });
    await expect(submit).toBeDisabled();
    await card.getByLabel("New date").fill("2026-10-30");
    await submit.click();
    await expect
      .poll(async () => (await calls("cards/act")).at(-1)?.body)
      .toMatchObject({
        id: 6,
        decision: "set_date",
        date: "2026-10-30",
      });
  });

  test("a refused decision puts the card back and shows the engine's message", async ({ page }) => {
    await fake("fail", {
      path: "cards/act",
      times: 1,
      code: "BAD_REQUEST",
      message: "This card was already decided (keep)",
    });
    await page.goto("/");
    const decisions = section(page, "Decisions");
    await decisions.getByRole("button", { name: /Keep it/ }).click();
    await expect(toast(page, "This card was already decided (keep)")).toBeVisible();
    await expect(decisions.getByText("Pay overdue Supabase invoice $45.19")).toBeVisible();
    await expect(decisions.locator(".pd-badge")).toHaveText("7");
  });

  test("says so when Priority 1 is cleared", async ({ page }) => {
    await fake("state", { engine: { p1Cleared: true } });
    await page.goto("/");
    await expect(page.getByText("Your Priority 1 tasks are cleared.")).toBeVisible();
  });

  test("before the survey is imported it says the agent has no rules yet", async ({ page }) => {
    await fake("state", { engine: { surveyVersion: 0 } });
    await page.goto("/");
    await expect(section(page, "Decisions").getByText("The agent has no rules yet")).toBeVisible();
  });
});

test.describe("Signals", () => {
  test("is in the sidebar and lists the sorted email with what the agent decided", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Signals" })
      .click();
    await expect(page).toHaveURL(/\/signals$/);
    await expect(page).toHaveTitle(/^Signals · /);
    const list = section(page, "Emails sorted");
    await expect(list.locator(".pd-signal")).toHaveCount(8);
    const row = list.locator(".pd-signal", { hasText: "Revised quote by 5 pm?" });
    await expect(row).toContainText("Priority 1");
    await expect(row).toContainText("Tier A client, deadline in 3 working hours");
    await expect(row.getByRole("link", { name: "Task" })).toHaveAttribute(
      "href",
      "https://twenty.test/object/task/tw1",
    );
    await expect(list.locator(".pd-signal", { hasText: "Notes: AIS Sync" })).toContainText(
      "Delegated to Jo Smith",
    );
  });

  test("filters by outcome using the counts, and shows why when a row is opened", async ({
    page,
  }) => {
    await page.goto("/signals");
    const chips = page.getByRole("group", { name: "Filter by outcome" });
    await expect(chips.getByRole("button", { name: /^All\s*8$/ })).toBeVisible();
    await chips.getByRole("button", { name: /Priority 1/ }).click();
    const list = section(page, "Emails sorted");
    await expect(list.locator(".pd-signal")).toHaveCount(1);

    await list.getByRole("button", { name: /Revised quote by 5 pm\?/ }).click();
    await expect(list.getByText("What the agent did")).toBeVisible();
    await expect(list.getByText("Routed P1")).toBeVisible();
    await expect(list.locator(".pd-signal-factors")).toContainText("Deadline in 3 working hours");
    expect((await calls("signals/get")).at(-1)?.body).toMatchObject({ id: "gmail:a1" });
  });

  test("a rule-settled email says so, with no model facts", async ({ page }) => {
    await page.goto("/signals");
    const row = section(page, "Emails sorted").locator(".pd-signal", {
      hasText: "AIS Sync meeting report",
    });
    await row.getByRole("button", { name: /AIS Sync meeting report/ }).click();
    await expect(row.getByText(/Settled by a rule, without the model: bulk/)).toBeVisible();
  });

  test("only offers a filter for outcomes that have email", async ({ page }) => {
    await page.goto("/signals");
    const chips = page.getByRole("group", { name: "Filter by outcome" });
    await expect(chips.getByRole("button", { name: /Priority 1/ })).toBeVisible();
    await expect(chips.getByRole("button", { name: /Security flag/ })).toHaveCount(0);
  });
});

test.describe("Settings: sources and budget", () => {
  test("shows each source's health and the spend against the caps", async ({ page }) => {
    await page.goto("/settings");
    const sources = section(page, "Sources");
    await expect(sources.getByText("Gmail")).toBeVisible();
    await expect(sources.locator(".pd-tag", { hasText: "Working" }).first()).toBeVisible();
    const budget = section(page, "AI budget");
    await expect(budget.getByText("1.40 of 5.00")).toBeVisible();
    await expect(budget.getByText("31.90 of 100.00")).toBeVisible();
    await expect(budget.getByText(/USD as reported by the model gateway/)).toBeVisible();
  });

  test("flags a source that has stopped updating", async ({ page }) => {
    await fake("state", { engine: { gmailStale: true } });
    await page.goto("/settings");
    await expect(
      section(page, "Sources").locator(".pd-tag", { hasText: "Not updating" }),
    ).toBeVisible();
  });

  test("Run now starts one pass and reports what it did", async ({ page }) => {
    await page.goto("/settings");
    await section(page, "Sources").getByRole("button", { name: "Run the agent now" }).click();
    await expect(toast(page, "Sorted 3 emails, 1 tasks created")).toBeVisible();
    expect((await calls("engine/run")).length).toBe(1);
  });

  test("before the survey is imported, Run now is off and says why", async ({ page }) => {
    await fake("state", { engine: { surveyVersion: 0 } });
    await page.goto("/settings");
    const sources = section(page, "Sources");
    await expect(sources.getByRole("button", { name: "Run the agent now" })).toBeDisabled();
    await expect(sources.getByText("The agent has no rules yet")).toBeVisible();
  });

  test("the daily cap is set from Settings and shows against today's spend", async ({ page }) => {
    await page.goto("/settings");
    const budget = section(page, "AI budget");
    await expect(budget.getByRole("textbox", { name: "Daily cap" })).toHaveValue("5");
    await budget.getByRole("textbox", { name: "Daily cap" }).fill("8.5");
    await budget.getByRole("textbox", { name: "Daily cap" }).press("Enter");
    await expect(toast(page, "Daily cap set to 8.50")).toBeVisible();
    await expect(budget.getByText("1.40 of 8.50")).toBeVisible();
    const sent = await calls("engine/budget");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({ daily: 8.5 });
    expect(sent[0]?.body).not.toHaveProperty("monthly");
  });

  test("a cap that can't work is refused on the page, before anything is sent", async ({
    page,
  }) => {
    await page.goto("/settings");
    const field = section(page, "AI budget").getByRole("textbox", { name: "Daily cap" });
    await field.fill("500");
    await field.press("Enter");
    await expect(toast(page, "The daily cap can't be higher than the monthly cap.")).toBeVisible();
    await expect(field).toHaveValue("5");
    await field.fill("a lot");
    await field.press("Enter");
    await expect(toast(page, "Enter an amount like 5 or 5.50.")).toBeVisible();
    await expect(field).toHaveValue("5");
    expect((await calls("engine/budget")).length).toBe(0);
  });

  test("when n8n refuses a cap, the old figure comes back and the reason is shown", async ({
    page,
  }) => {
    await fake("fail", {
      path: "engine/budget",
      times: 1,
      code: "BAD_REQUEST",
      message: "Caps can't be changed while a run is in progress",
    });
    await page.goto("/settings");
    const budget = section(page, "AI budget");
    const field = budget.getByRole("textbox", { name: "Monthly cap" });
    await field.fill("150");
    await field.press("Enter");
    await expect(toast(page, "Caps can't be changed while a run is in progress")).toBeVisible();
    await expect(field).toHaveValue("100");
    await expect(budget.getByText("31.90 of 100.00")).toBeVisible();
  });

  test("rules-only mode is called out", async ({ page }) => {
    await fake("state", { engine: { mode: "rules_only" } });
    await page.goto("/settings");
    await expect(section(page, "AI budget").getByText("Rules only until midnight")).toBeVisible();
  });
});
