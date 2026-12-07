// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleWhatsAppRequest } from "./proxy";

const fetchMock = vi.fn();
const KEY = "waha-secret-key";
const HOOK = "https://app.test/api/whatsapp/webhook";

function post(headers: Record<string, string> = {}) {
  return new Request("http://app.test/api/whatsapp/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: "{}",
  });
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const sent = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url),
    method: init?.method ?? "GET",
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  }));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("WAHA_BASE_URL", "https://waha.test/");
  vi.stubEnv("WAHA_API_KEY", KEY);
  vi.stubEnv("WAHA_WEBHOOK_URL", HOOK);
  vi.stubEnv("WAHA_WEBHOOK_SECRET", "hook-secret");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("guards", () => {
  it("only knows its link and read actions", async () => {
    expect((await handleWhatsAppRequest("sendText", post())).status).toBe(404);
  });

  it("refuses cross-site and non-JSON requests", async () => {
    expect(
      (await handleWhatsAppRequest("logout", post({ "sec-fetch-site": "cross-site" }))).status,
    ).toBe(403);
    const form = new Request("http://app.test/api/whatsapp/logout", {
      method: "POST",
      body: "a=1",
    });
    expect((await handleWhatsAppRequest("logout", form)).status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says WhatsApp isn't set up when WAHA_BASE_URL is missing", async () => {
    vi.stubEnv("WAHA_BASE_URL", "");
    const res = await handleWhatsAppRequest("session", post());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatchObject({ code: "NOT_CONNECTED", source: "whatsapp" });
  });
});

describe("session", () => {
  it("reports a session that doesn't exist yet as MISSING", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    const res = await handleWhatsAppRequest("session", post());
    const { data } = await res.json();
    expect(data).toMatchObject({ name: "default", status: "MISSING", account: null });
    expect(fetchMock.mock.calls[0]![0]).toBe("https://waha.test/api/sessions/default");
    expect(fetchMock.mock.calls[0]![1].headers["X-Api-Key"]).toBe(KEY);
  });

  it("shows the linked account and whether replies are on, never the key or secret", async () => {
    fetchMock.mockResolvedValue(
      json({
        name: "default",
        status: "WORKING",
        me: { id: "923001112222@c.us", pushName: "Owner" },
        config: {
          webhooks: [{ url: HOOK, events: ["message.any"], hmac: { key: "hook-secret" } }],
        },
      }),
    );
    const res = await handleWhatsAppRequest("session", post());
    const text = await res.text();
    expect(JSON.parse(text).data).toEqual({
      name: "default",
      status: "WORKING",
      account: { id: "923001112222@c.us", name: "Owner", phone: "+923001112222" },
      replies: { enabled: true, reason: null, canEnable: false },
    });
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("hook-secret");
  });

  it("explains why replies are off", async () => {
    vi.stubEnv("WAHA_WEBHOOK_URL", "");
    fetchMock.mockResolvedValue(json({ name: "default", status: "WORKING", config: {} }));
    const { data } = await (await handleWhatsAppRequest("session", post())).json();
    expect(data.replies).toEqual({
      enabled: false,
      reason: "WAHA_WEBHOOK_URL is not set on the server.",
      canEnable: false,
    });
  });

  it("turns WAHA failures into an inline error", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 401 }));
    const res = await handleWhatsAppRequest("session", post());
    expect(res.status).toBe(502);
    expect((await res.json()).error.message).toMatch(/WAHA_API_KEY/);
  });
});

describe("connect", () => {
  it("creates a missing session with this app's signed webhook", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockResolvedValueOnce(json({ name: "default", status: "STARTING" }))
      .mockResolvedValueOnce(json({ name: "default", status: "SCAN_QR_CODE" }));
    const { data } = await (await handleWhatsAppRequest("connect", post())).json();
    expect(data.status).toBe("SCAN_QR_CODE");
    const create = sent()[1]!;
    expect(create).toMatchObject({ url: "https://waha.test/api/sessions", method: "POST" });
    expect(create.body).toMatchObject({
      name: "default",
      start: true,
      config: {
        noweb: { store: { enabled: true, fullSync: false } },
        webhooks: [{ url: HOOK, events: ["message.any"], hmac: { key: "hook-secret" } }],
      },
    });
  });

  it("adds the webhook to an existing session, keeping its other settings, then starts it", async () => {
    const other = { url: "https://elsewhere.test/hook", events: ["message"] };
    fetchMock
      .mockResolvedValueOnce(
        json({ name: "default", status: "STOPPED", config: { debug: true, webhooks: [other] } }),
      )
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ name: "default", status: "STARTING" }));
    await handleWhatsAppRequest("connect", post());
    const [, put, start] = sent();
    expect(put).toMatchObject({ url: "https://waha.test/api/sessions/default", method: "PUT" });
    expect(put!.body.config.debug).toBe(true);
    expect(put!.body.config.webhooks).toEqual([other, expect.objectContaining({ url: HOOK })]);
    expect(put!.body.config.noweb.store).toEqual({ enabled: true, fullSync: false });
    expect(start).toMatchObject({ url: "https://waha.test/api/sessions/default/start" });
  });

  it("leaves a running session with the webhook alone", async () => {
    fetchMock.mockImplementation(async () =>
      json({
        name: "default",
        status: "WORKING",
        config: {
          noweb: { store: { enabled: true } },
          webhooks: [{ url: HOOK, events: ["message.any"] }],
        },
      }),
    );
    await handleWhatsAppRequest("connect", post());
    expect(sent().map((c) => c.method)).toEqual(["GET", "GET"]);
  });

  it("turns the chat store on for a running session that has the webhook but no store", async () => {
    const hook = { url: HOOK, events: ["message.any"], hmac: { key: "hook-secret" } };
    fetchMock.mockImplementation(async () =>
      json({ name: "default", status: "WORKING", config: { debug: true, webhooks: [hook] } }),
    );
    await handleWhatsAppRequest("connect", post());
    const put = sent().find((c) => c.method === "PUT")!;
    expect(put.body.config.debug).toBe(true);
    expect(put.body.config.webhooks).toEqual([hook]);
    expect(put.body.config.noweb.store).toEqual({ enabled: true, fullSync: false });
  });
});

describe("qr", () => {
  it("returns WAHA's base64 PNG as a data URL", async () => {
    fetchMock.mockResolvedValue(json({ mimetype: "image/png", data: "iVBORw0KGgo=" }));
    const { data } = await (await handleWhatsAppRequest("qr", post())).json();
    expect(data.image).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(fetchMock.mock.calls[0]![0]).toBe("https://waha.test/api/default/auth/qr?format=image");
  });

  it("also accepts the PNG itself", async () => {
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } }),
    );
    const { data } = await (await handleWhatsAppRequest("qr", post())).json();
    expect(data.image).toBe("data:image/png;base64,iVBORw==");
  });

  it("says so when there is no code", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 422 }));
    expect((await handleWhatsAppRequest("qr", post())).status).toBe(409);
  });
});

describe("chats", () => {
  it("lists the latest chats as text only", async () => {
    fetchMock.mockResolvedValue(
      json([
        {
          id: "923001112222@c.us",
          name: "Sara",
          picture: "https://pps.whatsapp.net/secret.jpg",
          lastMessage: {
            id: "a",
            timestamp: 1_760_000_000,
            fromMe: false,
            body: "Can you send the deck?",
          },
        },
        { id: "1203630@g.us", name: "Team", lastMessage: null },
        { id: "status@broadcast", name: "Status" },
        {
          id: "923009998888@c.us",
          lastMessage: { id: "b", fromMe: true, body: "", hasMedia: true },
        },
      ]),
    );
    const res = await handleWhatsAppRequest("chats", post());
    const text = await res.text();
    const { data } = JSON.parse(text);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://waha.test/api/default/chats/overview?limit=30",
    );
    expect(data.items).toEqual([
      {
        id: "923001112222@c.us",
        name: "Sara",
        isGroup: false,
        lastMessage: {
          at: "2025-10-09T08:53:20.000Z",
          fromMe: false,
          text: "Can you send the deck?",
          hasMedia: false,
        },
      },
      { id: "1203630@g.us", name: "Team", isGroup: true, lastMessage: null },
      {
        id: "923009998888@c.us",
        name: "+923009998888",
        isGroup: false,
        lastMessage: { at: null, fromMe: true, text: "", hasMedia: true },
      },
    ]);
    expect(text).not.toContain("secret.jpg");
    expect(text).not.toContain(KEY);
  });

  it("answers an empty list when WAHA has nothing stored", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    const { data } = await (await handleWhatsAppRequest("chats", post())).json();
    expect(data.items).toEqual([]);
  });
});

describe("messages", () => {
  const postChat = (chatId: unknown) =>
    new Request("http://app.test/api/whatsapp/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId }),
    });

  it("returns one chat's messages oldest first, without media", async () => {
    fetchMock.mockResolvedValue(
      json([
        { id: "2", timestamp: 1_760_000_100, fromMe: true, body: "On it" },
        {
          id: "1",
          timestamp: 1_760_000_000,
          fromMe: false,
          body: "Can you send the deck?",
          participant: "923001112222@c.us",
        },
      ]),
    );
    const res = await handleWhatsAppRequest("messages", postChat("1203630@g.us"));
    const { data } = await res.json();
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://waha.test/api/default/chats/1203630%40g.us/messages?limit=50&downloadMedia=false",
    );
    expect(data.chatId).toBe("1203630@g.us");
    expect(data.items.map((m: { id: string }) => m.id)).toEqual(["1", "2"]);
    expect(data.items[0]).toMatchObject({ author: "+923001112222", fromMe: false });
    expect(data.items[1]).toMatchObject({ author: null, fromMe: true, text: "On it" });
  });

  it("refuses an id that isn't a WhatsApp chat before WAHA is asked", async () => {
    for (const bad of ["../sessions", "x@evil.com", "", 42, null]) {
      const res = await handleWhatsAppRequest("messages", postChat(bad));
      expect(res.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("read-only", () => {
  it("never calls a WAHA send endpoint", async () => {
    fetchMock.mockImplementation(async () => json([]));
    for (const action of ["session", "connect", "qr", "logout", "chats"]) {
      await handleWhatsAppRequest(action, post());
    }
    await handleWhatsAppRequest(
      "messages",
      new Request("http://app.test/x", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId: "923001112222@c.us" }),
      }),
    );
    expect(sent().filter((c) => /send|typing|reaction|forward/i.test(c.url))).toEqual([]);
  });
});
