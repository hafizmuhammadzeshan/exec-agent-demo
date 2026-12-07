import { fail, okResponse, readJsonBody, rejectUnsafePost } from "@/lib/dash/proxy";
import type {
  WhatsAppChat,
  WhatsAppChatsData,
  WhatsAppMessage,
  WhatsAppMessagesData,
  WhatsAppSession,
} from "@/types/dash";
import { repliesConfigProblem, wahaConfig, type WahaConfig } from "./config";
import {
  createSession,
  getChatMessages,
  getChats,
  getQr,
  getSession,
  logoutSession,
  restartSession,
  startSession,
  updateSession,
  WahaError,
  type WahaChatOverview,
  type WahaMessage,
  type WahaSessionInfo,
  type WahaWebhook,
} from "./waha";

/**
 * Server side of POST /api/whatsapp/<action>. Same envelope and same request guard as the dash
 * proxy; WAHA's URL and key never reach the browser. Every action only reads from WAHA, apart
 * from the session ones (connect, logout), which touch the link and never a conversation.
 *
 *   session   the session's status, linked account and whether message events reach this app
 *   connect   creates or starts the session, stores its chats and points its webhook at this app
 *   qr        the QR code to scan (only while the status is SCAN_QR_CODE)
 *   logout    unlinks the phone
 *   chats     the owner's most recent chats, text only
 *   messages  the latest messages of one chat ({ chatId }), text only
 */
export const WHATSAPP_ACTIONS = [
  "session",
  "connect",
  "qr",
  "logout",
  "chats",
  "messages",
] as const;
type Action = (typeof WHATSAPP_ACTIONS)[number];
const isAction = (a: string): a is Action => (WHATSAPP_ACTIONS as readonly string[]).includes(a);

const SOURCE = "whatsapp";

const sameUrl = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

/** The webhook this app wants on the session, or null when replies can't be on. */
function ourWebhook(config: WahaConfig): WahaWebhook | null {
  if (repliesConfigProblem(config) || !config.webhookUrl || !config.webhookSecret) return null;
  return {
    url: config.webhookUrl,
    events: ["message.any"],
    hmac: { key: config.webhookSecret },
    retries: { policy: "constant", delaySeconds: 2, attempts: 3 },
  };
}

/**
 * WAHA's NOWEB engine keeps no chats or messages unless its store is on, and lists nothing without
 * it. fullSync stays off: only what WhatsApp sends from now on, not the whole history.
 */
const STORE = { enabled: true, fullSync: false };

type NowebConfig = { store?: { enabled?: boolean } & Record<string, unknown> } & Record<
  string,
  unknown
>;
const nowebOf = (info: WahaSessionInfo) => (info.config?.noweb ?? {}) as NowebConfig;
const hasStore = (info: WahaSessionInfo) => nowebOf(info).store?.enabled === true;

function hasOurWebhook(info: WahaSessionInfo, hook: WahaWebhook): boolean {
  return (info.config?.webhooks ?? []).some(
    (w) =>
      sameUrl(w.url, hook.url) &&
      w.events?.includes("message.any") &&
      (!w.hmac?.key || w.hmac.key === hook.hmac?.key),
  );
}

/** "923001234567@c.us" → "+923001234567". Privacy ids (@lid) have no phone number. */
function phoneOf(id: string): string | null {
  const [user, server] = id.split("@");
  if (server !== "c.us" && server !== "s.whatsapp.net") return null;
  const n = (user ?? "").split(":")[0]?.replace(/\D/g, "");
  return n ? `+${n}` : null;
}

export function sessionView(config: WahaConfig, info: WahaSessionInfo | null): WhatsAppSession {
  const status = info?.status ?? "MISSING";
  const me = status === "WORKING" ? info?.me : null;
  const problem = repliesConfigProblem(config);
  const hook = ourWebhook(config);
  let replies: WhatsAppSession["replies"];
  if (problem) replies = { enabled: false, reason: problem, canEnable: false };
  else if (!info) replies = { enabled: false, reason: "Connect WhatsApp first.", canEnable: false };
  else if (hook && !hasOurWebhook(info, hook))
    replies = {
      enabled: false,
      reason: "This WhatsApp session doesn't send its messages to the dashboard yet.",
      canEnable: true,
    };
  else replies = { enabled: true, reason: null, canEnable: false };

  return {
    name: config.session,
    status,
    account: me ? { id: me.id, name: me.pushName || null, phone: phoneOf(me.id) } : null,
    replies,
  };
}

async function connect(config: WahaConfig): Promise<WahaSessionInfo | null> {
  const hook = ourWebhook(config);
  const info = await getSession(config);
  if (!info) {
    await createSession(config, { noweb: { store: STORE }, ...(hook ? { webhooks: [hook] } : {}) });
    return getSession(config);
  }
  const addHook = hook && !hasOurWebhook(info, hook) ? hook : null;
  if (addHook || !hasStore(info)) {
    // Keep the rest of the session's config and any other webhooks; replace only ours.
    const webhooks = info.config?.webhooks ?? [];
    const noweb = nowebOf(info);
    await updateSession(config, {
      ...(info.config ?? {}),
      noweb: { ...noweb, store: { ...noweb.store, ...STORE } },
      webhooks: addHook
        ? [...webhooks.filter((w) => !sameUrl(w.url, addHook.url)), addHook]
        : webhooks,
    });
  }
  if (info.status === "STOPPED") await startSession(config);
  else if (info.status === "FAILED") await restartSession(config);
  return getSession(config);
}

const CHATS_LIMIT = 30;
const MESSAGES_LIMIT = 50;
const TEXT_LIMIT = 4000;

/** 1:1 chats (@c.us, @s.whatsapp.net, @lid), groups (@g.us); nothing that could change a path. */
const CHAT_ID = /^[A-Za-z0-9._:-]{1,64}@(c\.us|s\.whatsapp\.net|lid|g\.us)$/;

const isoOf = (seconds: number | null | undefined) =>
  typeof seconds === "number" && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;

function messageView(m: WahaMessage, index: number): WhatsAppMessage {
  return {
    id: m.id || `m${index}`,
    at: isoOf(m.timestamp),
    fromMe: m.fromMe === true,
    author: m.fromMe || !m.participant ? null : (phoneOf(m.participant) ?? null),
    text: (m.body ?? "").slice(0, TEXT_LIMIT),
    hasMedia: m.hasMedia === true,
  };
}

function chatView(c: WahaChatOverview): WhatsAppChat {
  const last = c.lastMessage ? messageView(c.lastMessage, 0) : null;
  const phone = phoneOf(c.id);
  return {
    id: c.id,
    name: c.name?.trim() || phone || "Unknown chat",
    isGroup: c.id.endsWith("@g.us"),
    lastMessage: last
      ? { at: last.at, fromMe: last.fromMe, text: last.text, hasMedia: last.hasMedia }
      : null,
  };
}

export async function handleWhatsAppRequest(action: string, request: Request): Promise<Response> {
  if (!isAction(action)) return fail(404, "NOT_FOUND", "Unknown endpoint");
  const unsafe = rejectUnsafePost(request);
  if (unsafe) return unsafe;
  const raw = await readJsonBody(request);
  if (raw === null) return fail(400, "BAD_REQUEST", "Body must be valid JSON");
  let input: { chatId?: unknown };
  try {
    input = (JSON.parse(raw) ?? {}) as { chatId?: unknown };
  } catch {
    return fail(400, "BAD_REQUEST", "Body must be valid JSON");
  }
  let chatId = "";
  if (action === "messages") {
    chatId = typeof input.chatId === "string" ? input.chatId : "";
    if (!CHAT_ID.test(chatId)) return fail(400, "BAD_REQUEST", "That isn't a WhatsApp chat id.");
  }

  const config = wahaConfig();
  if (!config) {
    return fail(
      503,
      "NOT_CONNECTED",
      "WhatsApp isn't set up on the server. Set WAHA_BASE_URL and WAHA_API_KEY, then restart.",
      SOURCE,
    );
  }

  try {
    switch (action) {
      case "session":
        return okResponse(sessionView(config, await getSession(config)), { source: SOURCE });
      case "connect":
        return okResponse(sessionView(config, await connect(config)), { source: SOURCE });
      case "logout":
        await logoutSession(config);
        return okResponse(sessionView(config, await getSession(config)), { source: SOURCE });
      case "qr": {
        const image = await getQr(config);
        if (!image) return fail(409, "BAD_REQUEST", "There's no QR code right now.", SOURCE);
        return okResponse({ image }, { source: SOURCE });
      }
      case "chats": {
        const chats = (await getChats(config, CHATS_LIMIT)) ?? [];
        const items = chats.filter((c) => c.id && !c.id.endsWith("@broadcast")).map(chatView);
        return okResponse({ items } satisfies WhatsAppChatsData, { source: SOURCE });
      }
      case "messages": {
        const found = (await getChatMessages(config, chatId, MESSAGES_LIMIT)) ?? [];
        // WAHA answers newest first; a conversation reads oldest first.
        const items = found.map(messageView).reverse();
        return okResponse({ chatId, items } satisfies WhatsAppMessagesData, { source: SOURCE });
      }
    }
  } catch (error) {
    if (error instanceof WahaError) return fail(502, "UPSTREAM_ERROR", error.message, SOURCE);
    throw error;
  }
}
