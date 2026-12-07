export type ThemePreference = "auto" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "theme";
/** Dark is the first theme and the default. */
export const DEFAULT_THEME: ThemePreference = "dark";

export function parsePreference(value: string | null | undefined): ThemePreference {
  return value === "auto" || value === "light" || value === "dark" ? value : DEFAULT_THEME;
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "auto") return systemPrefersDark ? "dark" : "light";
  return preference;
}

export function readStoredPreference(): ThemePreference {
  try {
    return parsePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Sets data-theme="dark|light" on <html>. Returns what was applied. */
export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference, systemPrefersDark());
  document.documentElement.setAttribute("data-theme", resolved);
  return resolved;
}

/**
 * Runs in <head> before first paint so there is no flash of the wrong theme.
 * Keep in sync with parsePreference/resolveTheme above.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");if(p!=="auto"&&p!=="light"&&p!=="dark")p="${DEFAULT_THEME}";var d=window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.setAttribute("data-theme",p==="auto"?(d?"dark":"light"):p)}catch(e){}})()`;
