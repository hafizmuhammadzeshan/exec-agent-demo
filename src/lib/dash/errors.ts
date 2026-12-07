import type { DashErrorCode } from "@/types/dash";

/** Typed failure from the dashboard API. */
export class DashError extends Error {
  readonly code: DashErrorCode;
  readonly source: string | undefined;
  readonly status: number;

  constructor(code: DashErrorCode, message: string, source?: string, status = 0) {
    super(message);
    this.name = "DashError";
    this.code = code;
    this.source = source;
    this.status = status;
  }
}

export const isDashError = (e: unknown): e is DashError => e instanceof DashError;

/** HTTP 423 or code LOCKED: the dashboard has been locked. */
export const isLocked = (e: unknown): boolean =>
  isDashError(e) && (e.code === "LOCKED" || e.status === 423);

/**
 * n8n has no live webhook for this call: its workflow is unpublished, which is what pausing the
 * agents does. The proxy turns n8n's "webhook not registered" 404 into this shape.
 */
export const isNotRunning = (e: unknown): boolean =>
  isDashError(e) && e.code === "NOT_FOUND" && e.source === "n8n";

/** Errors that will not get better by asking again. */
const NEVER_RETRY: ReadonlySet<DashErrorCode> = new Set([
  "BAD_REQUEST",
  "NOT_CONNECTED",
  "LOCKED",
  "AUTH",
  "NOT_FOUND",
]);

/** Retry once on UPSTREAM_ERROR / INTERNAL, never on the codes above. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isDashError(error) && NEVER_RETRY.has(error.code)) return false;
  return failureCount < 1;
}
