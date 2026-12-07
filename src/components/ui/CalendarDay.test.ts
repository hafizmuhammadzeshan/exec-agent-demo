import { describe, expect, it } from "vitest";
import { layoutColumns } from "./CalendarDay";

const ev = (start: string, end: string) => ({ start, end });

describe("CalendarDay overlapping events", () => {
  it("an event that overlaps nothing keeps the full width", () => {
    expect(layoutColumns([ev("09:00", "10:00"), ev("10:00", "11:00")])).toEqual([
      { col: 0, cols: 1 },
      { col: 0, cols: 1 },
    ]);
  });

  it("two overlapping events sit side by side", () => {
    expect(layoutColumns([ev("13:15", "15:45"), ev("14:30", "16:00")])).toEqual([
      { col: 0, cols: 2 },
      { col: 1, cols: 2 },
    ]);
  });

  it("the screenshot's pile-up: a long event with a short one and another under it get three columns", () => {
    // Unavailable 01:00–09:00, Get Forum 04:45–05:00 (drawn ~30 min tall), Unavailable Family 05:00–09:00
    const out = layoutColumns([ev("01:00", "09:00"), ev("04:45", "05:00"), ev("05:00", "09:00")]);
    expect(out.map((o) => o.cols)).toEqual([3, 3, 3]);
    expect(new Set(out.map((o) => o.col))).toEqual(new Set([0, 1, 2]));
  });

  it("back-to-back events of an hour or more reuse a column", () => {
    const out = layoutColumns([ev("01:00", "09:00"), ev("02:00", "04:00"), ev("05:00", "09:00")]);
    expect(out).toEqual([
      { col: 0, cols: 2 },
      { col: 1, cols: 2 },
      { col: 1, cols: 2 },
    ]);
  });

  it("three at once take three columns; a later event on its own is full width again", () => {
    const out = layoutColumns([
      ev("13:00", "14:00"),
      ev("13:15", "15:45"),
      ev("13:30", "14:00"),
      ev("17:00", "18:00"),
    ]);
    expect(out.map((o) => o.cols)).toEqual([3, 3, 3, 1]);
    expect(new Set(out.slice(0, 3).map((o) => o.col))).toEqual(new Set([0, 1, 2]));
  });

  it("keeps the caller's order in the result", () => {
    const out = layoutColumns([ev("10:00", "11:00"), ev("09:00", "10:30")]);
    expect(out).toEqual([
      { col: 1, cols: 2 },
      { col: 0, cols: 2 },
    ]);
  });
});
