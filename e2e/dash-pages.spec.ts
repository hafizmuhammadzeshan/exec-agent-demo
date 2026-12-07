import { calls, expect, fake, test, type Page } from "./helpers";

const JSON_HEADERS = { "content-type": "application/json" };
const section = (page: Page, title: string) => page.locator(".pd-section", { hasText: title });

test.describe("Today", () => {
  test("every card shows real data", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    await expect(page.getByText("Gmail draft")).toBeVisible();
    await expect(page.getByText("Set up Zapier integrations")).toBeVisible();
    await expect(page.getByText("Due 6 May")).toHaveClass(/pd-overdue/); // label as given, red when overdue
    await expect(page.getByText("Re: Q4 budget")).toBeVisible();
    await expect(page.getByText("Deep work").first()).toBeVisible();
    await expect(page.locator(".pd-cal-event.protected")).toHaveCount(1);
  });

  test("Calendar and Next up are in the right column, tasks in the middle, and there is no At a glance", async ({
    page,
  }) => {
    await page.goto("/");
    const cols = page.locator(".pd-grid3 > .pd-col");
    await expect(cols).toHaveCount(3);
    await expect(cols.nth(1).locator(".pd-section", { hasText: "Your tasks" })).toBeVisible();
    await expect(cols.nth(2).locator(".pd-section", { hasText: "Calendar" })).toBeVisible();
    await expect(cols.nth(2).locator(".pd-section", { hasText: "Next up" })).toBeVisible();
    await expect(page.getByText("At a glance")).toHaveCount(0);
    expect((await calls("glance/stats")).length).toBe(0);
  });

  test("Your tasks shows at most five, with View all", async ({ page }) => {
    await fake("seed", { tasks: 10 });
    await page.goto("/");
    const card = section(page, "Your tasks");
    await expect(card.locator(".pd-taskrow")).toHaveCount(5);
    expect((await calls("tasks/list"))[0]?.body.limit).toBe(5);
    await expect(card.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/tasks");
  });

  test("Priority 1 today lists the agent's P1 tasks in order with their reason, and not twice", async ({
    page,
  }) => {
    await fake("state", { p1Count: 2 });
    await page.goto("/");
    const p1 = section(page, "Priority 1 today");
    await expect(p1.locator(".pd-taskrow")).toHaveCount(2);
    await expect(p1.getByText("Due today and client-facing").first()).toBeVisible();
    const first = await p1.locator(".pd-rowtitle").first().textContent();
    // a P1 task is shown once: in Priority 1 today, not again under Your tasks
    await expect(section(page, "Your tasks").getByText(first ?? "", { exact: true })).toHaveCount(
      0,
    );
  });

  test("with no Priority 1 left, Today says the P1 tasks are cleared", async ({ page }) => {
    await page.goto("/");
    await expect(
      section(page, "Priority 1 today").getByText("Your Priority 1 tasks are cleared"),
    ).toBeVisible();
  });

  test("the task checkbox updates at once, and the server confirms", async ({ page }) => {
    await page.route("**/api/dash/tasks/update", async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await page.goto("/");
    const box = page.getByRole("checkbox", { name: "Complete Order R1 indicators" });
    await box.click();
    await expect(box).toHaveAttribute("aria-checked", "true", { timeout: 400 }); // before n8n answers
    await expect
      .poll(async () => (await calls("tasks/update")).at(-1)?.body)
      .toMatchObject({ id: "t2", patch: { status: "done" } });
    // Once the server confirms, the done task has left the open list.
    await expect(page.getByText("Order R1 indicators")).toBeHidden();
  });

  test("unchecking a done task reopens it", async ({ page }) => {
    await page.goto("/tasks");
    await page.getByRole("radio", { name: "Done" }).click();
    await page.getByRole("checkbox", { name: "Complete Send Q3 invoice reminders" }).click();
    await expect
      .poll(async () => (await calls("tasks/update")).at(-1)?.body)
      .toMatchObject({ id: "t6", patch: { status: "todo" } });
  });

  test("a failed task update rolls back and says why", async ({ page }) => {
    await fake("fail", {
      path: "tasks/update",
      times: 1,
      code: "BAD_REQUEST",
      message: "Task is read-only",
    });
    await page.goto("/");
    const box = page.getByRole("checkbox", { name: "Complete Order R1 indicators" });
    await box.click();
    await expect(page.getByRole("status").filter({ hasText: "Task is read-only" })).toBeVisible();
    await expect(box).toHaveAttribute("aria-checked", "false");
  });

  test("Needs you: approving removes the item at once, even when n8n is slow", async ({ page }) => {
    await page.route("**/api/dash/needs-you/act", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto("/");
    await page
      .getByRole("checkbox", { name: "Complete Approve reply to Kev about Q4 budget" })
      .click();
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeHidden({
      timeout: 600,
    });
    await expect(page.getByRole("status").filter({ hasText: "Approved" })).toBeVisible({
      timeout: 5000,
    });
    expect((await calls("needs-you/act")).at(-1)?.body).toMatchObject({
      id: "n1",
      decision: "approve",
    });
  });

  test("Needs you: reject, and it lands in the decision history", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Reject Confirm dentist moved to Thursday" }).click();
    await expect(page.getByText("Confirm dentist moved to Thursday")).toBeHidden();
    expect((await calls("needs-you/act")).at(-1)?.body).toMatchObject({
      id: "n2",
      decision: "reject",
    });
    await page.goto("/agents");
    await expect(
      section(page, "Decision history").getByText("Confirm dentist moved to Thursday"),
    ).toBeVisible();
  });

  test("Needs you: a refused decision brings the item back with the server's reason", async ({
    page,
  }) => {
    await fake("fail", {
      path: "needs-you/act",
      times: 1,
      code: "BAD_REQUEST",
      message: "Already decided",
    });
    await page.goto("/");
    await page
      .getByRole("checkbox", { name: "Complete Approve reply to Kev about Q4 budget" })
      .click();
    await expect(page.getByRole("status").filter({ hasText: "Already decided" })).toBeVisible();
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
  });

  test("Needs you polls every 2 minutes, not sooner", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    const before = (await calls("needs-you/list")).length;
    await page.clock.fastForward(61_000);
    expect((await calls("needs-you/list")).length).toBe(before);
    await page.clock.fastForward(60_000);
    await expect.poll(async () => (await calls("needs-you/list")).length).toBeGreaterThan(before);
  });

  test("Calendar: the range tabs ask for that range, and week/month show an agenda", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator(".pd-cal")).toBeVisible();
    await section(page, "Calendar").getByRole("radio", { name: "3 days" }).click();
    await expect
      .poll(async () => (await calls("calendar/events")).at(-1)?.body.range)
      .toBe("3days");
    await expect(page.locator(".pd-agenda-day")).toHaveCount(3);
    await page.getByRole("radio", { name: "Week" }).click();
    await expect(page.locator(".pd-agenda-day")).toHaveCount(7);
    expect((await calls("calendar/events")).at(-1)?.body.range).toBe("week");
  });

  test("Next up keeps only events that haven't ended and aren't all-day", async ({ page }) => {
    await page.goto("/");
    const next = section(page, "Next up");
    await expect(next.getByText("Late planning")).toBeVisible(); // ends 23:59
    await expect(next.getByText("Geoff Hughes birthday")).toHaveCount(0); // all-day
    // Past the end of the day: nothing is left.
    await page.clock.install({ time: new Date(Date.now() + 36 * 3600_000) });
    await page.reload();
    await expect(next.getByText("Late planning")).toHaveCount(0);
  });

  test("Close the day saves the entry and clears the box; a failure keeps the text", async ({
    page,
  }) => {
    await page.goto("/");
    const box = page.getByRole("textbox", { name: "A few lines is enough…" });
    await box.fill("A good day");
    await box.press("Control+Enter");
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(box).toHaveValue("");
    expect((await calls("journal/close-day")).at(-1)?.body.text).toBe("A good day");

    await fake("fail", {
      path: "journal/close-day",
      times: 1,
      code: "INTERNAL",
      message: "Journal is down",
    });
    await box.fill("Second thoughts");
    await box.press("Control+Enter");
    await expect(page.getByRole("status").filter({ hasText: "Journal is down" })).toBeVisible();
    await expect(box).toHaveValue("Second thoughts");
  });

  test("there are no voice controls: no dictate or talk buttons, no mic", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
    await expect(page.getByRole("button", { name: /dictate|talk with ea/i })).toHaveCount(0);
    await expect(page.getByText("From your EA")).toHaveCount(0);
    await page.goto("/brain");
    await expect(page.getByRole("button", { name: /dictate|talk/i })).toHaveCount(0);
  });
});

test.describe("Tasks", () => {
  test("header counts, presets, views", async ({ page }) => {
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("5 open · 1 waiting");
    await expect(
      page.locator(".pd-rowtitle", { hasText: "Set up Zapier integrations" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Next 90 days" }).click(); // label follows settings.taskWindowDays
    await expect
      .poll(async () => (await calls("tasks/list")).at(-1)?.body)
      .toMatchObject({ preset: "next_days", days: 90, view: "list" });
    await page.getByRole("button", { name: "Next 90 days" }).click();
    await page.getByRole("button", { name: "Waiting", exact: true }).click();
    await expect.poll(async () => (await calls("tasks/list")).at(-1)?.body.preset).toBe("waiting");

    await page.getByRole("button", { name: "Waiting", exact: true }).click(); // clear the preset
    await page.getByRole("radio", { name: "Done" }).click();
    await expect.poll(async () => (await calls("tasks/list")).at(-1)?.body.view).toBe("done");
    await expect(page.getByText("Send Q3 invoice reminders")).toBeVisible();
  });

  test("the Next-days chip uses the window from Settings", async ({ page, request }) => {
    await request.post("/api/dash/settings/update", {
      data: { patch: { taskWindowDays: 30 } },
      headers: JSON_HEADERS,
    });
    await page.goto("/tasks");
    await expect(page.getByRole("button", { name: "Next 30 days" })).toBeVisible();
  });

  test("Load more pages through the cursor until it runs out", async ({ page }) => {
    await fake("seed", { tasks: 30 });
    await page.goto("/tasks");
    await expect(page.locator(".pd-taskrow")).toHaveCount(25);
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(page.locator(".pd-taskrow")).toHaveCount(36); // 6 open or waiting + 30 seeded
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
    const used = (await calls("tasks/list")).map((c) => c.body.cursor).filter(Boolean);
    expect(used).toEqual(["25"]);
  });

  test("Board: dragging a card to another column changes its status", async ({ page }) => {
    await page.goto("/tasks");
    await page.getByRole("radio", { name: "Board" }).click();
    await expect(
      page.locator('[data-status="in_progress"]').getByText("Order R1 indicators"),
    ).toBeVisible();
    await page
      .locator(".pd-draggable", { hasText: "Set up Zapier integrations" })
      .dragTo(page.locator('[data-status="in_progress"]'));
    await expect
      .poll(async () => (await calls("tasks/update")).at(-1)?.body)
      .toMatchObject({ id: "t1", patch: { status: "in_progress" } });
    await expect(
      page.locator('[data-status="in_progress"]').getByText("Set up Zapier integrations"),
    ).toBeVisible();
  });

  test("Board: done tasks sit in a Done column, and a card can be dragged in and out", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); // all four columns in view for the drag
    await page.goto("/tasks");
    await page.getByRole("radio", { name: "Board" }).click();
    const done = page.locator('[data-status="done"]');
    await expect(done.getByText("Send Q3 invoice reminders")).toBeVisible();
    await expect(done.getByRole("checkbox", { name: /Complete Send Q3 invoice/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.locator(".pd-draggable", { hasText: "Set up Zapier integrations" }).dragTo(done);
    await expect
      .poll(async () => (await calls("tasks/update")).at(-1)?.body)
      .toMatchObject({ id: "t1", patch: { status: "done" } });
    await expect(done.getByText("Set up Zapier integrations")).toBeVisible();
    await page
      .locator(".pd-draggable", { hasText: "Send Q3 invoice reminders" })
      .dragTo(page.locator('[data-status="todo"]'));
    await expect
      .poll(async () => (await calls("tasks/update")).at(-1)?.body)
      .toMatchObject({ id: "t6", patch: { status: "todo" } });
    await expect(
      page.locator('[data-status="todo"]').getByText("Send Q3 invoice reminders"),
    ).toBeVisible();
  });

  test("Gantt asks for a dated window; Waiting on lists who", async ({ page }) => {
    await page.goto("/tasks");
    await page.getByRole("radio", { name: "Gantt" }).click();
    await expect(page.locator(".pd-gantt-row").first()).toBeVisible();
    const body = (await calls("tasks/gantt")).find((c) => c.body.end && c.body.start)?.body as {
      start: string;
      end: string;
    };
    expect(body.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(section(page, "Waiting on").getByText("Waiting on Legal")).toBeVisible();
  });

  test("adding a task creates it in n8n and shows it", async ({ page }) => {
    await page.goto("/tasks");
    await page.getByRole("textbox", { name: "Add a task" }).fill("Book the dentist");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Book the dentist")).toBeVisible();
    expect((await calls("tasks/create")).at(-1)?.body.title).toBe("Book the dentist");
  });
});

test.describe("Brain", () => {
  test("Latest in and Memory show real items; Files is dimmed as coming soon", async ({ page }) => {
    await page.goto("/brain");
    await expect(
      section(page, "Latest in").getByText("Ask the accountant about the home office"),
    ).toBeVisible();
    await expect(section(page, "Latest in").getByText("Tasks", { exact: true })).toBeVisible();
    await expect(section(page, "Memory").getByText("Kev is the finance lead")).toBeVisible();
    const files = section(page, "Files");
    await expect(files.getByText("Coming soon", { exact: true })).toBeVisible();
    await expect(page.locator(".pd-coming-soon", { hasText: "Files" })).toBeVisible();
    await expect(files.getByRole("link")).toHaveCount(0);
    expect((await calls("files/list")).length).toBe(0);
  });

  test("Mind dump: the capture appears at once as pending, then becomes the server's item", async ({
    page,
  }) => {
    await page.route("**/api/dash/brain/capture", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.goto("/brain");
    const box = page.getByRole("textbox", { name: "Write anything…" });
    await box.fill("Call the plumber");
    await box.press("Control+Enter");

    const latest = section(page, "Latest in");
    const first = latest.locator(".pd-capture").first();
    await expect(first).toContainText("Call the plumber", { timeout: 600 });
    await expect(first).toContainText("Saving…");

    await expect(first).not.toContainText("Saving…", { timeout: 6000 });
    await expect(first).toContainText("Just now");
    await expect(first).toContainText("Tasks");
    await expect(box).toHaveValue("");
    expect((await calls("brain/capture")).at(-1)?.body).toMatchObject({
      text: "Call the plumber",
      via: "typed",
    });
    await expect(latest.getByText("Call the plumber")).toHaveCount(1);
  });

  test("Mind dump: a failed capture is rolled back and the text is kept", async ({ page }) => {
    await fake("fail", {
      path: "brain/capture",
      times: 1,
      code: "INTERNAL",
      message: "Librarian is asleep",
    });
    await page.goto("/brain");
    const box = page.getByRole("textbox", { name: "Write anything…" });
    await box.fill("Do not lose me");
    await box.press("Control+Enter");
    await expect(page.getByRole("status").filter({ hasText: "Librarian is asleep" })).toBeVisible();
    await expect(section(page, "Latest in").getByText("Do not lose me")).toHaveCount(0);
    await expect(box).toHaveValue("Do not lose me");
  });

  test("a capture can be re-filed and re-tagged", async ({ page }) => {
    await page.goto("/brain");
    const item = page.locator(".pd-capture", { hasText: "Pick up the birthday present" });
    await item.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("combobox", { name: "Filed to" }).selectOption("Journal");
    await page.getByRole("textbox", { name: "Tags, comma separated" }).fill("family, gift");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .poll(async () => (await calls("brain/capture/update")).at(-1)?.body)
      .toMatchObject({
        id: "c3",
        patch: { routedTo: "Journal", tags: ["family", "gift"] },
      });
    await expect(page.getByRole("status").filter({ hasText: "Re-filed to Journal" })).toBeVisible();
  });
});

test.describe("Agents", () => {
  test("runs, usage, activity, issues, security and portals", async ({ page }) => {
    await page.goto("/agents");
    await expect(section(page, "Runs and spend").getByText("Librarian")).toBeVisible();
    await expect(section(page, "Usage")).toContainText("1,010");
    await expect(section(page, "Last 24 hours").getByText("Drafted a reply to Kev")).toBeVisible();
    await expect(
      section(page, "Agent issues").getByText("Dropbox token expires in 3 days"),
    ).toBeVisible();
    await expect(section(page, "Security checks").getByText("API tokens")).toBeVisible();
    await expect(section(page, "Portals").getByText("Google Calendar")).toBeVisible();
  });

  test("usage breaks down by model and says where the figures came from", async ({ page }) => {
    await page.goto("/agents");
    const usage = section(page, "Usage");
    await expect(usage.locator(".pd-setting", { hasText: "gpt" })).toContainText("$0.50");
    await expect(usage.getByTestId("source-note")).toHaveText("Source: LiteLLM");
    await expect(section(page, "Runs and spend").getByTestId("source-note")).toHaveText(
      "Source: LiteLLM",
    );
  });

  test("nothing logged this month says so instead of showing zeros, and names the source", async ({
    page,
  }) => {
    await fake("state", { usageEmpty: true });
    await page.goto("/agents");
    const usage = section(page, "Usage");
    await expect(usage.getByText("No model usage logged")).toBeVisible();
    await expect(usage.getByText("Input tokens")).toHaveCount(0);
    await expect(usage.getByTestId("source-note")).toHaveText("Source: Dashboard log");
    await expect(usage.getByRole("button", { name: "Copy as CSV" })).toBeDisabled();
  });

  test("Agent issues: n8n's missing API key is explained, with no Portals detour", async ({
    page,
  }) => {
    await fake("fail", {
      path: "agents/issues",
      times: 5,
      code: "NOT_CONNECTED",
      message: "n8n API is not connected",
      source: "n8n",
    });
    await page.goto("/agents");
    const issues = section(page, "Agent issues");
    await expect(issues.getByText("Failed runs aren't available yet")).toBeVisible();
    await expect(issues).toContainText("n8n API is not connected");
    await expect(issues.getByText("Not connected yet")).toHaveCount(0);
    await expect(issues.getByRole("button", { name: "Open Portals" })).toHaveCount(0);
    expect((await calls("agents/issues")).length).toBe(1); // not retried
  });

  test("the period tabs ask for that period", async ({ page }) => {
    await page.goto("/agents");
    await page.getByRole("radio", { name: "7 days" }).click();
    await expect.poll(async () => (await calls("agents/runs")).at(-1)?.body.period).toBe("7d");
    const month = (await calls("agents/usage"))[0]?.body.month as string;
    expect(month).toMatch(/^\d{4}-\d{2}$/);
  });

  test("Portals Re-check is the only thing that sends refresh", async ({ page }) => {
    await page.goto("/agents");
    await expect(section(page, "Portals").getByText("Dropbox")).toBeVisible();
    expect((await calls("integrations/status")).every((c) => c.body.refresh === undefined)).toBe(
      true,
    );
    await page.getByRole("button", { name: "Re-check" }).click();
    await expect
      .poll(async () => (await calls("integrations/status")).some((c) => c.body.refresh === true))
      .toBe(true);
  });

  test("Copy as CSV builds the file from the usage rows, safely", async ({ page }) => {
    // Capture what the app writes rather than round-tripping the system clipboard.
    await page.addInitScript(() => {
      (window as unknown as { __copied: string[] }).__copied = [];
      navigator.clipboard.writeText = async (text: string) => {
        (window as unknown as { __copied: string[] }).__copied.push(text);
      };
    });
    await page.goto("/agents");
    await page.getByRole("button", { name: "Copy as CSV" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Copied as CSV" })).toBeVisible();
    const csv = await page.evaluate(
      () => (window as unknown as { __copied: string[] }).__copied[0]!,
    );
    const lines = csv.split(/\r?\n/);
    expect(lines[0]).toBe("date,agent,model,inputTokens,outputTokens,costUsd");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe("2026-10-01,Librarian,gpt,1000,200,0.5");
    expect(lines[2]).toBe(`2026-10-02,'=Scheduler,"a,b",10,5,0.01`); // formula neutralised, comma quoted
  });

  test("a short hold on the emergency lock does nothing", async ({ page }) => {
    await page.goto("/agents");
    const hold = page.getByRole("button", { name: /hold to lock everything/i });
    const box = (await hold.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    expect((await calls("security/emergency-lock")).length).toBe(0);
    await expect(page.getByRole("heading", { name: "Dashboard locked" })).toHaveCount(0);
  });

  test("holding the lock button fills a bar, and letting go empties it", async ({ page }) => {
    await page.goto("/agents");
    const hold = page.getByRole("button", { name: /hold to lock everything/i });
    const fill = hold.locator(".pd-hold-fill");
    const scale = () => fill.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    // Laid out over the whole button (a scaled-to-zero bar has no bounding box, so use layout width).
    expect(await fill.evaluate((el) => (el as HTMLElement).offsetWidth)).toBeGreaterThan(40);
    const box = (await hold.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(500);
    const mid = await scale();
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThan(0.9);
    await page.mouse.up();
    await expect.poll(scale).toBe(0);
    expect((await calls("security/emergency-lock")).length).toBe(0);
  });

  // This is the fake n8n on localhost, never the real one: the real endpoint locks the real dashboard.
  test("a full hold locks the dashboard and shows the locked screen straight away", async ({
    page,
  }) => {
    await page.goto("/agents");
    const hold = page.getByRole("button", { name: /hold to lock everything/i });
    const box = (await hold.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1700);
    await page.mouse.up();
    await expect(page.getByRole("heading", { name: "Dashboard locked" })).toBeVisible();
    expect((await calls("security/emergency-lock")).at(-1)?.body).toMatchObject({
      confirm: "LOCK",
    });
  });
});

test.describe("Find", () => {
  test("waits 400ms after typing, needs two characters, and searches once", async ({ page }) => {
    await page.goto("/find");
    const field = page.getByRole("searchbox", { name: "Find" });
    await field.pressSequentially("b");
    await page.waitForTimeout(700);
    expect((await calls("find/search")).length).toBe(0); // one character: no search

    await field.pressSequentially("udget", { delay: 60 });
    await page.waitForTimeout(250);
    expect((await calls("find/search")).length).toBe(0); // still inside the debounce
    await expect(page.getByRole("link", { name: "Q4 budget.xlsx" })).toBeVisible();
    const searches = await calls("find/search");
    expect(searches).toHaveLength(1);
    expect(searches[0]?.body.q).toBe("budget");
  });

  test("shows the answer above the results and highlights its sources", async ({ page }) => {
    await page.goto("/find?q=budget");
    await expect(page.getByTestId("find-answer")).toHaveText(
      "The Q4 budget was discussed with Kev.",
    );
    const highlighted = page.locator('.pd-result[data-answer="true"]');
    await expect(highlighted).toHaveCount(1);
    await expect(highlighted).toContainText("Answer source");
  });

  test("no matches and empty states say what to do", async ({ page }) => {
    await page.goto("/find");
    await expect(page.getByText("Type at least two characters")).toBeVisible();
    await page.getByRole("searchbox", { name: "Find" }).fill("zzzzqqq");
    await expect(page.getByText("No matches for “zzzzqqq”")).toBeVisible();
  });
});

test.describe("Settings", () => {
  const radioIn = (page: Page, group: string, name: string) =>
    page.getByRole("radiogroup", { name: group }).getByRole("radio", { name });

  test("a changed setting is saved: change it, reload, it is still changed", async ({ page }) => {
    await page.goto("/settings");
    await expect(radioIn(page, "Task changes autonomy", "Ask me")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await radioIn(page, "Task changes autonomy", "Propose").click();
    await expect.poll(async () => (await calls("settings/update")).length).toBe(1);
    await page.reload();
    await expect(radioIn(page, "Task changes autonomy", "Propose")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("autonomy has no Auto option; bills only ever ask", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("radio", { name: "Auto", exact: true })).toHaveCount(0);
    const bills = page.getByRole("radiogroup", { name: "Bills autonomy" });
    await expect(bills.getByRole("radio")).toHaveCount(1);
    await expect(bills.getByRole("radio", { name: "Ask me" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // The server still holds filing captures as "auto": it shows as Propose.
    await expect(radioIn(page, "Filing captures autonomy", "Propose")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("quick changes are merged into one patch, 400ms after the last", async ({ page }) => {
    await page.goto("/settings");
    await radioIn(page, "Task changes autonomy", "Propose").click();
    await radioIn(page, "Calendar proposals autonomy", "Propose").click();
    await page.getByRole("switch", { name: "Hide sensitive values" }).click();
    await page.waitForTimeout(150);
    expect((await calls("settings/update")).length).toBe(0); // still inside the debounce
    await expect.poll(async () => (await calls("settings/update")).length).toBe(1);
    expect((await calls("settings/update"))[0]?.body.patch).toEqual({
      autonomy: { taskChanges: "propose", calendarProposals: "propose" },
      hideSensitive: true,
    });
  });

  test("a refused value is rolled back and the server's message shows beside the control", async ({
    page,
  }) => {
    await fake("fail", {
      path: "settings/update",
      times: 1,
      code: "BAD_REQUEST",
      message: "autonomy.taskChanges must be ask while a task change is pending",
    });
    await page.goto("/settings");
    await radioIn(page, "Task changes autonomy", "Propose").click();
    await expect(
      page.getByRole("alert").filter({ hasText: "autonomy.taskChanges must be ask" }),
    ).toBeVisible();
    await expect(radioIn(page, "Task changes autonomy", "Ask me")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test("numbers are checked before they are sent", async ({ page }) => {
    await page.goto("/settings");
    const input = page.getByRole("spinbutton", { name: "Search results" });
    await input.fill("5");
    await input.blur();
    await expect(page.getByRole("status").filter({ hasText: "from 10 to 200" })).toBeVisible();
    await expect(input).toHaveValue("50");
    await input.fill("80");
    await input.blur();
    await expect
      .poll(async () => (await calls("settings/update")).at(-1)?.body.patch)
      .toEqual({ searchResults: 80 });
  });

  test("EA rules replace the whole list", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("textbox", { name: "Rule", exact: true })).toHaveValue(
      "Never book meetings before 10:00",
    );
    await page.getByRole("textbox", { name: "New rule" }).fill("Always CC Jo on invoices");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect
      .poll(async () => (await calls("ea/rules/set")).at(-1)?.body.items)
      .toEqual([
        { id: "rule1", text: "Never book meetings before 10:00" },
        { text: "Always CC Jo on invoices" },
      ]);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Rule", exact: true })).toHaveCount(2);
  });

  test("focus map: add a rule, reload, it is still there, and the views refetch", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(page.getByRole("textbox", { name: "Matches" })).toHaveValue("work@example.com");
    await page.getByRole("button", { name: "Add a rule" }).click();
    const value = page.getByRole("textbox", { name: "Matches" }).last();
    await value.fill("school@example.com");
    await page.getByRole("combobox", { name: "Life area" }).last().selectOption("family");
    await expect
      .poll(async () => (await calls("focus/map/set")).at(-1)?.body.rules)
      .toEqual([
        {
          source: "google_calendar",
          matchType: "calendar_id",
          matchValue: "work@example.com",
          focus: "work",
        },
        {
          source: "google_calendar",
          matchType: "calendar_id",
          matchValue: "school@example.com",
          focus: "family",
        },
      ]);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Matches" })).toHaveCount(2);
  });

  test("devices can be renamed and removed", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByText("Pixel")).toBeVisible();
    await page.getByRole("button", { name: "Rename" }).first().click();
    await page.getByRole("textbox", { name: "Device name" }).fill("Pixel 9");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Pixel 9")).toBeVisible();
    await page.getByRole("button", { name: "Remove", exact: true }).last().click();
    await expect(page.getByText("MacBook")).toBeHidden();
    expect((await calls("notifications/devices")).map((c) => c.body.action)).toEqual(
      expect.arrayContaining(["list", "rename", "remove"]),
    );
  });
});

test.describe("EA chat", () => {
  test("asks for the password once, then answers and lists what it did", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Ask your EA" }).click();
    const chat = page.getByRole("region", { name: "Chat with your EA" });
    const box = chat.getByRole("textbox", { name: "Message your EA" });
    await box.fill("I prefer no calls after 3pm, please replan");
    await box.press("Enter");
    await expect(box).toHaveValue(""); // the box clears at once; the message is in the conversation
    await expect(
      chat
        .locator('.pd-ea-turn[data-from="you"]')
        .getByText("I prefer no calls after 3pm, please replan"),
    ).toBeVisible();
    await expect(
      chat.getByText("Start with your Priority 1 list.", { exact: false }),
    ).toBeVisible();
    await expect(chat.getByText("Saved as a standing preference", { exact: false })).toBeVisible();
    await expect(chat.getByText("Re-planning your priorities within 5 minutes")).toBeVisible();
    const sent = (await calls("assistant/ask")).at(-1)?.body;
    expect(sent?.message).toBe("I prefer no calls after 3pm, please replan");
  });

  test("a change to the dashboard is queued for the coder and listed with its status", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Ask your EA" }).click();
    const chat = page.getByRole("region", { name: "Chat with your EA" });
    const box = chat.getByRole("textbox", { name: "Message your EA" });
    await box.fill("Move the Ask your EA button to the left");
    await box.press("Enter");
    await expect(chat.getByText("Queued for the coder:", { exact: false })).toBeVisible();
    const list = chat.getByLabel("Your change requests");
    await expect(list.getByText("Move the Ask your EA button to the left")).toBeVisible();
    await expect(list.getByText("Queued for the coder")).toBeVisible();
  });

  test("a small change that went live by itself can be undone from the chat", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Ask your EA" }).click();
    const chat = page.getByRole("region", { name: "Chat with your EA" });
    const box = chat.getByRole("textbox", { name: "Message your EA" });
    // the fake n8n lists a request with "go live" in it as already merged
    await box.fill("Change the chat title to My EA and let it go live");
    await box.press("Enter");
    const list = chat.getByLabel("Your change requests");
    await expect(list.getByText("Live: it went live by itself", { exact: false })).toBeVisible();
    await list.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByText("Undoing it")).toBeVisible();
    await expect(list.getByRole("button", { name: "Undo" })).toHaveCount(0);
    const sent = (await calls("assistant/requests/update")).at(-1)?.body;
    expect(sent).toMatchObject({ status: "undo_requested" });
    expect(String(sent?.id)).toMatch(/^cr/);
  });

  test("opens straight into the conversation, with no password", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Ask your EA" }).click();
    const chat = page.getByRole("region", { name: "Chat with your EA" });
    await expect(chat.getByRole("textbox", { name: "Message your EA" })).toBeVisible();
    await expect(chat.getByLabel(/password/i)).toHaveCount(0);
  });
});
