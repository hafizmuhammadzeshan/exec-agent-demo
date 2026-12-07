import type { DashEnvelope, DashResult, FocusFilter } from "@/types/dash";
import { DashError } from "./errors";

/**
 * The one function every dashboard call goes through. The browser only ever talks to
 * /api/dash/<path>; the server proxy adds the secret and forwards to n8n.
 */

let currentFocus: FocusFilter = "everything";
/** Set by FocusProvider so every call carries the global focus without each caller passing it. */
export function setCurrentFocus(focus: FocusFilter) {
  currentFocus = focus;
}
export const getCurrentFocus = (): FocusFilter => currentFocus;

export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export interface DashApiOptions {
  signal?: AbortSignal;
}

export async function dashApi<T>(
  path: string,
  body: Record<string, unknown> = {},
  options: DashApiOptions = {},
): Promise<DashResult<T>> {
  // tz and focus are added unless the caller passes them.
  const payload = { tz: viewerTimeZone(), focus: currentFocus, ...body };
  return postEnvelope<T>(`/api/dash/${path}`, payload, options);
}

/** WhatsApp (WAHA) actions: POST /api/whatsapp/<action>, same envelope and errors as dashApi. */
export function whatsappApi<T>(
  action: string,
  body: Record<string, unknown> = {},
  options: DashApiOptions = {},
): Promise<DashResult<T>> {
  return postEnvelope<T>(`/api/whatsapp/${action}`, body, options);
}

async function postEnvelope<T>(
  url: string,
  payload: Record<string, unknown>,
  options: DashApiOptions,
): Promise<DashResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: options.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new DashError("UPSTREAM_ERROR", "Could not reach the dashboard server");
  }

  let envelope: DashEnvelope<T> | undefined;
  try {
    envelope = (await res.json()) as DashEnvelope<T>;
  } catch {
    envelope = undefined;
  }

  if (envelope && envelope.ok === true) return { data: envelope.data, meta: envelope.meta ?? {} };

  if (envelope && envelope.ok === false && envelope.error) {
    const { code, message, source } = envelope.error;
    throw new DashError(code, message, source, res.status);
  }
  throw new DashError("INTERNAL", `Unexpected response (${res.status})`, undefined, res.status);
}
