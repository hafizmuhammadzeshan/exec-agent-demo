import { createHash, timingSafeEqual } from "node:crypto";

/**
 * The unlock password, checked on the server only. The dashboard has no login of its own, so this
 * is what keeps whoever opens the URL from undoing the emergency lock. n8n never sees the password:
 * the proxy checks it here and only then asks n8n to clear the lock.
 *
 * Env (server only): DASHBOARD_UNLOCK_PASSWORD, exactly PASSWORD_LENGTH characters. While it is
 * unset or any other length, unlocking stays closed (like MCP_API_KEY). Eight characters is enough
 * because guesses are throttled (below), not because the password could withstand offline cracking.
 *
 * Throttling is in memory, global (not per visitor) and survives only until the server restarts:
 * after MAX_FAILURES wrong tries every attempt is refused for a pause that doubles each time, up to
 * an hour, and a right password resets it. An attacker can keep the owner waiting; they can't get in.
 */
export const PASSWORD_LENGTH = 8;
const MAX_FAILURES = 5;
const BASE_BLOCK_MS = 5 * 60_000;
const MAX_BLOCK_MS = 60 * 60_000;

export type UnlockVerdict =
  | { ok: true }
  | { ok: false; reason: "NOT_SET" | "MISSING" }
  | { ok: false; reason: "BLOCKED"; retryAfterSec: number }
  | { ok: false; reason: "WRONG"; triesLeft: number; retryAfterSec?: number };

let failures = 0;
let strikes = 0;
let blockedUntil = 0;

/** For tests: forget every wrong try and pause. */
export function resetUnlockThrottle() {
  failures = 0;
  strikes = 0;
  blockedUntil = 0;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** The configured password, or null while unlocking is closed. */
export function unlockPassword(): string | null {
  const password = process.env.DASHBOARD_UNLOCK_PASSWORD?.trim();
  return password?.length === PASSWORD_LENGTH ? password : null;
}

export function verifyUnlockPassword(input: unknown, now = Date.now()): UnlockVerdict {
  const expected = unlockPassword();
  if (!expected) return { ok: false, reason: "NOT_SET" };

  if (now < blockedUntil) {
    return { ok: false, reason: "BLOCKED", retryAfterSec: Math.ceil((blockedUntil - now) / 1000) };
  }

  const typed = typeof input === "string" ? input.trim() : "";
  if (!typed) return { ok: false, reason: "MISSING" };

  const right = timingSafeEqual(digest(typed), digest(expected));
  if (right) {
    resetUnlockThrottle();
    return { ok: true };
  }

  failures += 1;
  if (failures < MAX_FAILURES) {
    return { ok: false, reason: "WRONG", triesLeft: MAX_FAILURES - failures };
  }
  const pause = Math.min(BASE_BLOCK_MS * 2 ** strikes, MAX_BLOCK_MS);
  strikes += 1;
  failures = 0;
  blockedUntil = now + pause;
  return { ok: false, reason: "WRONG", triesLeft: 0, retryAfterSec: Math.ceil(pause / 1000) };
}

/** "5 minutes", "1 minute", "40 seconds": for the message shown while attempts are paused. */
export function waitWords(seconds: number): string {
  if (seconds >= 60) {
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}
