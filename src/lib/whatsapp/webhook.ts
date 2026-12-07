import { createHmac, timingSafeEqual } from "node:crypto";

import type { WhatsAppIngestRequest } from "@/types/dash";

/**
 * WhatsApp is read-only: WAHA's events arrive at /api/whatsapp/webhook, are checked here and the
 * text of each message is handed to n8n, which suggests tasks from it. Nothing in this app sends
 * WhatsApp messages, and no reply path exists.
 */
export interface WahaEvent {
  event?: string;
  session?: string;
  me?: { id?: string; lid?: string | null } | null;
  payload?: {
    id?: string;
    timestamp?: number | null;
    from?: string;
    to?: string;
    fromMe?: boolean;
    source?: string;
    body?: string | null;
    hasMedia?: boolean;
    participant?: string | null;
  } | null;
}

/** Longer than any real message; stops a pasted document from becoming a prompt. */
const MAX_TEXT = 4000;

/** Events that carry a message. WAHA sends `message.any` to include the owner's own messages. */
const MESSAGE_EVENTS = new Set(["message", "message.any"]);

/**
 * The one message in a WAHA event, as n8n gets it, or null when there is nothing to suggest a task
 * from: another event type, another session, a status post, or a message with no text.
 */
export function toIngest(event: WahaEvent, session: string): WhatsAppIngestRequest | null {
  if (!event.event || !MESSAGE_EVENTS.has(event.event)) return null;
  if (event.session && event.session !== session) return null;
  const m = event.payload;
  if (!m?.id) return null;

  const fromMe = m.fromMe === true;
  const chatId = (fromMe ? m.to : m.from) ?? "";
  if (!chatId || chatId === "status@broadcast" || chatId.endsWith("@broadcast")) return null;

  const text = (m.body ?? "").trim().slice(0, MAX_TEXT);
  if (!text) return null;

  return {
    messageId: m.id,
    chatId,
    isGroup: chatId.endsWith("@g.us"),
    fromMe,
    from: m.participant ?? m.from ?? chatId,
    at: typeof m.timestamp === "number" ? new Date(m.timestamp * 1000).toISOString() : null,
    text,
    hasMedia: m.hasMedia === true,
  };
}

/** WAHA signs the raw body with HMAC-SHA512 (X-Webhook-Hmac, hex). Constant-time compare. */
export function verifySignature(rawBody: string, signature: string | null, secret: string) {
  if (!signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const given = signature.trim();
  const candidates = [Buffer.from(given.toLowerCase(), "hex"), Buffer.from(given, "base64")];
  return candidates.some((b) => b.length === expected.length && timingSafeEqual(b, expected));
}
