import type { DashErrorCode } from "@/types/dash";
import { BARE_BODY_PATHS, isAllowedPath, timeoutFor } from "./endpoints";
import { verifyUnlockPassword, waitWords } from "./unlock";

/**
 * Server-side proxy core: POST /api/dash/<path> → ${N8N_BASE_URL}/dash/<path>, adding the
 * X-Dashboard-Key header. The key never leaves the server. Only allow-listed paths are forwarded,
 * n8n's status and JSON body pass through unchanged, and nothing is cached.
 *
 * Env (server only): N8N_BASE_URL, DASHBOARD_API_KEY.
 */
const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

export function fail(status: number, code: DashErrorCode, message: string, source?: string) {
  const error = source ? { code, message, source } : { code, message };
  return new Response(JSON.stringify({ ok: false, error }), { status, headers: JSON_HEADERS });
}

export function okResponse(data: unknown, meta: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ ok: true, data, meta }), { headers: JSON_HEADERS });
}

const authFail = (why?: string) => {
  // Only in `next dev`: say why, so a mismatched key is easy to track down. Never logs the key.
  if (why && process.env.NODE_ENV === "development") console.warn(`[dash proxy] ${why}`);
  return fail(401, "AUTH", "Dashboard key rejected");
};

/**
 * These calls change state (including the emergency lock). Refuse anything a cross-site page could
 * send without a CORS preflight: a non-JSON content type, or a cross-site fetch.
 */
export function rejectUnsafePost(request: Request): Response | null {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return fail(403, "BAD_REQUEST", "Cross-site requests are not allowed");
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return fail(415, "BAD_REQUEST", "Content-Type must be application/json");
  }
  return null;
}

/** The request body as a JSON string ("{}" when empty), or null when it isn't valid JSON. */
export async function readJsonBody(request: Request): Promise<string | null> {
  const raw = await request.text();
  if (!raw.trim()) return "{}";
  try {
    JSON.parse(raw);
    return raw;
  } catch {
    return null;
  }
}

/** n8n's error codes for the engine endpoints, mapped onto the app's. */
const ENGINE_ERROR_CODES: Record<string, DashErrorCode> = {
  BAD_REQUEST: "BAD_REQUEST",
  NOT_FOUND: "NOT_FOUND",
  LOCKED: "LOCKED",
  UPSTREAM: "UPSTREAM_ERROR",
  UPSTREAM_ERROR: "UPSTREAM_ERROR",
  NOT_CONNECTED: "NOT_CONNECTED",
  INTERNAL: "INTERNAL",
};

/**
 * Wraps an engine endpoint's bare body in the usual { ok, data, meta } envelope, and its
 * { error: { code, message } } failure in { ok: false, error }. Anything that already carries a
 * boolean `ok` is returned untouched, so the day n8n adds the envelope this becomes a no-op.
 */
export function normaliseEngineBody(
  path: string,
  status: number,
  parsed: unknown,
): Response | null {
  if (!BARE_BODY_PATHS.has(path)) return null;
  const body = (parsed ?? {}) as Record<string, unknown>;
  if (typeof body.ok === "boolean") return null;

  const err = body.error as { code?: unknown; message?: unknown } | undefined;
  if (err && typeof err === "object") {
    const code = ENGINE_ERROR_CODES[String(err.code)] ?? "UPSTREAM_ERROR";
    const message = typeof err.message === "string" ? err.message : "The engine returned an error";
    const httpStatus = status >= 400 ? status : code === "BAD_REQUEST" ? 400 : 502;
    return fail(httpStatus, code, message, "engine");
  }
  if (status >= 400)
    return fail(status, "UPSTREAM_ERROR", "The engine returned an error", "engine");

  const nextCursor = typeof body.nextCursor === "string" ? body.nextCursor : null;
  return okResponse(body, {
    fetchedAt: new Date().toISOString(),
    source: "engine",
    nextCursor,
  });
}

/**
 * Gmail is draft-only: a reply is saved as a draft and the owner sends it from Gmail. n8n refuses
 * `send` too; this stops a stale client or a server-side caller before the request leaves.
 */
function refusesGmailSend(path: string, body: string): boolean {
  if (path !== "inbox/reply/act") return false;
  try {
    return (JSON.parse(body) as { decision?: unknown } | null)?.decision === "send";
  } catch {
    return false;
  }
}

/**
 * POSTs `body` (a JSON string) to n8n's dash/<path> with the key and returns n8n's answer as a
 * Response in the usual envelope. Used by the browser proxy and by server-side callers (WhatsApp).
 */
export async function forwardToN8n(path: string, body: string): Promise<Response> {
  if (path === "cards/act") {
    const urgent = await urgentCardAct(body);
    if (urgent) return urgent;
  }
  if (refusesGmailSend(path, body)) {
    return fail(400, "BAD_REQUEST", "Replies are saved as Gmail drafts and never sent", "gmail");
  }
  const base = process.env.N8N_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return fail(500, "INTERNAL", "N8N_BASE_URL is not set on the server");
  const key = process.env.DASHBOARD_API_KEY?.trim();
  if (!key) {
    return authFail("DASHBOARD_API_KEY is not set; every call will be rejected.");
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/dash/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Dashboard-Key": key },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutFor(path)),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";
    return timedOut
      ? fail(504, "UPSTREAM_ERROR", "Timed out")
      : fail(502, "UPSTREAM_ERROR", "Could not reach n8n");
  }

  const text = await upstream.text();
  // With no email sorted yet (a new server, or after a data clean) the engine's card list stops at
  // its empty signals step and n8n answers 200 with no body. That is "no decisions", not a bad key.
  if (upstream.ok && path === "cards/list" && !text.trim()) {
    return okResponse(
      { items: [], pending: { total: 0, byKind: {} } },
      { fetchedAt: new Date().toISOString(), source: "engine", nextCursor: null },
    );
  }
  if (upstream.status === 401 || upstream.status === 403) {
    return authFail(
      `n8n rejected the key for dash/${path} (HTTP ${upstream.status}: "${text.slice(0, 80).replace(/\s+/g, " ")}"). ` +
        "In n8n, the Header Auth credential on the Webhook nodes must have the name X-Dashboard-Key and " +
        "exactly the value in DASHBOARD_API_KEY (no spaces or line breaks).",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return authFail(
      `n8n answered dash/${path} with something that isn't JSON (HTTP ${upstream.status}).`,
    ); // treated as a rejected key
  }
  // While the agents are paused their workflows are unpublished, so n8n answers 404 "webhook not
  // registered". Say so in the app's own envelope, so the client can tell it from a real failure.
  if (upstream.status === 404 && isWebhookNotRegistered(parsed)) {
    return fail(404, "NOT_FOUND", "This part of the dashboard isn't running", "n8n");
  }
  const normalised = normaliseEngineBody(path, upstream.status, parsed);
  if (normalised) return normalised;
  return new Response(text, { status: upstream.status, headers: JSON_HEADERS });
}

/**
 * An "urgent: make room" card (n8n DASH · Urgent) is carried out by dash/urgent/act, not by the
 * engine's cards/act. Every card answer goes there first: a card of another kind comes back as
 * { passThrough: true }, and so does a server without that workflow (its webhook is a 404), and the
 * answer then goes on to cards/act as before. null means "send it on".
 */
async function urgentCardAct(body: string): Promise<Response | null> {
  const res = await forwardToN8n("urgent/act", body);
  if (res.status === 404) return null;
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as { ok?: unknown; data?: { passThrough?: boolean } };
    // DASH · Urgent always answers in the envelope; anything else is not its answer
    if (typeof parsed.ok !== "boolean" || parsed.data?.passThrough) return null;
  } catch {
    return null;
  }
  return new Response(text, { status: res.status, headers: JSON_HEADERS });
}

/** n8n's own 404 for a webhook whose workflow isn't published: no `ok`, a "not registered" message. */
function isWebhookNotRegistered(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== "object") return false;
  const body = parsed as Record<string, unknown>;
  if (typeof body.ok === "boolean") return false;
  const message = typeof body.message === "string" ? body.message : "";
  return /webhook/i.test(message) && /not registered/i.test(message);
}

/**
 * POST /api/dash/security/unlock. The one write that is guarded by a secret of the owner's: the
 * password is checked here, against DASHBOARD_UNLOCK_PASSWORD, before n8n is asked to clear the
 * lock. n8n gets `confirm: "UNLOCK"` and never the password. This path is deliberately not in
 * ENDPOINTS, so the generic proxy can't forward it without the check.
 */
async function handleUnlock(request: Request): Promise<Response> {
  const unsafe = rejectUnsafePost(request);
  if (unsafe) return unsafe;

  const raw = await readJsonBody(request);
  if (raw === null) return fail(400, "BAD_REQUEST", "Body must be valid JSON");
  let password: unknown;
  try {
    password = (JSON.parse(raw) as { password?: unknown } | null)?.password;
  } catch {
    password = undefined;
  }

  const refused = refusePassword(password);
  if (refused) return refused;
  return forwardToN8n("security/unlock", JSON.stringify({ confirm: "UNLOCK" }));
}

/**
 * Checks the owner's password (DASHBOARD_UNLOCK_PASSWORD) with the shared throttle. Null when it is
 * right; otherwise the response to send. Used by the unlock and by the EA chat.
 */
function refusePassword(password: unknown): Response | null {
  const verdict = verifyUnlockPassword(password);
  if (!verdict.ok) {
    switch (verdict.reason) {
      case "NOT_SET":
        if (process.env.NODE_ENV === "development") {
          console.warn(
            "[dash proxy] DASHBOARD_UNLOCK_PASSWORD is not set (or is too short); unlocking is closed.",
          );
        }
        return fail(
          503,
          "NOT_CONNECTED",
          "Unlocking isn't set up on this server. Ask whoever manages it to set the unlock password.",
          "dashboard",
        );
      case "MISSING":
        return fail(400, "BAD_REQUEST", "Enter the unlock password");
      case "BLOCKED":
        return blocked(verdict.retryAfterSec);
      case "WRONG":
        return verdict.retryAfterSec
          ? blocked(verdict.retryAfterSec)
          : fail(
              403,
              "BAD_REQUEST",
              `That password isn't right. ${verdict.triesLeft} ${verdict.triesLeft === 1 ? "try" : "tries"} left.`,
            );
    }
  }
  return null;
}

/**
 * The EA chat is open to whoever can open the dashboard (the owner asked for no chat password, 14 Oct
 * 2026), so it is rate-limited instead: at most CHAT_PER_MINUTE messages a minute, in memory, for the
 * whole server. Listing the change requests is not counted.
 */
const CHAT_PER_MINUTE = 20;
let chatWindowStart = 0;
let chatCount = 0;

/** For tests: forget the chat rate window. */
export function resetChatRate() {
  chatWindowStart = 0;
  chatCount = 0;
}

function chatRateLimited(now = Date.now()): Response | null {
  if (now - chatWindowStart >= 60_000) {
    chatWindowStart = now;
    chatCount = 0;
  }
  chatCount += 1;
  if (chatCount <= CHAT_PER_MINUTE) return null;
  const wait = Math.ceil((chatWindowStart + 60_000 - now) / 1000);
  const res = fail(429, "BAD_REQUEST", `Too many messages. Try again in ${waitWords(wait)}.`);
  res.headers.set("retry-after", String(wait));
  return res;
}

/**
 * POST /api/dash/assistant/ask: the chat with the owner's EA (an OpenClaw agent with no tools, behind
 * n8n's DASH · Assistant). It can only answer, save a preference, re-plan, or queue a dashboard change
 * for the coder, which opens a pull request (a person merges it, or, where the owner turned that on, a
 * small looks-only change merges itself after the checks and `op: "undo"` reverts it). Not in
 * ENDPOINTS: it has its own checks and a rate limit here.
 */
async function handleAssistant(request: Request): Promise<Response> {
  const unsafe = rejectUnsafePost(request);
  if (unsafe) return unsafe;

  const raw = await readJsonBody(request);
  if (raw === null) return fail(400, "BAD_REQUEST", "Body must be valid JSON");
  const body = (JSON.parse(raw) ?? {}) as {
    message?: unknown;
    sessionId?: unknown;
    op?: unknown;
    id?: unknown;
  };

  // the change requests the chat queued for the EA's coder, with their status and pull request links
  if (body.op === "requests") return forwardToN8n("assistant/requests", "{}");

  const limited = chatRateLimited();
  if (limited) return limited;

  // Undo on a change that went live by itself: n8n only accepts it for a merged change, and the coder
  // reverts it within a minute
  if (body.op === "undo") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!/^cr[a-z0-9]{1,24}$/.test(id)) return fail(400, "BAD_REQUEST", "Bad request id");
    return forwardToN8n(
      "assistant/requests/update",
      JSON.stringify({ id, status: "undo_requested", note: "You asked to undo it" }),
    );
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return fail(400, "BAD_REQUEST", "Type a message");
  if (message.length > 2000) return fail(400, "BAD_REQUEST", "Keep it under 2000 characters");
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(sessionId)) return fail(400, "BAD_REQUEST", "Bad session id");

  return forwardToN8n("assistant/ask", JSON.stringify({ message, sessionId }));
}

function blocked(retryAfterSec: number): Response {
  const res = fail(
    429,
    "BAD_REQUEST",
    `Too many wrong passwords. Try again in ${waitWords(retryAfterSec)}.`,
  );
  res.headers.set("retry-after", String(retryAfterSec));
  return res;
}

export async function handleDashRequest(
  pathSegments: string[],
  request: Request,
): Promise<Response> {
  const path = pathSegments.join("/");
  if (path === "security/unlock") return handleUnlock(request);
  if (path === "assistant/ask") return handleAssistant(request);
  if (!isAllowedPath(path)) return fail(404, "NOT_FOUND", "Unknown endpoint");

  const unsafe = rejectUnsafePost(request);
  if (unsafe) return unsafe;

  const body = await readJsonBody(request);
  if (body === null) return fail(400, "BAD_REQUEST", "Body must be valid JSON");

  return forwardToN8n(path, body);
}
