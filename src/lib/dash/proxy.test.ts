import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENDPOINTS, isAllowedPath } from "./endpoints";
import { handleDashRequest, resetChatRate } from "./proxy";
import { resetUnlockThrottle } from "./unlock";

const fetchMock = vi.fn();
const SECRET = "s3cret-key-value";

function post(body: unknown = {}, headers: Record<string, string> = {}) {
  return new Request("http://app.test/api/dash/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const upstream = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("N8N_BASE_URL", "https://n8n.example.com/webhook/");
  vi.stubEnv("DASHBOARD_API_KEY", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  vi.restoreAllMocks();
});

describe("forwarding", () => {
  it("POSTs to ${N8N_BASE_URL}/dash/<path> with the key and the same JSON body", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    await handleDashRequest(["tasks", "list"], post({ view: "list", tz: "UTC" }));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/dash/tasks/list");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Dashboard-Key"]).toBe(SECRET);
    expect(JSON.parse(init.body)).toEqual({ view: "list", tz: "UTC" });
    expect(init.cache).toBe("no-store");
  });

  it("passes n8n's status and JSON through unchanged", async () => {
    const payload = { ok: false, error: { code: "LOCKED", message: "Locked" } };
    fetchMock.mockResolvedValue(upstream(payload, 423));
    const res = await handleDashRequest(["settings", "get"], post());
    expect(res.status).toBe(423);
    expect(await res.json()).toEqual(payload);
  });

  it("never caches", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    const res = await handleDashRequest(["settings", "get"], post());
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("an empty body is sent as {}", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    await handleDashRequest(["settings", "get"], post(""));
    expect(fetchMock.mock.calls[0]![1].body).toBe("{}");
  });

  it("the key is never in anything returned to the browser", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: { hello: 1 }, meta: {} }));
    const res = await handleDashRequest(["settings", "get"], post());
    const everything = JSON.stringify([...res.headers.entries()]) + (await res.text());
    expect(everything).not.toContain(SECRET);
  });
});

describe("Gmail is draft-only", () => {
  it("refuses a send decision and never calls n8n", async () => {
    const res = await handleDashRequest(
      ["inbox", "reply", "act"],
      post({ id: "7", decision: "send", body: "Hi" }),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json).toMatchObject({ ok: false, error: { code: "BAD_REQUEST", source: "gmail" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["draft", "log", "reject"])("forwards %s", async (decision) => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    const res = await handleDashRequest(["inbox", "reply", "act"], post({ id: "7", decision }));
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("the allow-list", () => {
  it.each([
    [["nope"]],
    [["settings"]],
    [["settings", "get", "extra"]],
    [["settings", "..", "update"]],
    [["..", "..", "admin"]],
    [["tasks", "list", ""]],
    [[]],
  ])("404s %j and never calls n8n", async (segments) => {
    const res = await handleDashRequest(segments, post());
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("auth and bad upstream answers", () => {
  const AUTH = { ok: false, error: { code: "AUTH", message: "Dashboard key rejected" } };

  it.each([401, 403])("a %i from n8n becomes the AUTH envelope", async (status) => {
    fetchMock.mockResolvedValue(upstream({ message: "Unauthorized" }, status));
    const res = await handleDashRequest(["settings", "get"], post());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(AUTH);
  });

  it("a non-JSON body from n8n becomes the AUTH envelope", async () => {
    fetchMock.mockResolvedValue(upstream("<html>Login</html>", 200));
    const res = await handleDashRequest(["settings", "get"], post());
    expect(await res.json()).toEqual(AUTH);
  });

  it("a missing key is rejected without calling n8n", async () => {
    vi.stubEnv("DASHBOARD_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await handleDashRequest(["settings", "get"], post());
    expect(await res.json()).toEqual(AUTH);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a missing base URL is an INTERNAL error", async () => {
    vi.stubEnv("N8N_BASE_URL", "");
    const res = await handleDashRequest(["settings", "get"], post());
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: { code: "INTERNAL" } });
  });
});

describe("engine endpoints (bare bodies)", () => {
  it("wraps a bare success body in the usual envelope and lifts nextCursor into meta", async () => {
    fetchMock.mockResolvedValue(
      upstream({ items: [{ id: "gmail:1" }], counts: {}, nextCursor: "25" }),
    );
    const res = await handleDashRequest(["signals", "list"], post({ range: "today" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.items).toEqual([{ id: "gmail:1" }]);
    expect(body.meta.nextCursor).toBe("25");
    expect(body.meta.source).toBe("engine");
  });

  it("a card answer goes to DASH · Urgent first, and on to cards/act unless it is an urgent card", async () => {
    const paths = () => fetchMock.mock.calls.map(([u]) => String(u).split("/dash/")[1]);
    // another kind of card: urgent/act passes it through
    fetchMock
      .mockResolvedValueOnce(upstream({ ok: true, data: { passThrough: true } }))
      .mockResolvedValueOnce(upstream({ id: 7, status: "decided" }));
    const res = await handleDashRequest(["cards", "act"], post({ id: 7, decision: "keep" }));
    expect(paths()).toEqual(["urgent/act", "cards/act"]);
    expect((await res.json()).ok).toBe(true);
    // an urgent card: carried out there, never sent to the engine
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(upstream({ ok: true, data: { cardId: 9, decision: "do" } }));
    const urgent = await handleDashRequest(["cards", "act"], post({ id: 9, decision: "do" }));
    expect(paths()).toEqual(["urgent/act"]);
    expect(await urgent.json()).toMatchObject({ ok: true, data: { decision: "do" } });
    // a server without DASH · Urgent (its webhook is a 404): straight on to cards/act
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(upstream({ message: "webhook not registered" }, 404))
      .mockResolvedValueOnce(upstream({ id: 7, status: "decided" }));
    await handleDashRequest(["cards", "act"], post({ id: 7, decision: "keep" }));
    expect(paths()).toEqual(["urgent/act", "cards/act"]);
  });

  it("an empty card list (no email sorted yet: n8n answers 200 with no body) is no cards", async () => {
    fetchMock.mockResolvedValue(upstream("", 200));
    const res = await handleDashRequest(["cards", "list"], post({ status: "pending" }));
    expect(await res.json()).toMatchObject({
      ok: true,
      data: { items: [], pending: { total: 0, byKind: {} } },
    });
    // anywhere else an empty answer still means something is wrong
    fetchMock.mockResolvedValue(upstream("", 200));
    const other = await handleDashRequest(["settings", "get"], post());
    expect(await other.json()).toMatchObject({ ok: false, error: { code: "AUTH" } });
  });

  it("turns { error: { code, message } } into a failed envelope with the same status", async () => {
    // a fresh answer per call (urgent/act is asked first, then cards/act)
    fetchMock.mockImplementation(async () =>
      upstream(
        { error: { code: "BAD_REQUEST", message: "This card was already decided (not_p1)" } },
        400,
      ),
    );
    const res = await handleDashRequest(["cards", "act"], post({ id: 33, decision: "not_p1" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: {
        code: "BAD_REQUEST",
        message: "This card was already decided (not_p1)",
        source: "engine",
      },
    });
  });

  it("maps the engine's UPSTREAM code onto the app's UPSTREAM_ERROR", async () => {
    // a fresh answer per call (urgent/act is asked first, then cards/act)
    fetchMock.mockImplementation(async () =>
      upstream({ error: { code: "UPSTREAM", message: "Twenty failed" } }, 502),
    );
    const res = await handleDashRequest(["cards", "act"], post({ id: 1, decision: "keep" }));
    expect((await res.json()).error.code).toBe("UPSTREAM_ERROR");
  });

  it("leaves a response that already has the envelope alone", async () => {
    const enveloped = { ok: true, data: { items: [] }, meta: { fetchedAt: "x" } };
    fetchMock.mockResolvedValue(upstream(enveloped));
    const res = await handleDashRequest(["cards", "list"], post({}));
    expect(await res.json()).toEqual(enveloped);
  });

  it("does not touch other endpoints", async () => {
    const bare = { tasks: [] };
    fetchMock.mockResolvedValue(upstream(bare));
    const res = await handleDashRequest(["tasks", "list"], post({}));
    expect(await res.json()).toEqual(bare);
  });

  it("gives engine/run 90 seconds, more than the other endpoints", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValue(upstream({ processed: 0 }));
    await handleDashRequest(["engine", "run"], post({}));
    expect(spy).toHaveBeenCalledWith(90_000);
  });
});

describe("timeouts", () => {
  const timeoutSpy = () => vi.spyOn(AbortSignal, "timeout");

  it.each([
    ["inbox/scan", 60_000],
    ["security/emergency-lock", 60_000],
    ["security/resume", 60_000],
    ["security/status", 15_000],
    ["agents/runs", 45_000],
    ["agents/usage", 15_000],
    ["find/search", 30_000],
    ["brain/capture", 30_000],
    ["tasks/list", 15_000],
    ["settings/update", 15_000],
  ])("%s waits %ims", async (path, ms) => {
    const spy = timeoutSpy();
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    await handleDashRequest(path.split("/"), post());
    expect(spy).toHaveBeenCalledWith(ms);
  });

  it("a timeout is a 504 UPSTREAM_ERROR 'Timed out'", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    fetchMock.mockRejectedValue(timeout);
    const res = await handleDashRequest(["tasks", "list"], post());
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({
      ok: false,
      error: { code: "UPSTREAM_ERROR", message: "Timed out" },
    });
  });

  it("n8n being unreachable is a 502 UPSTREAM_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await handleDashRequest(["tasks", "list"], post());
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "UPSTREAM_ERROR" } });
  });
});

describe("cross-site protection", () => {
  it("refuses a non-JSON content type", async () => {
    const req = new Request("http://app.test/x", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    const res = await handleDashRequest(["security", "emergency-lock"], req);
    expect(res.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses cross-site fetches", async () => {
    const res = await handleDashRequest(
      ["security", "emergency-lock"],
      post({ confirm: "LOCK" }, { "sec-fetch-site": "cross-site" }),
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows same-origin and none (address bar / tools)", async () => {
    fetchMock.mockImplementation(async () => upstream({ ok: true, data: {}, meta: {} }));
    for (const site of ["same-origin", "none"]) {
      const res = await handleDashRequest(
        ["settings", "get"],
        post({}, { "sec-fetch-site": site }),
      );
      expect(res.status).toBe(200);
    }
  });

  it("refuses a body that is not JSON", async () => {
    const res = await handleDashRequest(["settings", "get"], post("{nope"));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the unlock password", () => {
  const PASSWORD = "v7Rk-2Mq";
  const unlock = (body: unknown, headers: Record<string, string> = {}) =>
    handleDashRequest(["security", "unlock"], post(body, headers));

  beforeEach(() => {
    vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", PASSWORD);
    resetUnlockThrottle();
  });

  it("is not a generic endpoint: the proxy can't forward it without the check", () => {
    expect(ENDPOINTS as readonly string[]).not.toContain("security/unlock");
    expect(isAllowedPath("security/unlock")).toBe(false);
  });

  it("asks n8n to unlock with the right password, and sends n8n only `confirm`, never the password", async () => {
    fetchMock.mockResolvedValue(
      upstream({ ok: true, data: { locked: false, agentsPaused: true, waiting: [] }, meta: {} }),
    );
    const res = await unlock({ password: PASSWORD, tz: "UTC", focus: "everything" });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/dash/security/unlock");
    expect(init.headers["X-Dashboard-Key"]).toBe(SECRET);
    expect(init.body).toBe('{"confirm":"UNLOCK"}');
    expect(await res.text()).not.toContain(PASSWORD);
  });

  it.each([
    ["no password", {}, 400],
    ["a blank password", { password: "  " }, 400],
    ["a wrong password", { password: "wrong-password-here" }, 403],
    ["a non-string password", { password: 12345678901234 }, 400],
  ])("%s never calls n8n", async (_name, body, status) => {
    const res = await unlock(body);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ ok: false, error: { code: "BAD_REQUEST" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says how many tries are left, then pauses with 429 and Retry-After", async () => {
    const first = await unlock({ password: "wrong-password-here" });
    expect((await first.json()).error.message).toBe("That password isn't right. 4 tries left.");
    for (let i = 0; i < 3; i++) await unlock({ password: "wrong-password-here" });
    const fifth = await unlock({ password: "wrong-password-here" });
    expect(fifth.status).toBe(429);
    expect(fifth.headers.get("retry-after")).toBe("300");
    expect((await fifth.json()).error.message).toBe(
      "Too many wrong passwords. Try again in 5 minutes.",
    );

    const right = await unlock({ password: PASSWORD });
    expect(right.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is closed, saying so, while no password is set", async () => {
    vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", "");
    const res = await unlock({ password: PASSWORD });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      ok: false,
      error: { code: "NOT_CONNECTED", source: "dashboard" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses cross-site and non-JSON posts before looking at the password", async () => {
    const cross = await unlock({ password: PASSWORD }, { "sec-fetch-site": "cross-site" });
    expect(cross.status).toBe(403);
    const text = await handleDashRequest(
      ["security", "unlock"],
      new Request("http://app.test/api/dash/security/unlock", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(text.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the EA chat (assistant/ask)", () => {
  const ask = (body: unknown, headers: Record<string, string> = {}) =>
    handleDashRequest(["assistant", "ask"], post(body, headers));

  beforeEach(() => resetChatRate());

  it("is not a generic endpoint: it has its own checks", () => {
    expect(ENDPOINTS as readonly string[]).not.toContain("assistant/ask");
    expect(isAllowedPath("assistant/ask")).toBe(false);
  });

  it("needs no password, and forwards only the message and session to n8n", async () => {
    fetchMock.mockResolvedValue(
      upstream({ ok: true, data: { reply: "Hi", actions: [] }, meta: {} }),
    );
    const res = await ask({ message: " What first? ", sessionId: "s-abc123", extra: "dropped" });
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/dash/assistant/ask");
    expect(init.headers["X-Dashboard-Key"]).toBe(SECRET);
    expect(JSON.parse(init.body)).toEqual({ message: "What first?", sessionId: "s-abc123" });
  });

  it.each([
    ["no message", { message: "  ", sessionId: "s-abc123" }, 400],
    ["a bad session id", { message: "hi", sessionId: "../x" }, 400],
  ])("%s never calls n8n", async (_name, body, status) => {
    const res = await ask(body);
    expect(res.status).toBe(status);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists the change requests", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: { items: [] }, meta: {} }));
    const res = await ask({ op: "requests" });
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/dash/assistant/requests");
    expect(init.body).toBe("{}");
  });

  it("asks n8n to undo a change that went live, by id only", async () => {
    fetchMock.mockResolvedValue(upstream({ ok: true, data: {}, meta: {} }));
    const res = await ask({ op: "undo", id: "crmgx1abc", status: "merged", note: "x" });
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/dash/assistant/requests/update");
    expect(JSON.parse(init.body)).toEqual({
      id: "crmgx1abc",
      status: "undo_requested",
      note: "You asked to undo it",
    });
  });

  it("refuses an undo with a bad id", async () => {
    const res = await ask({ op: "undo", id: "../x" });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows 20 messages a minute, then answers 429 with Retry-After", async () => {
    // a fresh response each call: a Response body can only be read once
    fetchMock.mockImplementation(async () =>
      upstream({ ok: true, data: { reply: "Hi", actions: [] }, meta: {} }),
    );
    for (let i = 0; i < 20; i++) {
      expect((await ask({ message: "hi", sessionId: "s-abc123" })).status).toBe(200);
    }
    const res = await ask({ message: "hi", sessionId: "s-abc123" });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });

  it("refuses cross-site posts", async () => {
    const res = await ask(
      { message: "hi", sessionId: "s-abc123" },
      { "sec-fetch-site": "cross-site" },
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("workflows that aren't published", () => {
  it("turns n8n's 'webhook not registered' 404 into NOT_FOUND from n8n", async () => {
    fetchMock.mockResolvedValue(
      upstream(
        {
          code: 404,
          message: 'The requested webhook "POST dash/tasks/list" is not registered.',
          hint: "The workflow must be active for a production URL to run successfully.",
        },
        404,
      ),
    );
    const res = await handleDashRequest(["tasks", "list"], post());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "This part of the dashboard isn't running",
        source: "n8n",
      },
    });
  });

  it("does the same for an engine endpoint", async () => {
    fetchMock.mockResolvedValue(
      upstream(
        { code: 404, message: 'The requested webhook "POST dash/cards/list" is not registered.' },
        404,
      ),
    );
    const res = await handleDashRequest(["cards", "list"], post());
    expect(await res.json()).toMatchObject({
      error: { code: "NOT_FOUND", source: "n8n" },
    });
  });

  it("leaves another 404 from n8n alone", async () => {
    const payload = { ok: false, error: { code: "NOT_FOUND", message: "No such task" } };
    fetchMock.mockResolvedValue(upstream(payload, 404));
    const res = await handleDashRequest(["tasks", "update"], post({ id: "x" }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(payload);
  });
});
