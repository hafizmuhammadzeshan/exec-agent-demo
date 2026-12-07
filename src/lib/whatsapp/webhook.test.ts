import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { toIngest, verifySignature } from "./webhook";

const SECRET = "test-secret";
const body = '{"event":"message","payload":{"id":"1"}}';
const sign = (raw: string, key = SECRET) => createHmac("sha512", key).update(raw).digest("hex");

describe("WhatsApp webhook signature", () => {
  it("accepts a body signed with the webhook secret, hex or base64", () => {
    expect(verifySignature(body, sign(body), SECRET)).toBe(true);
    const b64 = createHmac("sha512", SECRET).update(body).digest("base64");
    expect(verifySignature(body, b64, SECRET)).toBe(true);
  });

  it("rejects a missing, wrong or tampered signature", () => {
    expect(verifySignature(body, null, SECRET)).toBe(false);
    expect(verifySignature(body, sign(body, "other"), SECRET)).toBe(false);
    expect(verifySignature(body + " ", sign(body), SECRET)).toBe(false);
  });
});

describe("toIngest", () => {
  const message = (payload: object, extra: object = {}) => ({
    event: "message.any",
    session: "default",
    payload: { id: "m1", timestamp: 1_760_000_000, body: "Please send the invoice", ...payload },
    ...extra,
  });

  it("maps an incoming message to what n8n gets", () => {
    const m = toIngest(message({ from: "923001112222@c.us", to: "923009998888@c.us" }), "default");
    expect(m).toEqual({
      messageId: "m1",
      chatId: "923001112222@c.us",
      isGroup: false,
      fromMe: false,
      from: "923001112222@c.us",
      at: "2025-10-09T08:53:20.000Z",
      text: "Please send the invoice",
      hasMedia: false,
    });
  });

  it("files the owner's own messages under the chat they were sent to", () => {
    const m = toIngest(
      message({ fromMe: true, from: "923009998888@c.us", to: "923001112222@c.us" }),
      "default",
    );
    expect(m).toMatchObject({ chatId: "923001112222@c.us", fromMe: true });
  });

  it("keeps the group and the member who wrote in it", () => {
    const m = toIngest(
      message({ from: "1203630@g.us", participant: "923001112222@c.us" }),
      "default",
    );
    expect(m).toMatchObject({ chatId: "1203630@g.us", isGroup: true, from: "923001112222@c.us" });
  });

  it("drops what there is nothing to suggest a task from", () => {
    const from = "923001112222@c.us";
    expect(toIngest({ event: "session.status", session: "default" }, "default")).toBeNull();
    expect(toIngest(message({ from }, { session: "other" }), "default")).toBeNull();
    expect(toIngest(message({ from: "status@broadcast" }), "default")).toBeNull();
    expect(toIngest(message({ from, body: "  " }), "default")).toBeNull();
    expect(toIngest(message({ from, body: null, hasMedia: true }), "default")).toBeNull();
    expect(toIngest({ event: "message.any", payload: { from, body: "hi" } }, "default")).toBeNull();
  });

  it("caps very long text", () => {
    const m = toIngest(message({ from: "923001112222@c.us", body: "a".repeat(9000) }), "default");
    expect(m?.text).toHaveLength(4000);
  });
});
