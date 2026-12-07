import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { usageToCsv } from "./csv";
import { ENDPOINTS, isAllowedPath, isFocusAware, timeoutFor } from "./endpoints";
import { DashError, isLocked, shouldRetry } from "./errors";
import {
  addDays,
  daysBetween,
  formatBytes,
  formatDayHeading,
  hhmm,
  mailboxOf,
  realSource,
  sourceName,
} from "./format";
import { dashKey, invalidateDash } from "./keys";
import { deepMerge, leafPaths } from "./merge";
import { blamedPaths } from "./settings";

describe("endpoint registry", () => {
  it("allows exactly the documented endpoints", () => {
    expect(ENDPOINTS).toHaveLength(57);
    for (const p of [
      "mailboxes/list",
      "mailboxes/add",
      "mailboxes/remove",
      "calendar/events",
      "tasks/list",
      "tasks/gantt",
      "tasks/waiting-on",
      "tasks/update",
      "tasks/create",
      "needs-you/list",
      "needs-you/act",
      "glance/stats",
      "journal/close-day",
      "replies/list",
      "inbox/digest",
      "inbox/scan",
      "inbox/act",
      "inbox/reply/act",
      "brain/capture",
      "brain/latest",
      "brain/capture/update",
      "memory/list",
      "files/list",
      "find/search",
      "agents/runs",
      "agents/usage",
      "agents/issues",
      "agents/activity",
      "decisions/list",
      "security/checks",
      "security/emergency-lock",
      "security/status",
      "security/resume",
      "integrations/status",
      "settings/get",
      "settings/update",
      "ea/rules/list",
      "ea/rules/set",
      "notifications/devices",
      "focus/map/get",
      "focus/map/set",
      "telegram/setup",
      "life/overview",
      "engine/budget",
      "priorities/list",
    ]) {
      expect(isAllowedPath(p), p).toBe(true);
    }
  });

  it("rejects anything else", () => {
    for (const p of [
      "",
      "settings",
      "settings/get/",
      "/settings/get",
      "Settings/Get",
      "admin",
      "ea/dictate",
      "agent/chat",
      "settings/get?x=1",
    ]) {
      expect(isAllowedPath(p), p).toBe(false);
    }
  });

  it("timeouts: 60s inbox scan, 30s find and capture, 15s the rest", () => {
    expect(timeoutFor("inbox/scan")).toBe(60_000);
    expect(timeoutFor("inbox/digest")).toBe(15_000);
    expect(timeoutFor("find/search")).toBe(30_000);
    expect(timeoutFor("brain/capture")).toBe(30_000);
    expect(timeoutFor("brain/latest")).toBe(15_000);
    expect(timeoutFor("tasks/list")).toBe(15_000);
  });

  it("knows which endpoints follow the focus filter", () => {
    for (const p of [
      "calendar/events",
      "tasks/list",
      "tasks/gantt",
      "needs-you/list",
      "replies/list",
      "inbox/digest",
      "brain/latest",
      "files/list",
      "find/search",
      "memory/list",
    ]) {
      expect(isFocusAware(p), p).toBe(true);
    }
    for (const p of [
      "settings/get",
      "agents/runs",
      "integrations/status",
      "security/checks",
      "focus/map/get",
      "ea/rules/list",
      "decisions/list",
    ]) {
      expect(isFocusAware(p), p).toBe(false);
    }
  });
});

describe("retry policy", () => {
  const err = (code: ConstructorParameters<typeof DashError>[0]) => new DashError(code, "x");
  it.each(["BAD_REQUEST", "NOT_CONNECTED", "LOCKED", "AUTH", "NOT_FOUND"] as const)(
    "never retries %s",
    (code) => {
      expect(shouldRetry(0, err(code))).toBe(false);
    },
  );
  it.each(["UPSTREAM_ERROR", "INTERNAL"] as const)("retries %s once", (code) => {
    expect(shouldRetry(0, err(code))).toBe(true);
    expect(shouldRetry(1, err(code))).toBe(false);
  });
  it("retries an unknown failure once", () => {
    expect(shouldRetry(0, new Error("boom"))).toBe(true);
    expect(shouldRetry(1, new Error("boom"))).toBe(false);
  });
  it("detects a lock by code or by HTTP 423", () => {
    expect(isLocked(new DashError("LOCKED", "x"))).toBe(true);
    expect(isLocked(new DashError("INTERNAL", "x", undefined, 423))).toBe(true);
    expect(isLocked(new DashError("INTERNAL", "x", undefined, 500))).toBe(false);
    expect(isLocked(new Error("x"))).toBe(false);
  });
});

describe("query keys", () => {
  it("include every param and the time zone", () => {
    const a = dashKey("tasks/list", { view: "list", preset: "all" }, "everything", "UTC");
    const b = dashKey("tasks/list", { view: "board", preset: "all" }, "everything", "UTC");
    const c = dashKey("tasks/list", { view: "list", preset: "all" }, "everything", "Asia/Tokyo");
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it("include focus for focus-aware endpoints only", () => {
    expect(dashKey("tasks/list", {}, "work", "UTC")).toContain("work");
    expect(dashKey("tasks/list", {}, "work", "UTC")).not.toEqual(
      dashKey("tasks/list", {}, "family", "UTC"),
    );
    expect(dashKey("settings/get", {}, "work", "UTC")).toEqual(
      dashKey("settings/get", {}, "family", "UTC"),
    );
  });

  it("invalidates by path prefix", async () => {
    const qc = new QueryClient();
    qc.setQueryData(dashKey("tasks/list", {}, "everything", "UTC"), 1);
    qc.setQueryData(dashKey("tasks/gantt", {}, "everything", "UTC"), 1);
    qc.setQueryData(dashKey("brain/latest", {}, "everything", "UTC"), 1);
    await invalidateDash(qc, "tasks/");
    const stale = qc
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.isInvalidated)
      .map((q) => q.queryKey[1]);
    expect(stale.sort()).toEqual(["tasks/gantt", "tasks/list"]);
  });
});

describe("deepMerge / leafPaths", () => {
  it("merges nested objects and replaces arrays and primitives", () => {
    const base = { a: 1, autonomy: { bills: "ask", email: "ask" }, list: [1, 2] };
    expect(deepMerge(base, { autonomy: { bills: "auto" }, list: [3], b: 2 })).toEqual({
      a: 1,
      b: 2,
      autonomy: { bills: "auto", email: "ask" },
      list: [3],
    });
    expect(base.autonomy.bills).toBe("ask"); // not mutated
  });
  it("skips undefined", () => {
    expect(deepMerge({ a: 1 }, { a: undefined })).toEqual({ a: 1 });
  });
  it("lists the dotted leaf paths of a patch", () => {
    expect(
      leafPaths({
        hideSensitive: true,
        autonomy: { bills: "auto" },
        security: { lockAfterMin: 5 },
      }),
    ).toEqual(["hideSensitive", "autonomy.bills", "security.lockAfterMin"]);
  });
  it("blames the field named in a message, or all fields when none is", () => {
    const paths = ["autonomy.bills", "security.lockAfterMin"];
    expect(blamedPaths(paths, "autonomy.bills is not allowed")).toEqual(["autonomy.bills"]);
    expect(blamedPaths(paths, "lockAfterMin must be one of 5, 10")).toEqual([
      "security.lockAfterMin",
    ]);
    expect(blamedPaths(paths, "Something else")).toEqual(paths);
  });
});

describe("usageToCsv", () => {
  const row = {
    date: "2026-10-01",
    agent: "Librarian",
    model: "gpt",
    inputTokens: 10,
    outputTokens: 2,
    costUsd: 0.5,
  };
  it("writes a header and one line per row", () => {
    expect(usageToCsv([row, row])).toBe(
      "date,agent,model,inputTokens,outputTokens,costUsd\n2026-10-01,Librarian,gpt,10,2,0.5\n2026-10-01,Librarian,gpt,10,2,0.5",
    );
  });
  it("is just the header with no rows", () => {
    expect(usageToCsv([])).toBe("date,agent,model,inputTokens,outputTokens,costUsd");
  });
  it("quotes commas, quotes and newlines", () => {
    expect(
      usageToCsv([{ ...row, agent: 'a,"b"', model: "x\ny" }])
        .split("\n")
        .slice(1)
        .join("\n"),
    ).toBe('2026-10-01,"a,""b""","x\ny",10,2,0.5');
  });
  it("neutralises cells a spreadsheet would run as a formula", () => {
    const line = usageToCsv([{ ...row, agent: "=HYPERLINK(1)", model: "+1", date: "@x" }]).split(
      "\n",
    )[1]!;
    expect(line).toBe("'@x,'=HYPERLINK(1),'+1,10,2,0.5");
  });
  it("keeps negative numbers as numbers", () => {
    expect(usageToCsv([{ ...row, costUsd: -1 }])).toContain(",-1");
  });
});

describe("format helpers", () => {
  it("reads the clock from an ISO string already in the viewer's zone", () => {
    expect(hhmm("2026-10-06T09:30:00+01:00")).toBe("09:30");
  });
  it("adds days without drift across month and year ends", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });
  it("counts whole days between dates", () => {
    expect(daysBetween("2026-10-06", "2026-10-13")).toBe(7);
    expect(daysBetween("2026-10-06", "2026-10-01")).toBe(-5);
    expect(daysBetween("2026-10-25", "2026-10-26")).toBe(1); // across a clock change
  });
  it("names sources", () => {
    expect(sourceName("google_calendar")).toBe("Google Calendar");
    expect(sourceName("twenty")).toBe("Task list");
    expect(sourceName("some_new_source")).toBe("Some New Source");
    expect(sourceName(undefined)).toBeUndefined();
    expect(sourceName("outlook")).toBe("Outlook");
    expect(sourceName("outlook_calendar")).toBe("Outlook Calendar");
    // an extra Google account's mail and events travel the second-mailbox route; the link tells
    expect(realSource("outlook", "https://mail.google.com/mail/u/?authuser=a%40b.com#all/x")).toBe(
      "gmail",
    );
    expect(realSource("outlook", "https://outlook.office.com/mail/id/1")).toBe("outlook");
    expect(realSource("outlook_calendar", "https://www.google.com/calendar/event?eid=1")).toBe(
      "google_calendar",
    );
    expect(realSource("gmail", null)).toBe("gmail");
  });
  it("tells which mailbox an email link is in", () => {
    expect(mailboxOf("https://outlook.live.com/owa/?ItemID=AQMk&exvsurl=1")).toBe("Outlook");
    expect(mailboxOf("https://outlook.office.com/mail/inbox/id/AAMk")).toBe("Outlook");
    expect(mailboxOf("https://mail.google.com/mail/u/0/#inbox/1a14")).toBe("Gmail");
    expect(mailboxOf("https://evil.example/?u=https://outlook.live.com/")).toBe("Gmail");
    expect(mailboxOf(null)).toBe("Gmail");
  });
  it("formats sizes", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(48_200)).toBe("47 KB");
    expect(formatBytes(1_200_000)).toBe("1.1 MB");
  });
  it("formats a day heading for a date-only value", () => {
    expect(formatDayHeading("2026-10-06")).toMatch(/Tue/);
  });
});
