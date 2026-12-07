import { createHmac } from "node:crypto";
import { calls, expect, fake, test } from "./helpers";

const WEBHOOK_SECRET = "webhook-test-secret"; // playwright.config.ts

async function wahaLog() {
  const { calls: log } = (await fake("waha-log")) as {
    calls: { method: string; path: string; body: unknown }[];
  };
  return log;
}

function signed(event: object, secret = WEBHOOK_SECRET) {
  const raw = JSON.stringify(event);
  return {
    data: raw,
    headers: {
      "content-type": "application/json",
      "x-webhook-hmac": createHmac("sha512", secret).update(raw).digest("hex"),
    },
  };
}

const incoming = (payload: object) => ({
  event: "message.any",
  session: "default",
  payload: { id: "wa-1", timestamp: 1_760_000_000, ...payload },
});

test.describe("WhatsApp: page", () => {
  test("has its own tab in the sidebar and a pointer from Settings", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("link", { name: "Open" }).click();
    await expect(page).toHaveURL(/\/whatsapp$/);
    await expect(page.getByRole("heading", { level: 1, name: "WhatsApp" })).toBeVisible();
    // a muted note right after the title, on the page and not in the sidebar
    const note = page.locator(".pd-pagehead-meta");
    await expect(note).toHaveText("In development");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("WhatsApp");
    await expect(page.getByRole("navigation", { name: "Main" })).not.toContainText(
      "In development",
    );
    const [noteColor, titleColor] = await Promise.all([
      note.evaluate((el) => getComputedStyle(el).color),
      page.locator(".pd-pagehead-title").evaluate((el) => getComputedStyle(el).color),
    ]);
    expect(noteColor).not.toBe(titleColor);
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "WhatsApp" }),
    ).toHaveAttribute("aria-current", "page");
  });
});

test.describe("WhatsApp: link", () => {
  test("shows the link button, then the QR code to scan", async ({ page }) => {
    await page.goto("/whatsapp");
    const wa = page.getByTestId("whatsapp");
    await expect(wa).toContainText(/read-only/i);
    await wa.getByRole("button", { name: "Link WhatsApp" }).click();
    await expect(page.getByRole("img", { name: "WhatsApp QR code" })).toBeVisible();
    await expect(wa).toContainText("Scan to link WhatsApp");
    // the session was created with this app's webhook and the chat store on
    const create = (await wahaLog()).find((c) => c.method === "POST" && c.path === "/api/sessions");
    expect(create?.body).toMatchObject({
      config: {
        noweb: { store: { enabled: true } },
        webhooks: [
          { events: ["message.any"], url: expect.stringContaining("/api/whatsapp/webhook") },
        ],
      },
    });
  });

  test("once scanned, the chats show up and can be unlinked", async ({ page }) => {
    await fake("waha", { status: "WORKING", config: {} });
    await page.goto("/whatsapp");
    const wa = page.getByTestId("whatsapp");
    await expect(wa).toContainText("Linked");
    await expect(wa.getByText("Sara Ahmed")).toBeVisible();
    await expect(wa.getByText("Launch team")).toBeVisible();
    await expect(wa.getByText("You: I'll book the venue tomorrow")).toBeVisible();
    await wa.getByRole("button", { name: "Unlink" }).click();
    await wa.getByRole("button", { name: "Confirm unlink" }).click();
    await expect(wa.getByRole("button", { name: "Link WhatsApp" })).toBeVisible();
  });
});

test.describe("WhatsApp: read-only", () => {
  test("a chat opens beside the list as messages, oldest first, with no way to write", async ({
    page,
  }) => {
    await fake("waha", { status: "WORKING", config: {} });
    await page.goto("/whatsapp");
    const wa = page.getByTestId("whatsapp");
    await expect(wa.getByText("Pick a chat")).toBeVisible();
    await wa.getByRole("button", { name: /Sara Ahmed/ }).click();

    const log = wa.getByRole("log", { name: "Messages with Sara Ahmed" });
    await expect(log.locator(".pd-bubble")).toHaveText([
      "Hi, are you around?",
      "Morning Sara",
      "Can you send me the signed contract by Friday?",
    ]);
    // the list is still there while the conversation is open
    await expect(wa.getByRole("button", { name: /Launch team/ })).toBeVisible();
    await expect(wa.getByText("Read-only").first()).toBeVisible();
    // no composer: nothing to type in, nothing called Send
    await expect(wa.getByRole("textbox")).toHaveCount(0);
    await expect(wa.getByRole("button", { name: /^(send|reply)/i })).toHaveCount(0);

    await wa.getByRole("button", { name: /Launch team/ }).click();
    await expect(wa.getByRole("log", { name: "Messages with Launch team" })).toBeVisible();

    const sent = (await wahaLog()).filter(
      (c) => c.method === "POST" && /send|typing|reaction|forward/i.test(c.path),
    );
    expect(sent).toEqual([]);
  });

  test("the app has no WhatsApp send action", async ({ request }) => {
    const res = await request.post("/api/whatsapp/sendText", {
      data: { chatId: "447700900123@c.us", text: "hi" },
    });
    expect(res.status()).toBe(404);
    expect((await wahaLog()).filter((c) => /send/i.test(c.path))).toEqual([]);
  });
});

test.describe("WhatsApp: task suggestions", () => {
  test("a signed message event is handed to n8n as text only", async ({ request }) => {
    const res = await request.post(
      "/api/whatsapp/webhook",
      signed(
        incoming({
          from: "447700900123@c.us",
          to: "447700900001@c.us",
          fromMe: false,
          body: "Can you send me the signed contract by Friday?",
        }),
      ),
    );
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true, forwarded: true });

    const [ingest] = await calls("whatsapp/ingest");
    expect(ingest?.authed).toBe(true);
    expect(ingest?.body).toEqual({
      messageId: "wa-1",
      chatId: "447700900123@c.us",
      isGroup: false,
      fromMe: false,
      from: "447700900123@c.us",
      at: "2025-10-09T08:53:20.000Z",
      text: "Can you send me the signed contract by Friday?",
      hasMedia: false,
    });
    // and nothing was sent back to WhatsApp
    expect((await wahaLog()).filter((c) => c.method === "POST")).toEqual([]);
  });

  test("an unsigned or wrongly signed event is refused and goes nowhere", async ({ request }) => {
    const event = incoming({ from: "447700900123@c.us", body: "Pay the invoice" });
    const none = await request.post("/api/whatsapp/webhook", {
      data: JSON.stringify(event),
      headers: { "content-type": "application/json" },
    });
    expect(none.status()).toBe(401);
    const wrong = await request.post("/api/whatsapp/webhook", signed(event, "not-the-secret"));
    expect(wrong.status()).toBe(401);
    expect(await calls("whatsapp/ingest")).toEqual([]);
  });

  test("status posts and empty messages are acknowledged but not forwarded", async ({
    request,
  }) => {
    for (const payload of [
      { from: "status@broadcast", body: "My status" },
      { from: "447700900123@c.us", body: "" },
    ]) {
      const res = await request.post("/api/whatsapp/webhook", signed(incoming(payload)));
      expect(await res.json()).toEqual({ ok: true, forwarded: false });
    }
    expect(await calls("whatsapp/ingest")).toEqual([]);
  });

  test("when n8n says this part is not running, the message is acknowledged, not retried", async ({
    request,
  }) => {
    await fake("fail", { path: "whatsapp/ingest", times: 1, code: "NOT_FOUND", message: "off" });
    const res = await request.post(
      "/api/whatsapp/webhook",
      signed(incoming({ from: "447700900123@c.us", body: "Pay the invoice" })),
    );
    expect(res.status()).toBe(200);
  });

  test("the browser can't reach whatsapp/ingest through the dash proxy", async ({ request }) => {
    const res = await request.post("/api/dash/whatsapp/ingest", {
      data: { messageId: "x", chatId: "447700900123@c.us", text: "hi" },
    });
    expect(res.status()).toBe(404);
    expect(await calls("whatsapp/ingest")).toEqual([]);
  });
});
