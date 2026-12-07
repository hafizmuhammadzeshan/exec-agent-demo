import { afterEach, describe, expect, it } from "vitest";
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_INIT_SCRIPT,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_STORAGE_KEY,
  SIDEBAR_WIDTH_STORAGE_KEY,
  SIDEBAR_WIDTH_VAR,
  applySidebar,
  clampSidebarWidth,
  parseSidebarPreference,
  parseSidebarWidth,
  resolveSidebar,
} from "./sidebar";

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-sidebar");
  document.documentElement.style.removeProperty(SIDEBAR_WIDTH_VAR);
});

describe("sidebar", () => {
  it("only accepts the two known states", () => {
    expect(parseSidebarPreference("collapsed")).toBe("collapsed");
    expect(parseSidebarPreference("expanded")).toBe("expanded");
    expect(parseSidebarPreference("wide")).toBeNull();
    expect(parseSidebarPreference(null)).toBeNull();
  });

  it("follows the window width until the user chooses", () => {
    expect(resolveSidebar(null, 1023)).toBe("collapsed");
    expect(resolveSidebar(null, 1024)).toBe("expanded");
    expect(resolveSidebar(null, 2558)).toBe("expanded");
  });

  it("an explicit choice beats the window width", () => {
    expect(resolveSidebar("expanded", 800)).toBe("expanded");
    expect(resolveSidebar("collapsed", 2558)).toBe("collapsed");
  });

  it("applySidebar sets data-sidebar from the saved choice", () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
    expect(applySidebar()).toBe("collapsed");
    expect(document.documentElement.getAttribute("data-sidebar")).toBe("collapsed");
  });

  it("the inline head script is valid and applies the same rule", () => {
    expect(() => new Function(SIDEBAR_INIT_SCRIPT)).not.toThrow();
    localStorage.setItem(SIDEBAR_STORAGE_KEY, "collapsed");
    new Function(SIDEBAR_INIT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-sidebar")).toBe("collapsed");
  });

  it("keeps the width between the minimum and maximum", () => {
    expect(clampSidebarWidth(50)).toBe(SIDEBAR_MIN_WIDTH);
    expect(clampSidebarWidth(9999)).toBe(SIDEBAR_MAX_WIDTH);
    expect(clampSidebarWidth(300.4)).toBe(300);
    expect(SIDEBAR_MIN_WIDTH).toBeLessThanOrEqual(SIDEBAR_DEFAULT_WIDTH);
    expect(SIDEBAR_DEFAULT_WIDTH).toBeLessThanOrEqual(SIDEBAR_MAX_WIDTH);
  });

  it("ignores saved widths that are junk or out of range", () => {
    expect(parseSidebarWidth("320")).toBe(320);
    expect(parseSidebarWidth("10")).toBeNull();
    expect(parseSidebarWidth("5000")).toBeNull();
    expect(parseSidebarWidth("wide")).toBeNull();
    expect(parseSidebarWidth(null)).toBeNull();
  });

  it("applies a saved width, and the head script does the same", () => {
    localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, "320");
    applySidebar();
    expect(document.documentElement.style.getPropertyValue(SIDEBAR_WIDTH_VAR)).toBe("320px");
    document.documentElement.style.removeProperty(SIDEBAR_WIDTH_VAR);
    new Function(SIDEBAR_INIT_SCRIPT)();
    expect(document.documentElement.style.getPropertyValue(SIDEBAR_WIDTH_VAR)).toBe("320px");
  });

  it("the head script ignores an out-of-range saved width", () => {
    localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, "5000");
    new Function(SIDEBAR_INIT_SCRIPT)();
    expect(document.documentElement.style.getPropertyValue(SIDEBAR_WIDTH_VAR)).toBe("");
  });
});
