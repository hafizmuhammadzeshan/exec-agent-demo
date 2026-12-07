import type { WahaConfig } from "./config";

/**
 * The few WAHA endpoints the dashboard uses. Server only (it sends WAHA_API_KEY).
 * Docs: https://waha.devlike.pro/docs/how-to/sessions/
 */

export class WahaError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "WahaError";
    this.status = status;
  }
}

export interface WahaWebhook {
  url: string;
  events: string[];
  hmac?: { key: string } | null;
  [key: string]: unknown;
}

export interface WahaSessionInfo {
  name: string;
  status: string;
  config?: { webhooks?: WahaWebhook[]; [key: string]: unknown } | null;
  me?: { id: string; pushName?: string | null; lid?: string | null } | null;
}

const TIMEOUT_MS = 15_000;

async function call<T>(
  config: WahaConfig,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T | null> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (config.apiKey) headers["X-Api-Key"] = config.apiKey;
  if (init.body !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";
    throw new WahaError(504, timedOut ? "WAHA timed out" : "Could not reach WAHA");
  }
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) {
    throw new WahaError(res.status, "WAHA rejected the API key. Check WAHA_API_KEY.");
  }
  const text = await res.text();
  if (!res.ok) {
    let message = `WAHA answered ${res.status}`;
    try {
      const j = JSON.parse(text) as { message?: unknown; error?: unknown };
      const detail = typeof j.message === "string" ? j.message : j.error;
      if (typeof detail === "string") message = detail;
    } catch {
      // not JSON: keep the status line
    }
    throw new WahaError(res.status, message);
  }
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new WahaError(502, "WAHA answered with something that isn't JSON");
  }
}

const enc = encodeURIComponent;

export const getSession = (c: WahaConfig) =>
  call<WahaSessionInfo>(c, `/api/sessions/${enc(c.session)}`);

export const createSession = (c: WahaConfig, sessionConfig: Record<string, unknown>) =>
  call<WahaSessionInfo>(c, "/api/sessions", {
    method: "POST",
    body: { name: c.session, start: true, config: sessionConfig },
  });

/** Replaces the whole config; WAHA restarts the session if it's running (the login is kept). */
export const updateSession = (c: WahaConfig, sessionConfig: Record<string, unknown>) =>
  call<WahaSessionInfo>(c, `/api/sessions/${enc(c.session)}`, {
    method: "PUT",
    body: { name: c.session, config: sessionConfig },
  });

export const startSession = (c: WahaConfig) =>
  call<WahaSessionInfo>(c, `/api/sessions/${enc(c.session)}/start`, { method: "POST" });

/** Unlinks the phone but keeps the session and its config. */
export const logoutSession = (c: WahaConfig) =>
  call<WahaSessionInfo>(c, `/api/sessions/${enc(c.session)}/logout`, { method: "POST" });

export const restartSession = (c: WahaConfig) =>
  call<WahaSessionInfo>(c, `/api/sessions/${enc(c.session)}/restart`, { method: "POST" });

export interface WahaMessage {
  id?: string;
  timestamp?: number | null;
  from?: string;
  to?: string;
  fromMe?: boolean;
  body?: string | null;
  hasMedia?: boolean;
  /** Group messages: the member who wrote it. */
  participant?: string | null;
}

export interface WahaChatOverview {
  id: string;
  name?: string | null;
  lastMessage?: WahaMessage | null;
}

/**
 * The most recently active chats. Read only. On the NOWEB engine this is empty until the session
 * has the store turned on (see WHATSAPP_STORE_CONFIG in proxy.ts).
 */
export const getChats = (c: WahaConfig, limit: number) =>
  call<WahaChatOverview[]>(c, `/api/${enc(c.session)}/chats/overview?limit=${limit}`);

/** One chat's latest messages, newest first. Media is never downloaded. Read only. */
export const getChatMessages = (c: WahaConfig, chatId: string, limit: number) =>
  call<WahaMessage[]>(
    c,
    `/api/${enc(c.session)}/chats/${enc(chatId)}/messages?limit=${limit}&downloadMedia=false`,
  );

/**
 * The current QR code as a data: URL, or null when there is none (only while SCAN_QR_CODE).
 * WAHA answers base64 JSON when asked for JSON; older versions send the PNG itself.
 */
export async function getQr(c: WahaConfig): Promise<string | null> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (c.apiKey) headers["X-Api-Key"] = c.apiKey;
  let res: Response;
  try {
    res = await fetch(`${c.baseUrl}/api/${enc(c.session)}/auth/qr?format=image`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new WahaError(504, "Could not reach WAHA");
  }
  if (res.status === 401 || res.status === 403) {
    throw new WahaError(res.status, "WAHA rejected the API key. Check WAHA_API_KEY.");
  }
  if (!res.ok) return null;
  const type = res.headers.get("content-type") ?? "";
  if (type.startsWith("image/")) {
    const base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
    return `data:${type.split(";")[0]};base64,${base64}`;
  }
  const json = (await res.json().catch(() => null)) as { mimetype?: string; data?: string } | null;
  if (!json?.data) return null;
  return `data:${json.mimetype || "image/png"};base64,${json.data}`;
}
