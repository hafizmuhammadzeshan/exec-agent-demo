import { calls, expect, test } from "./helpers";

const KEY = "mcp-test-key-0123456789-0123456789-abcdef"; // same value as playwright.config.ts
const HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
  authorization: `Bearer ${KEY}`,
};
const rpc = (method: string, params: object = {}) => ({ jsonrpc: "2.0", id: 1, method, params });

test.describe("MCP (Claude connector)", () => {
  test("is closed without the key", async ({ request }) => {
    const res = await request.post("/api/mcp", {
      headers: { ...HEADERS, authorization: "Bearer wrong" },
      data: rpc("tools/list"),
    });
    expect(res.status()).toBe(401);
    expect((await calls()).length).toBe(0);
  });

  test("lists its tools and answers 'what is my day' from the dashboard", async ({ request }) => {
    const list = await request.post("/api/mcp", { headers: HEADERS, data: rpc("tools/list") });
    expect(list.status()).toBe(200);
    const tools = (await list.json()).result.tools as {
      name: string;
      annotations: { readOnlyHint: boolean };
    }[];
    const names = tools.map((t) => t.name);
    expect(names).toContain("get_my_day");
    // It acts for the owner, as the dashboard's buttons do, but never sends email or messages, and
    // never locks. (Calendar invites go out only through send_invites, when the owner says so.)
    expect(names).toContain("create_task");
    expect(tools.find((t) => t.name === "get_my_day")!.annotations.readOnlyHint).toBe(true);
    expect(names.filter((n) => /send|lock|unlock|resume/.test(n))).toEqual(["send_invites"]);

    const day = await request.post("/api/mcp", {
      headers: HEADERS,
      data: rpc("tools/call", { name: "get_my_day", arguments: {} }),
    });
    const out = JSON.parse((await day.json()).result.content[0].text);
    // A short briefing, not the raw lists.
    expect(out.headline).toMatch(/meeting|task/i);
    expect(out.meetings.today).toBeGreaterThan(0);
    expect(out.tasks.open).toBeGreaterThan(0);
    expect(out.forDetail.meetings).toBe("get_calendar");

    const cal = await request.post("/api/mcp", {
      headers: HEADERS,
      data: rpc("tools/call", { name: "get_calendar", arguments: {} }),
    });
    const detail = JSON.parse((await cal.json()).result.content[0].text);
    expect(detail.events[0]).toHaveProperty("time");
    expect(detail.events[0]).toHaveProperty("title");

    const paths = (await calls()).map((c) => c.path);
    expect(paths).toEqual(expect.arrayContaining(["calendar/events", "tasks/list"]));
    // Reading the day changes nothing.
    expect(paths.filter((p) => /(act|update|create|set|capture|lock|scan)$/.test(p))).toEqual([]);
  });
});
