// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { ENDPOINTS } from "@/lib/dash/endpoints";
import { MCP_READ_PATHS, MCP_TOOL_NAMES } from "./tools";
import { MCP_ACTION_PATHS, MCP_ACTION_TOOL_NAMES } from "./write-tools";

const KEY = "k".repeat(40);
const fetchMock = vi.fn();

/** What n8n answers per path; anything else is "not found". */
const N8N: Record<string, unknown> = {
  "settings/get": { timezone: "Europe/London" },
  "calendar/events": {
    range: { start: "", end: "" },
    events: [
      {
        id: "e1",
        title: "Board prep",
        start: "2026-10-12T11:30:00+01:00",
        end: "2026-10-12T12:30:00+01:00",
        allDay: false,
        durationMin: 60,
        attendees: [],
        calendarId: "secret-calendar-id",
      },
    ],
  },
  "tasks/list": {
    counts: { open: 4, waiting: 1, overdue: 1 },
    tasks: [{ id: "t1", title: "Send quote", status: "todo", dueLabel: "Today" }],
  },
  "needs-you/list": {
    count: 1,
    items: [{ id: "n1", kind: "email_draft", title: "Reply to Sam", sourceLabel: "Gmail" }],
  },
  "engine/status": {
    surveyVersion: 2,
    mode: "normal",
    priority1: { ownerHeld: 2, delegatedAwaitingAcknowledgement: 1 },
    sources: [{ source: "gmail", stale: false }],
    pendingCards: 2,
  },
  "cards/list": {
    items: [
      {
        id: 7,
        kind: "delegate_or_keep",
        title: "Pay overdue invoice",
        preview: "Delegate to Ali Khan (Accounts), or keep it?",
        payload: { delegateName: "Ali Khan", options: ["delegate", "keep"] },
      },
      {
        id: 8,
        kind: "p1_path",
        title: "Path forward: quote",
        preview: "Send the revised quote.",
        payload: {
          to: "priya@northwind.com",
          options: ["approve", "reject", "edit"],
          draft: "Hi Priya, attached.",
        },
      },
    ],
    pending: { total: 2, byKind: { delegate_or_keep: 1, p1_path: 1 } },
  },
  "signals/list": {
    range: "today",
    items: [
      {
        id: "gmail:a1",
        receivedAt: "2026-10-12T09:00:00+01:00",
        from: { name: "Priya Shah", email: "priya@northwind.com" },
        subject: "Revised quote",
        priority: "P1",
        urgency: 90,
        importance: 100,
        reason: "Tier A client, deadline today",
        department: "sales",
        delegatedTo: null,
        done: false,
      },
    ],
    counts: { total: 3, P1: 1, P4: 2 },
    nextCursor: null,
  },
  "tasks/create": { id: "t9", title: "Call Sam" },
  "tasks/update": { id: "t1", title: "Send quote", status: "done" },
  "cards/act": { id: 7, status: "decided" },
  "inbox/reply/act": { id: "r1", status: "drafted", taskId: null, taskUrl: null },
  "settings/update": { timezone: "Europe/London" },
  "ea/rules/list": {
    count: 1,
    items: [{ id: "r1", text: "No meetings before 10", createdAt: "", fromCard: null }],
  },
  "ea/rules/set": { count: 2, items: [] },
  "assistant/ask": {
    reply: "Done, I moved it up.",
    actions: [{ type: "replan", text: "Re-rank", status: "queued" }],
  },
  "inbox/digest": {
    summary: "Quiet morning",
    highlights: [],
    counts: { total: 3, important: 1, suggested: 0 },
  },
};

beforeEach(() => {
  vi.stubEnv("MCP_API_KEY", KEY);
  vi.stubEnv("N8N_BASE_URL", "https://n8n.test/webhook");
  vi.stubEnv("DASHBOARD_API_KEY", "dash-key");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url: string) => {
    const path = String(url).split("/dash/")[1] ?? "";
    if (N8N[path] === undefined) {
      return new Response(
        JSON.stringify({ ok: false, error: { code: "NOT_FOUND", message: "no" } }),
        {
          status: 404,
        },
      );
    }
    // The engine endpoints answer with the bare body, like the real ones.
    const bare = [
      "engine/status",
      "cards/list",
      "cards/act",
      "signals/list",
      "delegations/list",
    ].includes(path);
    return new Response(JSON.stringify(bare ? N8N[path] : { ok: true, data: N8N[path], meta: {} }));
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const rpc = (
  body: unknown,
  headers: Record<string, string> = {},
  url = "http://app.test/api/mcp",
) =>
  new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${KEY}`,
      ...headers,
    },
    body: JSON.stringify(body),
  });

interface RpcResult {
  serverInfo: { name: string };
  instructions: string;
  tools: { name: string; annotations: { readOnlyHint: boolean } }[];
  content: { text: string }[];
  isError?: boolean;
}

async function call(method: string, params: unknown = {}, id = 1) {
  const res = await POST(rpc({ jsonrpc: "2.0", id, method, params }));
  expect(res.status).toBe(200);
  return (await res.json()) as { result: RpcResult; error?: unknown };
}

const n8nCalls = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    path: String(url).split("/dash/")[1],
    body: JSON.parse(String((init as RequestInit).body)),
  }));

describe("MCP access", () => {
  it("is closed when no key is configured, or the key is too short", async () => {
    vi.stubEnv("MCP_API_KEY", "");
    expect((await POST(rpc({}))).status).toBe(503);
    vi.stubEnv("MCP_API_KEY", "short");
    expect((await POST(rpc({}, { authorization: "Bearer short" }))).status).toBe(503);
  });

  it("refuses a missing or wrong key", async () => {
    expect((await POST(rpc({}, { authorization: "" }))).status).toBe(401);
    expect((await POST(rpc({}, { authorization: "Bearer nope" }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts the key as a bearer header or as ?key=", async () => {
    const body = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await POST(rpc(body))).status).toBe(200);
    const viaUrl = rpc(body, { authorization: "" }, `http://app.test/api/mcp?key=${KEY}`);
    expect((await POST(viaUrl)).status).toBe(200);
  });
});

describe("MCP tools", () => {
  const init = () =>
    call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });

  it("initializes and says it can act, or is read-only when the server says so", async () => {
    const { result } = await init();
    expect(result.serverInfo.name).toMatch(/dashboard$/);
    expect(result.instructions).toMatch(/act for the owner/);
    expect(result.instructions).toMatch(/never sent/);
    // the owner's data comes from here, not from web search or a guess
    expect(result.instructions).toMatch(/never from web search/);
    vi.stubEnv("MCP_READ_ONLY", "1");
    expect((await init()).result.instructions).toMatch(/Read-only/);
  });

  it("lists the read tools (read-only) and the actions (not)", async () => {
    const { result } = await call("tools/list");
    const tools = result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual(
      [...MCP_TOOL_NAMES, ...MCP_ACTION_TOOL_NAMES].sort(),
    );
    const reads = new Set<string>(MCP_TOOL_NAMES);
    for (const t of tools) expect(t.annotations.readOnlyHint, t.name).toBe(reads.has(t.name));
  });

  it("can never lock, unlock or resume the dashboard", () => {
    for (const p of [...MCP_READ_PATHS, ...MCP_ACTION_PATHS])
      expect(p, p).not.toMatch(/^security\//);
  });

  it("reaches n8n only through read endpoints that the proxy also allows", () => {
    // the setup (survey, team) is readable through the keyed MCP only, never the open browser proxy
    const MCP_ONLY = new Set(["survey/get", "team/list"]);
    for (const p of MCP_READ_PATHS) {
      if (MCP_ONLY.has(p)) expect(ENDPOINTS as readonly string[]).not.toContain(p);
      else expect(ENDPOINTS as readonly string[]).toContain(p);
    }
    const writes = /(act|update|create|set|capture|lock|close-day|scan|reply\/act)$/;
    for (const p of MCP_READ_PATHS) expect(p, p).not.toMatch(writes);
  });

  it("get_my_day is a short briefing built from today's calendar, tasks, decisions and email", async () => {
    const { result } = await call("tools/call", { name: "get_my_day", arguments: {} });
    const out = JSON.parse(result.content[0]!.text);
    expect(out.headline).toMatch(/^1 meeting/);
    expect(out.headline).toContain("4 open tasks (1 overdue)");
    expect(out.tasks.top[0].title).toBe("Send quote");
    expect(out.needsYou.count).toBe(1);
    expect(out.email.summary).toBe("Quiet morning");
    expect(out.forDetail.meetings).toBe("get_calendar");
    // Summary, not a dump: no raw ids or calendar plumbing reach Claude.
    expect(result.content[0]!.text).not.toMatch(/secret-calendar-id|"id"/);
    const paths = n8nCalls().map((c) => c.path);
    expect(paths.sort()).toEqual(
      [
        "calendar/events",
        "cards/list",
        "engine/status",
        "inbox/digest",
        "mailboxes/list",
        "needs-you/list",
        "settings/get",
        "tasks/list",
      ].sort(),
    );
    // What the agent is waiting on, in the briefing and the headline.
    expect(out.agent.decisionsWaiting).toBe(2);
    expect(out.agent.byType).toEqual({ "Delegate or keep": 1, "Reply ready": 1 });
    expect(out.agent.priority1).toEqual({
      yours: 2,
      waitingOnPeopleYouDelegatedTo: 1,
      cleared: false,
    });
    expect(out.headline).toContain("2 decisions waiting for you");
    const cal = n8nCalls().find((c) => c.path === "calendar/events")!;
    expect(cal.body).toMatchObject({ range: "today", tz: "Europe/London", focus: "everything" });
  });

  it("get_agent_decisions lists what the agent needs, with the id and answers to act on", async () => {
    const { result } = await call("tools/call", { name: "get_agent_decisions", arguments: {} });
    const out = JSON.parse(result.content[0]!.text);
    expect(out.waiting).toBe(2);
    expect(out.items[0]).toMatchObject({
      id: 7,
      type: "Delegate or keep",
      suggestedDelegate: "Ali Khan",
      answers: ["delegate", "keep"],
    });
    expect(out.items[1]).toMatchObject({
      type: "Reply ready",
      replyTo: "priya@northwind.com",
      draft: "Hi Priya, attached.",
    });
    expect(result.content[0]!.text).not.toMatch(/delegate_or_keep/);
  });

  it("list_sorted_email says what the agent did with each email", async () => {
    const { result } = await call("tools/call", {
      name: "list_sorted_email",
      arguments: { outcome: "P1" },
    });
    const out = JSON.parse(result.content[0]!.text);
    expect(out.byOutcome).toEqual({ "Priority 1": 1, "Low priority": 2 });
    expect(out.emails[0]).toMatchObject({
      from: "Priya Shah",
      outcome: "Priority 1",
      department: "Sales",
    });
    expect(n8nCalls().find((c) => c.path === "signals/list")!.body).toMatchObject({
      priority: "P1",
    });
  });

  it("get_calendar lists the meetings with local times", async () => {
    const { result } = await call("tools/call", { name: "get_calendar", arguments: {} });
    const out = JSON.parse(result.content[0]!.text);
    expect(out.count).toBe(1);
    expect(out.events[0]).toMatchObject({ id: "e1", title: "Board prep", time: "11:30–12:30" });
    expect(result.content[0]!.text).not.toContain("secret-calendar-id");
    // one mailbox: nothing says which account
    expect(out.events[0].account).toBeUndefined();
  });

  it("says which account an email or meeting is in, once there is more than one", async () => {
    const extra = `mbx${"k".repeat(26)}`;
    const saved = { ...N8N };
    N8N["mailboxes/list"] = {
      items: [
        {
          key: extra,
          email: "work@acme.com",
          provider: "microsoft",
          mail: true,
          calendar: true,
          connected: true,
        },
      ],
      max: 10,
      providers: { google: true, microsoft: true },
    };
    const cal = N8N["calendar/events"] as { events: Record<string, unknown>[] };
    N8N["calendar/events"] = {
      ...cal,
      events: [
        { ...cal.events[0], source: "google_calendar" },
        {
          ...cal.events[0],
          id: `${extra}~ev2`,
          source: "outlook_calendar",
          calendarName: "work@acme.com",
          title: "Supplier call",
        },
      ],
    };
    const sig = N8N["signals/list"] as { items: Record<string, unknown>[] };
    N8N["signals/list"] = {
      ...sig,
      items: [
        { ...sig.items[0], source: "gmail" },
        { ...sig.items[0], id: `outlook:${extra}~m1`, source: "outlook", subject: "PO 118" },
      ],
    };
    N8N["survey/get"] = { settings: {}, version: 1 };
    N8N["team/list"] = { members: [] };
    N8N["find/search"] = {
      answer: null,
      answerSources: [],
      results: [
        { id: "f1", type: "email", source: "outlook", sourceId: `${extra}~m1`, title: "PO 118" },
        { id: "f2", type: "task", source: "twenty", sourceId: "t1", title: "Send quote" },
      ],
    };
    try {
      const calendar = JSON.parse(
        (await call("tools/call", { name: "get_calendar", arguments: {} })).result.content[0]!.text,
      );
      expect(calendar.events.map((e: { account?: string }) => e.account)).toEqual([
        "main Google account",
        "work@acme.com",
      ]);
      const mail = JSON.parse(
        (await call("tools/call", { name: "list_sorted_email", arguments: {} })).result.content[0]!
          .text,
      );
      expect(mail.emails.map((e: { account?: string }) => e.account)).toEqual([
        "main Google account",
        "work@acme.com",
      ]);
      const found = JSON.parse(
        (await call("tools/call", { name: "find", arguments: { q: "PO" } })).result.content[0]!
          .text,
      );
      expect(found.results[0].account).toBe("work@acme.com");
      expect(found.results[1].account).toBeUndefined();
      const setup = JSON.parse(
        (await call("tools/call", { name: "get_setup", arguments: {} })).result.content[0]!.text,
      );
      expect(setup.extraEmailAccounts).toEqual([
        {
          email: "work@acme.com",
          provider: "Outlook",
          connected: true,
          mail: true,
          calendar: true,
        },
      ]);
    } finally {
      for (const k of Object.keys(N8N)) delete N8N[k];
      Object.assign(N8N, saved);
    }
  });

  it("tells Claude to summarise first and offer detail", async () => {
    const init = await call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.result.instructions).toMatch(/short, natural summary/);
    const { result } = await call("tools/list");
    const day = result.tools.find((t) => t.name === "get_my_day") as unknown as {
      description: string;
    };
    expect(day.description).toMatch(/offer detail/);
  });

  it("passes the dashboard key to n8n and never returns it to Claude", async () => {
    const { result } = await call("tools/call", { name: "get_calendar", arguments: {} });
    expect(JSON.stringify(result)).not.toContain("dash-key");
    const headers = (fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Dashboard-Key"]).toBe("dash-key");
  });

  it("reports an error as a tool error, not as data", async () => {
    N8N["tasks/waiting-on"] = undefined;
    const { result } = await call("tools/call", { name: "waiting_on", arguments: {} });
    expect(result.isError).toBe(true);
  });

  it("read-only mode has no tool that can write", async () => {
    vi.stubEnv("MCP_READ_ONLY", "1");
    const { result } = await call("tools/call", {
      name: "create_task",
      arguments: { title: "x" },
    }).catch((e: Error) => ({ result: { isError: true, message: e.message } }));
    expect(result.isError).toBe(true);
    expect(n8nCalls().filter((c) => /create|update|act|lock/.test(c.path ?? ""))).toEqual([]);
    const tools = (await call("tools/list")).result.tools;
    expect(tools.every((t) => t.annotations.readOnlyHint === true)).toBe(true);
  });
});

describe("MCP actions", () => {
  const act = async (name: string, args: Record<string, unknown>) =>
    (await call("tools/call", { name, arguments: args })).result;

  it("adds, changes and completes tasks through the dashboard's own endpoints", async () => {
    await act("create_task", { title: "Call Sam", due: "2026-10-30", notes: "re the quote" });
    await act("update_task", { id: "t1", due: "none", status: "in_progress" });
    await act("complete_task", { id: "t1" });
    expect(n8nCalls().map((c) => [c.path, c.body])).toEqual([
      ["tasks/create", { title: "Call Sam", due: "2026-10-30", notes: "re the quote" }],
      ["tasks/update", { id: "t1", patch: { due: null, status: "in_progress" } }],
      ["tasks/update", { id: "t1", patch: { status: "done" } }],
    ]);
    expect((await act("update_task", { id: "t1" })).isError).toBe(true);
    // Twenty's task has no "waiting" status (live, 23 Oct): refused before n8n
    expect((await act("update_task", { id: "t1", status: "waiting" })).isError).toBe(true);
  });

  it("answers a decision only with one of its own answers", async () => {
    expect((await act("answer_decision", { id: 7, answer: "approve" })).isError).toBe(true);
    expect((await act("answer_decision", { id: 99, answer: "keep" })).isError).toBe(true);
    expect((await act("answer_decision", { id: 8, answer: "edit" })).isError).toBe(true);
    expect(n8nCalls().filter((c) => c.path === "cards/act")).toEqual([]);
    await act("answer_decision", { id: 7, answer: "keep", reason: "not_urgent" });
    await act("answer_decision", { id: 8, answer: "edit", body: "Hi Priya, v2 attached." });
    expect(
      n8nCalls()
        .filter((c) => c.path === "cards/act")
        .map((c) => c.body),
    ).toEqual([
      { id: 7, decision: "keep", reason: "not_urgent" },
      { id: 8, decision: "edit", body: "Hi Priya, v2 attached." },
    ]);
  });

  it("saves a reply as a draft, never sends it", async () => {
    expect((await act("act_on_draft_reply", { id: "r1", decision: "draft" })).isError).toBe(true);
    await act("act_on_draft_reply", { id: "r1", decision: "draft", body: "Thanks!" });
    expect(n8nCalls().at(-1)).toEqual({
      path: "inbox/reply/act",
      body: { id: "r1", decision: "draft", body: "Thanks!" },
    });
    expect((await act("act_on_draft_reply", { id: "r1", decision: "send" })).isError).toBe(true);
  });

  it("adds a rule for the assistant without dropping the others", async () => {
    await act("add_assistant_rule", { text: "Bank email is Priority 1" });
    expect(n8nCalls().at(-1)).toEqual({
      path: "ea/rules/set",
      body: {
        items: [{ id: "r1", text: "No meetings before 10" }, { text: "Bank email is Priority 1" }],
      },
    });
  });

  it("changes only the settings it is given, and refuses a bad time zone", async () => {
    expect((await act("update_settings", { timezone: "Mars/Base" })).isError).toBe(true);
    await act("update_settings", { quietHours: { start: "19:00", end: "08:00" } });
    expect(n8nCalls().at(-1)).toEqual({
      path: "settings/update",
      body: { patch: { quietHours: { start: "19:00", end: "08:00" } } },
    });
  });

  it("brings items from another connector in as signals, and reports duplicates", async () => {
    N8N["signals/add"] = { signalId: "xero:INV-1", duplicate: false, kind: "action", taskId: "t7" };
    const r = await act("add_signal", {
      items: [
        { source: "xero", externalId: "INV-1", title: "Chase INV-1", amount: "AUD 4,200" },
        { source: "xero", externalId: "BAL", title: "Balance low", kind: "info" },
      ],
    });
    const out = JSON.parse(r.content[0]!.text);
    expect(out.added).toBe(2);
    expect(
      n8nCalls()
        .filter((c) => c.path === "signals/add")
        .map((c) => c.body),
    ).toEqual([
      {
        source: "xero",
        externalId: "INV-1",
        title: "Chase INV-1",
        amount: "AUD 4,200",
        kind: "action",
      },
      { source: "xero", externalId: "BAL", title: "Balance low", kind: "info" },
    ]);
    N8N["signals/add"] = { signalId: "xero:INV-1", duplicate: true };
    const again = JSON.parse(
      (await act("add_signal", { items: [{ source: "xero", externalId: "INV-1", title: "x" }] }))
        .content[0]!.text,
    );
    expect(again).toMatchObject({ added: 0, alreadyThere: 1, failed: 0 });
    // a source name with spaces or capitals, or an id with spaces, never reaches n8n
    const before = n8nCalls().length;
    expect(
      (await act("add_signal", { items: [{ source: "Xero Ltd", externalId: "a", title: "x" }] }))
        .isError,
    ).toBe(true);
    expect(
      (await act("add_signal", { items: [{ source: "xero", externalId: "a b", title: "x" }] }))
        .isError,
    ).toBe(true);
    expect(n8nCalls().length).toBe(before);
  });

  it("hands a task to someone on the team, and lists who has what", async () => {
    N8N["tasks/delegate"] = { taskId: "t1-abcdef", delegatedTo: "Ray Fox", noticeDraft: "saved" };
    const r = await act("delegate_task", { taskId: "t1-abcdef", to: "Ray", due: "2026-10-29" });
    expect(JSON.parse(r.content[0]!.text)).toMatchObject({ delegatedTo: "Ray Fox" });
    expect(n8nCalls().at(-1)).toEqual({
      path: "tasks/delegate",
      body: { taskId: "t1-abcdef", to: "Ray", due: "2026-10-29" },
    });
    N8N["delegations/list"] = {
      items: [
        {
          id: 1,
          taskId: "t1-abcdef",
          taskUrl: null,
          signalId: "claude:t1-abcdef",
          title: "Prepare workshop slides",
          delegate: { name: "Ray Fox", email: "ray@example.com" },
          backup: "Eve Lin",
          department: "operations",
          handedOffAt: "2026-10-24T09:00:00+01:00",
          dueAt: "2026-10-29T17:00:00+01:00",
          acknowledgedAt: null,
          lastChaseAt: null,
          nextChaseAt: "2026-10-26T09:00:00+01:00",
          chaseCount: 0,
          status: "handed_off",
        },
        { id: 2, title: "Old one", delegate: { name: "Ali Khan", email: null }, status: "done" },
      ],
    };
    const list = JSON.parse(
      (await call("tools/call", { name: "list_delegations", arguments: {} })).result.content[0]!
        .text,
    );
    expect(list.count).toBe(1);
    expect(list.delegated[0]).toMatchObject({
      title: "Prepare workshop slides",
      to: "Ray Fox",
      backup: "Eve Lin",
      status: "not picked up yet",
      due: "Thu 29 Oct",
    });
    expect(JSON.stringify(list)).not.toContain("ray@example.com");
  });

  it("books, moves and cancels meetings; guests wait until the owner sends the invites", async () => {
    N8N["calendar/schedule"] = { needsConfirmation: true, quietHours: "17:30–09:00" };
    const first = JSON.parse(
      (
        await act("schedule_meeting", {
          title: "Call with Ray",
          start: "2026-10-27T06:00",
          guests: ["Ray"],
        })
      ).content[0]!.text,
    );
    expect(first.needsConfirmation).toBe(true);
    expect(n8nCalls().at(-1)).toEqual({
      path: "calendar/schedule",
      body: {
        op: "create",
        title: "Call with Ray",
        start: "2026-10-27T06:00",
        minutes: 30,
        guests: ["Ray"],
      },
    });
    N8N["calendar/schedule"] = {
      eventId: "ev123456",
      guestsWaiting: ["Ray Fox"],
      invitesSent: false,
    };
    await act("schedule_meeting", {
      title: "Call with Ray",
      start: "2026-10-27T06:00",
      confirm: true,
    });
    expect(n8nCalls().at(-1)!.body).toMatchObject({ op: "create", confirm: true });
    await act("move_meeting", { eventId: "ev123456", start: "2026-10-27T07:00" });
    await act("send_invites", { eventId: "ev123456" });
    await act("cancel_meeting", { eventId: "ev123456" });
    expect(
      n8nCalls()
        .slice(-3)
        .map((c) => c.body),
    ).toEqual([
      { op: "move", eventId: "ev123456", start: "2026-10-27T07:00" },
      { op: "send_invites", eventId: "ev123456" },
      { op: "cancel", eventId: "ev123456" },
    ]);
    // a start that is not a date and time never reaches n8n
    const before = n8nCalls().length;
    expect((await act("schedule_meeting", { title: "x", start: "tomorrow 6am" })).isError).toBe(
      true,
    );
    expect(n8nCalls().length).toBe(before);
  });

  it("makes room for an urgent call: plans a card, carries it out through cards/act, can undo", async () => {
    N8N["urgent/plan"] = { planned: 1, cardId: 12, question: "Move 'Weekly sync' to 14:00?" };
    const plan = JSON.parse(
      (await act("make_room_for_urgent", { signalId: "gmail:abc" })).content[0]!.text,
    );
    expect(plan).toMatchObject({ planned: 1, cardId: 12 });
    expect(n8nCalls().at(-1)).toEqual({
      path: "urgent/plan",
      body: { force: true, signalId: "gmail:abc" },
    });
    await act("undo_urgent", { cardId: 12 });
    expect(n8nCalls().at(-1)).toEqual({ path: "urgent/act", body: { id: 12, decision: "undo" } });
    // sorting email checks for an urgent Priority 1 straight after
    N8N["engine/run"] = { processed: 3 };
    const sorted = JSON.parse((await act("sort_email_now", {})).content[0]!.text);
    expect(sorted).toMatchObject({ sorted: { processed: 3 }, urgent: { planned: 1 } });
  });

  it("changes the setup by merging into the survey, and edits the team without losing anyone", async () => {
    N8N["survey/get"] = {
      settings: {
        tenant: { timezone: "Europe/London", profile: { owner: "Sam" } },
        scoring: { money_threshold: 250, tiers: { A: ["Mark"], B: [] }, goals: ["Grow"] },
        departments: { delegate: { sales: "Ben", hr: "Leo" } },
      },
      version: 5,
    };
    N8N["survey/import"] = { version: 6 };
    N8N["priorities/replan"] = { replanAt: "now" };
    await act("update_setup", {
      changes: {
        scoring: { money_threshold: 500, tiers: { A: ["Mark", "Jane"] } },
        departments: { delegate: { sales: "Lena" } },
      },
    });
    const imported = n8nCalls().find((c) => c.path === "survey/import")!.body.settings;
    expect(imported).toEqual({
      tenant: { timezone: "Europe/London", profile: { owner: "Sam" } },
      scoring: { money_threshold: 500, tiers: { A: ["Mark", "Jane"], B: [] }, goals: ["Grow"] },
      departments: { delegate: { sales: "Lena", hr: "Leo" } },
    });
    expect(n8nCalls().at(-1)!.path).toBe("priorities/replan");

    N8N["team/list"] = {
      members: [{ name: "Ben", email: "u@x.co", department: "sales", active: true }],
    };
    N8N["team/set"] = { count: 2 };
    await act("set_team_member", { name: "Lena", email: "z@x.co", department: "sales" });
    expect(n8nCalls().at(-1)).toEqual({
      path: "team/set",
      body: {
        members: [
          { name: "Ben", email: "u@x.co", department: "sales", active: true },
          { name: "Lena", email: "z@x.co", department: "sales" },
        ],
      },
    });
    await act("set_team_member", { name: "ben", active: false });
    expect(n8nCalls().at(-1)!.body.members[0]).toMatchObject({ name: "Ben", active: false });
    expect((await act("remove_team_member", { name: "Nobody" })).isError).toBe(true);
  });

  it("talks to the assistant in its own chat thread", async () => {
    const r = await act("ask_assistant", { message: "Move the quote up" });
    expect(JSON.parse(r.content[0]!.text).reply).toBe("Done, I moved it up.");
    expect(n8nCalls().at(-1)).toEqual({
      path: "assistant/ask",
      body: { message: "Move the quote up", sessionId: "claude-mcp" },
    });
  });
});
