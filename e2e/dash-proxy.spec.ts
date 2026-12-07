import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { calls, expect, fake, test, type Page } from "./helpers";

const KEY = "test-key-not-a-secret";
const JSON_HEADERS = { "content-type": "application/json" };

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

test.describe("the proxy", () => {
  test("every widget calls /api/dash on the app's own origin, never n8n directly", async ({
    page,
  }) => {
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    for (const path of ["/", "/tasks", "/brain", "/agents", "/settings", "/life"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    const dash = urls.filter((u) => u.includes("/api/dash/"));
    expect(dash.length).toBeGreaterThan(20);
    for (const u of dash) expect(new URL(u).origin).toBe("http://127.0.0.1:3100");
    expect(urls.filter((u) => u.includes(":4100") || u.includes("/webhook/"))).toEqual([]);
  });

  test("the dashboard key never reaches the browser", async ({ page }) => {
    const bodies: string[] = [];
    const headers: string[] = [];
    page.on("response", async (r) => {
      headers.push(JSON.stringify(await r.allHeaders()));
      if (r.url().includes("/api/dash/")) bodies.push(await r.text().catch(() => ""));
    });
    const requestHeaders: string[] = [];
    page.on("request", async (r) => requestHeaders.push(JSON.stringify(await r.allHeaders())));
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const html = await page.content();

    expect(html).not.toContain(KEY);
    expect(bodies.join("")).not.toContain(KEY);
    expect(headers.join("")).not.toContain(KEY);
    expect(requestHeaders.join("").toLowerCase()).not.toContain("x-dashboard-key");

    // ...and it is not in any client bundle.
    const leaks: string[] = [];
    for (const file of walk(join(process.cwd(), ".next", "static"))) {
      if (/\.(js|css|html|json|map)$/.test(file) && readFileSync(file, "utf8").includes(KEY))
        leaks.push(file);
    }
    expect(leaks).toEqual([]);
  });

  test("the key is sent to n8n, and only by the server", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const log = await calls();
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((c) => c.authed)).toBe(true);
  });

  test("only allow-listed paths are forwarded", async ({ request }) => {
    const unknown = await request.post("/api/dash/not/a/real/endpoint", {
      data: {},
      headers: JSON_HEADERS,
    });
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect((await calls()).filter((c) => c.path.includes("not/a/real"))).toEqual([]);

    const get = await request.get("/api/dash/settings/get");
    expect(get.status()).toBe(405);
  });

  test("refuses cross-site and non-JSON posts, which a malicious page could send", async ({
    request,
  }) => {
    const text = await request.post("/api/dash/security/emergency-lock", {
      data: '{"confirm":"LOCK"}',
      headers: { "content-type": "text/plain" },
    });
    expect(text.status()).toBe(415);
    const cross = await request.post("/api/dash/security/emergency-lock", {
      data: { confirm: "LOCK" },
      headers: { ...JSON_HEADERS, "sec-fetch-site": "cross-site" },
    });
    expect(cross.status()).toBe(403);
    expect((await calls("security/emergency-lock")).length).toBe(0);
  });

  test("passes n8n's status and JSON body through unchanged", async ({ request }) => {
    const missing = await request.post("/api/dash/tasks/update", {
      data: { id: "nope", patch: { status: "done" } },
      headers: JSON_HEADERS,
    });
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "No such task" },
    });

    const bad = await request.post("/api/dash/brain/capture", {
      data: { text: "  ", via: "typed" },
      headers: JSON_HEADERS,
    });
    expect(bad.status()).toBe(400);
    expect((await bad.json()).error).toMatchObject({
      code: "BAD_REQUEST",
      message: "text is required",
    });

    const ok = await request.post("/api/dash/settings/get", { data: {}, headers: JSON_HEADERS });
    expect(ok.status()).toBe(200);
    const body = await ok.json();
    expect(body.ok).toBe(true);
    expect(body.meta.fetchedAt).toBeTruthy();
  });

  test("a rejected key becomes an AUTH envelope, and the UI says so without leaking anything", async ({
    page,
    request,
  }) => {
    await fake("state", { rejectKey: true });
    const res = await request.post("/api/dash/settings/get", { data: {}, headers: JSON_HEADERS });
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "AUTH", message: "Dashboard key rejected" },
    });

    await page.goto("/");
    // Production build: the "key is wrong" hint is dev-only, so users get the generic message.
    await expect(page.getByText("Couldn't load this").first()).toBeVisible();
    await expect(page.getByText("Dashboard key is wrong")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry" }).first()).toBeVisible();
  });

  test("n8n being down is a typed upstream error", async ({ request }) => {
    await fake("fail", {
      path: "settings/get",
      times: 1,
      code: "UPSTREAM_ERROR",
      message: "n8n is down",
    });
    const res = await request.post("/api/dash/settings/get", { data: {}, headers: JSON_HEADERS });
    expect(res.status()).toBe(502);
    expect(await res.json()).toMatchObject({ ok: false, error: { code: "UPSTREAM_ERROR" } });
  });
});

test.describe("every call carries tz and focus", () => {
  test("tz is the viewer's time zone and focus follows the filter", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const tz = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const first = await calls();
    expect(first.length).toBeGreaterThan(5);
    for (const c of first) {
      expect(c.body.tz, c.path).toBe(tz);
      expect(c.body.focus, c.path).toBe("everything");
    }
    await page.getByRole("button", { name: "Work" }).click();
    await expect.poll(async () => (await calls("tasks/list")).at(-1)?.body.focus).toBe("work");
  });
});

async function focusIs(path: string, focus: string) {
  await expect
    .poll(async () => (await calls(path)).at(-1)?.body.focus, { message: path })
    .toBe(focus);
}

test.describe("switching focus refetches what is focus-aware", () => {
  test("Today: calendar, tasks, needs-you, replies", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    await page.getByRole("button", { name: "Family" }).click();
    for (const path of ["calendar/events", "tasks/list", "needs-you/list", "replies/list"]) {
      await focusIs(path, "family");
    }
    // The server filtered: only the family item is left.
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeHidden();
    await expect(page.getByText("Confirm dentist moved to Thursday")).toBeVisible();
  });

  test("Brain: latest, memory, files", async ({ page }) => {
    await page.goto("/brain");
    await page.getByRole("button", { name: "Work" }).click();
    for (const path of ["brain/latest", "memory/list"]) await focusIs(path, "work");
    await expect(page.getByText("Pick up the birthday present")).toBeHidden();
  });

  test("Find", async ({ page }) => {
    await page.goto("/find?q=budget");
    await expect(page.getByRole("link", { name: "Q4 budget.xlsx" })).toBeVisible();
    await page.getByRole("button", { name: "Personal" }).click();
    await focusIs("find/search", "personal");
    await expect(page.getByRole("link", { name: "Q4 budget.xlsx" })).toBeHidden();
  });

  test("the choice survives navigating to another page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Work" }).click();
    await page.getByRole("link", { name: "Tasks" }).click();
    await expect(page.getByRole("button", { name: "Work" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await focusIs("tasks/list", "work");
  });

  test("things that are not focus-aware are not refetched", async ({ page }) => {
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    const before = (await calls("settings/get")).length;
    await page.getByRole("button", { name: "Work" }).click();
    await page.waitForTimeout(400);
    expect((await calls("settings/get")).length).toBe(before);
  });
});

const NOT_CONNECTED_ALL = ["google_calendar", "twenty", "gmail", "dropbox"];

test.describe("not connected yet", () => {
  test("Today: calendar, tasks and replies say so and name the source, without a crash", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await fake("state", { disconnected: NOT_CONNECTED_ALL });
    await page.goto("/");
    await expect(page.getByText("Google Calendar isn't connected").first()).toBeVisible();
    await expect(page.getByText("Task list isn't connected")).toBeVisible();
    await expect(page.getByText("Gmail isn't connected")).toHaveCount(4); // replies, inbox, draft replies, suggested tasks
    // Known up front from integrations/status, and confirmed by each widget's own (single, unretried) call.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1200); // longer than a retry delay
    for (const path of ["calendar/events", "tasks/list", "replies/list", "inbox/digest"]) {
      expect((await calls(path)).length, path).toBe(1);
    }
    // The connected parts still work.
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Brain: files; Agents: issues; Tasks: every card", async ({ page }) => {
    await fake("state", { disconnected: [...NOT_CONNECTED_ALL, "openai"] });
    await page.goto("/brain");
    // Files is dimmed as coming soon and never asks Dropbox; Latest in and Memory carry on.
    await expect(page.getByText("Files are coming soon")).toBeVisible();
    expect((await calls("files/list")).length).toBe(0);
    await page.goto("/agents");
    await expect(page.getByText("OpenAI isn't connected")).toBeVisible();
    await page.goto("/tasks");
    await expect(page.getByText("Task list isn't connected").first()).toBeVisible();
    await expect(page.getByText("Task list isn't connected")).toHaveCount(3); // list, waiting on, gantt preview
  });

  test("a NOT_CONNECTED answer (not known in advance) names error.source and is not retried", async ({
    page,
  }) => {
    await fake("fail", {
      path: "calendar/events",
      times: 5,
      code: "NOT_CONNECTED",
      source: "google_calendar",
    });
    await page.goto("/");
    await expect(page.getByText("Google Calendar isn't connected").first()).toBeVisible();
    await page.waitForTimeout(1500); // longer than the retry delay
    expect((await calls("calendar/events")).length).toBe(1);
  });

  test("a wrong status does not hide working data: the widget's own answer wins", async ({
    page,
  }) => {
    // integrations/status claims everything is disconnected, but the endpoints work (the real n8n did this).
    await fake("state", { falseStatus: NOT_CONNECTED_ALL });
    await page.goto("/");
    await expect(page.getByText("Deep work").first()).toBeVisible();
    await expect(page.getByText("Set up Zapier integrations")).toBeVisible();
    await expect(page.getByText("Re: Q4 budget")).toBeVisible();
    await expect(page.getByText("Not connected yet")).toHaveCount(0);
    // The Portals tiles do report what the status says.
    await page.goto("/agents");
    await expect(page.locator(".pd-portal", { hasText: "Google Calendar" })).toContainText(
      "Not connected",
    );
  });

  test("Life always says so", async ({ page }) => {
    await page.goto("/life");
    await expect(page.getByText("Not connected yet")).toBeVisible();
    await expect(page.getByText("Life isn't connected")).toBeVisible();
  });

  test("Find notes which sources it skipped", async ({ page }) => {
    await fake("state", { disconnected: ["gmail", "dropbox"] });
    await page.goto("/find?q=budget");
    await expect(page.getByTestId("skipped-sources")).toContainText("Gmail");
    await expect(page.getByTestId("skipped-sources")).toContainText("Files");
  });
});

test.describe("errors, retries, loading and warnings", () => {
  test("an upstream error is retried once, then the data appears", async ({ page }) => {
    await fake("fail", { path: "needs-you/list", times: 1, code: "UPSTREAM_ERROR" });
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible({
      timeout: 10_000,
    });
    expect((await calls("needs-you/list")).length).toBe(2);
  });

  test("a persistent error shows a small inline message with Retry, and Retry recovers", async ({
    page,
  }) => {
    await fake("fail", {
      path: "needs-you/list",
      times: 5,
      code: "INTERNAL",
      message: "Workflow crashed",
    });
    await page.goto("/");
    const card = page.locator(".pd-section", { hasText: /^Needs you/ });
    await expect(card.getByText("Couldn't load this")).toBeVisible({ timeout: 10_000 });
    await expect(card.getByText("Workflow crashed")).toBeVisible();
    expect((await calls("needs-you/list")).length).toBe(2); // one retry, no more
    await fake("reset");
    await card.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
  });

  test("a slow card shows skeleton rows, not a spinner or a blank", async ({ page }) => {
    await page.route("**/api/dash/needs-you/list", async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    await page.goto("/");
    const card = page.locator(".pd-section", { hasText: /^Needs you/ });
    await expect(card.locator(".pd-skel").first()).toBeVisible();
    await expect(card.getByText("Approve reply to Kev about Q4 budget")).toBeVisible({
      timeout: 10_000,
    });
    await expect(card.locator(".pd-skel")).toHaveCount(0);
  });

  test("meta.warning shows as a subtle note, not an error", async ({ page }) => {
    await fake("state", { warning: "Showing cached data" });
    await page.goto("/");
    await expect(page.getByTestId("meta-note").first()).toHaveText("Showing cached data");
    await expect(page.getByText("Couldn't load this")).toHaveCount(0);
  });

  test("hide-sensitive masks money", async ({ page, request }) => {
    await request.post("/api/dash/settings/update", {
      data: { patch: { hideSensitive: true } },
      headers: JSON_HEADERS,
    });
    await page.goto("/life"); // the glance figures live here now; Today no longer shows them
    await expect(page.locator(".pd-stat", { hasText: "Money" })).toContainText("••••");
    expect((await calls("glance/stats")).at(-1)?.body.hideSensitive).toBe(true);
  });
});

test.describe("locked", () => {
  const lockedScreen = (page: Page) => page.getByRole("heading", { name: "Dashboard locked" });

  test("a 423 on load shows the locked screen and stops all polling", async ({ page }) => {
    await fake("state", { locked: true });
    await page.goto("/");
    await expect(lockedScreen(page)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    // Nothing behind the lock was asked: only the status call that found it locked.
    expect((await calls()).map((c) => c.path)).toEqual(["security/status"]);
    const settled = (await calls()).length;
    await page.waitForTimeout(2500);
    expect((await calls()).length).toBe(settled);
  });

  test("a 423 in the middle of using it locks the screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    await fake("state", { locked: true });
    await page.getByRole("button", { name: "Work" }).click(); // triggers refetches
    await expect(lockedScreen(page)).toBeVisible();
  });

  test("a 423 from a write locks it too", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
    await fake("state", { locked: true });
    await page.getByRole("checkbox", { name: "Complete Order R1 indicators" }).click();
    await expect(lockedScreen(page)).toBeVisible();
  });

  test("settings.locked also shows it", async ({ page }) => {
    await fake("state", { settingsLocked: true });
    await page.goto("/");
    await expect(lockedScreen(page)).toBeVisible();
  });

  test("Check again stays locked until it is unlocked in n8n, then returns to the dashboard", async ({
    page,
  }) => {
    await fake("state", { locked: true });
    await page.goto("/");
    await expect(lockedScreen(page)).toBeVisible();
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(page.getByText("Still locked.")).toBeVisible();
    await fake("state", { locked: false });
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(lockedScreen(page)).toHaveCount(0);
    await expect(page.getByText("Approve reply to Kev about Q4 budget")).toBeVisible();
  });
});

// The fake n8n plays the real one: it never checks the password, so these also prove that the
// dashboard's server did before it asked. Never run against the real n8n: it would lock the real one.
test.describe("unlock and resume", () => {
  const PASSWORD = "u9Kd-3Qx"; // playwright.config.ts gives the server the same value
  const lockedScreen = (page: Page) => page.getByRole("heading", { name: "Dashboard locked" });
  const pausedScreen = (page: Page) => page.getByRole("heading", { name: "Agents are paused" });
  const unlockButton = (page: Page) => page.getByRole("button", { name: "Unlock", exact: true });
  const dashboard = (page: Page) => page.getByText("Approve reply to Kev about Q4 budget");

  test("a wrong password is refused and never reaches n8n; the right one unlocks but leaves the agents paused", async ({
    page,
  }) => {
    await fake("state", { locked: true, agentsPaused: true });
    await page.goto("/");
    await expect(lockedScreen(page)).toBeVisible();

    await page.getByLabel("Unlock password").fill("not-the-password");
    await unlockButton(page).click();
    await expect(page.getByText(/That password isn't right/)).toBeVisible();
    expect(await calls("security/unlock")).toHaveLength(0);

    await page.getByLabel("Unlock password").fill(PASSWORD);
    await unlockButton(page).click();
    await expect(pausedScreen(page)).toBeVisible();
    await expect(page.getByText("3 agents are stopped.")).toBeVisible();
    await expect(dashboard(page)).toHaveCount(0);

    const unlock = await calls("security/unlock");
    expect(unlock).toHaveLength(1);
    expect(unlock[0]!.body).toEqual({ confirm: "UNLOCK" }); // n8n never sees the password
    expect(JSON.stringify(await calls())).not.toContain(PASSWORD);
  });

  test("Resume all agents publishes them again and returns to the dashboard", async ({ page }) => {
    await fake("state", { agentsPaused: true });
    await page.goto("/");
    await expect(pausedScreen(page)).toBeVisible();
    await page.getByRole("button", { name: "Resume all agents" }).click();
    await expect(pausedScreen(page)).toHaveCount(0);
    await expect(dashboard(page)).toBeVisible();
    expect((await calls("security/resume")).at(-1)?.body).toMatchObject({ confirm: "RESUME" });
  });

  test("agents that don't start are named, stay waiting, and Try again resumes only them", async ({
    page,
  }) => {
    await fake("state", { agentsPaused: true, resumeFails: ["DASH · Calendar"] });
    await page.goto("/");
    await page.getByRole("button", { name: "Resume all agents" }).click();
    await expect(page.getByText("These didn't start. Try again:")).toBeVisible();
    await expect(page.getByText(/DASH · Calendar: /)).toBeVisible();
    await expect(pausedScreen(page)).toBeVisible();

    await fake("state", { resumeFails: [] });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(pausedScreen(page)).toHaveCount(0);
    await expect(dashboard(page)).toBeVisible();
  });

  test("a paused dashboard shows the paused screen on load and stops all polling", async ({
    page,
  }) => {
    await fake("state", { agentsPaused: true });
    await page.goto("/");
    await expect(pausedScreen(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    // The unpublished workflows were never called: only the status call that found them paused.
    expect((await calls()).map((c) => c.path)).toEqual(["security/status"]);
    const settled = (await calls()).length;
    await page.waitForTimeout(2500);
    expect((await calls()).length).toBe(settled);
  });

  test("agents paused from another device flip the screen when a call finds them unpublished", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(dashboard(page)).toBeVisible();
    await fake("state", { agentsPaused: true }); // flag off, workflows unpublished: calls answer 404
    await page.getByRole("button", { name: "Work" }).click(); // triggers refetches
    await expect(pausedScreen(page)).toBeVisible();
  });

  test("the unlock path is guarded on the server: no password, wrong password and cross-site posts never reach n8n", async ({
    request,
  }) => {
    const none = await request.post("/api/dash/security/unlock", {
      data: {},
      headers: JSON_HEADERS,
    });
    expect(none.status()).toBe(400);
    const wrong = await request.post("/api/dash/security/unlock", {
      data: { password: "definitely-not-it" },
      headers: JSON_HEADERS,
    });
    expect(wrong.status()).toBe(403);
    const cross = await request.post("/api/dash/security/unlock", {
      data: { password: PASSWORD },
      headers: { ...JSON_HEADERS, "sec-fetch-site": "cross-site" },
    });
    expect(cross.status()).toBe(403);
    expect((await calls("security/unlock")).length).toBe(0);

    await fake("state", { locked: true });
    const right = await request.post("/api/dash/security/unlock", {
      data: { password: PASSWORD },
      headers: JSON_HEADERS,
    });
    expect(right.status()).toBe(200);
    expect(await right.json()).toMatchObject({ ok: true, data: { locked: false } });
    expect((await calls("security/unlock")).length).toBe(1);
  });

  test("the password is not in the page or in any client bundle", async ({ page }) => {
    await page.goto("/");
    expect(await page.content()).not.toContain(PASSWORD);
    const leaks: string[] = [];
    for (const file of walk(join(process.cwd(), ".next", "static"))) {
      if (/\.(js|css|html|json|map)$/.test(file) && readFileSync(file, "utf8").includes(PASSWORD))
        leaks.push(file);
    }
    expect(leaks).toEqual([]);
  });
});
