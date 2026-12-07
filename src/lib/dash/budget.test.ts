import { describe, expect, it } from "vitest";
import { capConflict, parseCap } from "./budget";

describe("parseCap", () => {
  it.each([
    ["5", 5],
    [" 5.5 ", 5.5],
    ["0", 0],
    ["12.05", 12.05],
  ])("accepts %j", (text, value) => {
    expect(parseCap(text)).toEqual({ value });
  });

  it.each(["", "abc", "-1", "1.234", "1e3", "5,5", "NaN", "100001"])("rejects %j", (text) => {
    expect(parseCap(text)).toHaveProperty("error");
  });
});

describe("capConflict", () => {
  const caps = { daily: 5, surge: 5, monthly: 100 };
  it("keeps daily at or under monthly", () => {
    expect(capConflict("daily", 100, caps)).toBeNull();
    expect(capConflict("daily", 101, caps)).toMatch(/higher than the monthly/);
    expect(capConflict("monthly", 4, caps)).toMatch(/lower than the daily/);
    expect(capConflict("monthly", 5, caps)).toBeNull();
  });
  it("lets the urgent-work cap stand alone, and ignores unknown caps", () => {
    expect(capConflict("surge", 999, caps)).toBeNull();
    expect(capConflict("daily", 500, { daily: null, surge: null, monthly: null })).toBeNull();
  });
});
