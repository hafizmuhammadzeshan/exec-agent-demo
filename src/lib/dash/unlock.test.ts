import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PASSWORD_LENGTH, resetUnlockThrottle, verifyUnlockPassword, waitWords } from "./unlock";

const PASSWORD = "v7Rk-2Mq";
const T0 = 1_000_000;
const MIN = 60_000;

beforeEach(() => {
  resetUnlockThrottle();
  vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", PASSWORD);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Five wrong tries at time `at`; returns the verdict of the fifth. */
function exhaust(at: number) {
  let last = verifyUnlockPassword("wrong", at);
  for (let i = 1; i < 5; i++) last = verifyUnlockPassword("wrong", at);
  return last;
}

describe("the password", () => {
  it("is closed while unset, or any length other than 8", () => {
    vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", "");
    expect(verifyUnlockPassword(PASSWORD, T0)).toEqual({ ok: false, reason: "NOT_SET" });
    for (const length of [PASSWORD_LENGTH - 1, PASSWORD_LENGTH + 1]) {
      const wrongLength = "x".repeat(length);
      vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", wrongLength);
      expect(verifyUnlockPassword(wrongLength, T0)).toEqual({ ok: false, reason: "NOT_SET" });
    }
  });

  it("accepts the right one, ignoring spaces around it", () => {
    expect(verifyUnlockPassword(PASSWORD, T0)).toEqual({ ok: true });
    expect(verifyUnlockPassword(`  ${PASSWORD}\n`, T0)).toEqual({ ok: true });
  });

  it("ignores a newline or space left in the env value", () => {
    vi.stubEnv("DASHBOARD_UNLOCK_PASSWORD", `${PASSWORD}\n`);
    expect(verifyUnlockPassword(PASSWORD, T0)).toEqual({ ok: true });
  });

  it("refuses an empty or non-string password without counting a wrong try", () => {
    for (const bad of [undefined, null, "", "   ", 123, { password: PASSWORD }]) {
      expect(verifyUnlockPassword(bad, T0)).toEqual({ ok: false, reason: "MISSING" });
    }
    expect(verifyUnlockPassword("wrong", T0)).toMatchObject({ reason: "WRONG", triesLeft: 4 });
  });

  it("refuses a different password, an extra character and a very long guess", () => {
    for (const bad of ["wrong", `${PASSWORD}x`, PASSWORD.slice(1), "x".repeat(10_000)]) {
      expect(verifyUnlockPassword(bad, T0)).toMatchObject({ ok: false, reason: "WRONG" });
    }
  });
});

describe("throttling", () => {
  it("counts the tries left", () => {
    expect(verifyUnlockPassword("wrong", T0)).toEqual({ ok: false, reason: "WRONG", triesLeft: 4 });
    expect(verifyUnlockPassword("wrong", T0)).toEqual({ ok: false, reason: "WRONG", triesLeft: 3 });
  });

  it("pauses for 5 minutes after 5 wrong tries, and refuses even the right password meanwhile", () => {
    expect(exhaust(T0)).toEqual({ ok: false, reason: "WRONG", triesLeft: 0, retryAfterSec: 300 });
    expect(verifyUnlockPassword(PASSWORD, T0 + MIN)).toEqual({
      ok: false,
      reason: "BLOCKED",
      retryAfterSec: 240,
    });
    expect(verifyUnlockPassword(PASSWORD, T0 + 5 * MIN)).toEqual({ ok: true });
  });

  it("doubles the pause each time, up to an hour", () => {
    const pauses: number[] = [];
    let now = T0;
    for (let i = 0; i < 6; i++) {
      const verdict = exhaust(now);
      if (verdict.ok || verdict.reason !== "WRONG") throw new Error("expected a pause");
      pauses.push(verdict.retryAfterSec!);
      now += verdict.retryAfterSec! * 1000;
    }
    expect(pauses).toEqual([300, 600, 1200, 2400, 3600, 3600]);
  });

  it("does not extend the pause when tries are made during it", () => {
    exhaust(T0);
    for (let i = 0; i < 20; i++) verifyUnlockPassword("wrong", T0 + MIN);
    expect(verifyUnlockPassword(PASSWORD, T0 + 5 * MIN)).toEqual({ ok: true });
  });

  it("a right password resets the count and the pauses", () => {
    verifyUnlockPassword("wrong", T0);
    verifyUnlockPassword("wrong", T0);
    expect(verifyUnlockPassword(PASSWORD, T0)).toEqual({ ok: true });
    expect(verifyUnlockPassword("wrong", T0)).toMatchObject({ triesLeft: 4 });

    resetUnlockThrottle();
    exhaust(T0); // first pause: 5 minutes
    expect(verifyUnlockPassword(PASSWORD, T0 + 5 * MIN)).toEqual({ ok: true });
    expect(exhaust(T0 + 6 * MIN)).toMatchObject({ retryAfterSec: 300 });
  });
});

describe("waitWords", () => {
  it("says minutes, rounding up, or seconds", () => {
    expect(waitWords(300)).toBe("5 minutes");
    expect(waitWords(61)).toBe("2 minutes");
    expect(waitWords(60)).toBe("1 minute");
    expect(waitWords(40)).toBe("40 seconds");
    expect(waitWords(1)).toBe("1 second");
  });
});
