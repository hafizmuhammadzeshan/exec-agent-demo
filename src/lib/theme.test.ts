import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, THEME_INIT_SCRIPT, parsePreference, resolveTheme } from "./theme";

describe("theme", () => {
  it("defaults to dark for missing or unknown values", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(parsePreference(null)).toBe("dark");
    expect(parsePreference("sepia")).toBe("dark");
  });

  it("accepts the three preferences", () => {
    expect(parsePreference("auto")).toBe("auto");
    expect(parsePreference("light")).toBe("light");
    expect(parsePreference("dark")).toBe("dark");
  });

  it("auto follows the system; explicit choices ignore it", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("the inline head script is valid JavaScript", () => {
    expect(THEME_INIT_SCRIPT).toContain("data-theme");
    expect(() => new Function(THEME_INIT_SCRIPT)).not.toThrow();
  });

  it("the inline head script applies a stored preference", () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    localStorage.setItem("theme", "light");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    localStorage.removeItem("theme");
  });
});
