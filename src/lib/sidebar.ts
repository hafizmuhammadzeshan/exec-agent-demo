export type SidebarState = "expanded" | "collapsed";

export const SIDEBAR_STORAGE_KEY = "sidebar";
export const SIDEBAR_WIDTH_STORAGE_KEY = "sidebar-width";
/** The CSS custom property on <html> that holds the expanded width (read by globals.css). */
export const SIDEBAR_WIDTH_VAR = "--sidebar-expanded";

export const SIDEBAR_RAIL_WIDTH = 64;
export const SIDEBAR_DEFAULT_WIDTH = 232;
export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 400;
/** Dragging the edge narrower than this collapses to the rail; dragging past it expands again. */
export const SIDEBAR_COLLAPSE_BELOW = 140;
/** Below this viewport width the sidebar starts as an icon rail unless the user chose otherwise. */
export const SIDEBAR_AUTO_BREAKPOINT = 1024;

export function parseSidebarPreference(value: string | null | undefined): SidebarState | null {
  return value === "expanded" || value === "collapsed" ? value : null;
}

/** An explicit choice always wins; otherwise collapse on narrower screens. */
export function resolveSidebar(
  preference: SidebarState | null,
  viewportWidth: number,
): SidebarState {
  if (preference) return preference;
  return viewportWidth < SIDEBAR_AUTO_BREAKPOINT ? "collapsed" : "expanded";
}

export function clampSidebarWidth(width: number): number {
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width)));
}

/** A saved width, or null when missing or outside the allowed range. */
export function parseSidebarWidth(value: string | null | undefined): number | null {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n >= SIDEBAR_MIN_WIDTH && n <= SIDEBAR_MAX_WIDTH ? n : null;
}

export function readSidebarPreference(): SidebarState | null {
  try {
    return parseSidebarPreference(window.localStorage.getItem(SIDEBAR_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function readSidebarWidth(): number {
  try {
    return (
      parseSidebarWidth(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)) ??
      SIDEBAR_DEFAULT_WIDTH
    );
  } catch {
    return SIDEBAR_DEFAULT_WIDTH;
  }
}

/** Sets data-sidebar="expanded|collapsed" and the saved width on <html>. Returns the state. */
export function applySidebar(): SidebarState {
  const state = resolveSidebar(readSidebarPreference(), window.innerWidth);
  document.documentElement.setAttribute("data-sidebar", state);
  document.documentElement.style.setProperty(SIDEBAR_WIDTH_VAR, `${readSidebarWidth()}px`);
  return state;
}

/** Runs in <head> before first paint so the sidebar never jumps. Keep in sync with the above. */
export const SIDEBAR_INIT_SCRIPT = `(function(){try{var d=document.documentElement,p=localStorage.getItem("${SIDEBAR_STORAGE_KEY}");if(p!=="expanded"&&p!=="collapsed")p=window.innerWidth<${SIDEBAR_AUTO_BREAKPOINT}?"collapsed":"expanded";d.setAttribute("data-sidebar",p);var w=parseInt(localStorage.getItem("${SIDEBAR_WIDTH_STORAGE_KEY}"),10);if(w>=${SIDEBAR_MIN_WIDTH}&&w<=${SIDEBAR_MAX_WIDTH})d.style.setProperty("${SIDEBAR_WIDTH_VAR}",w+"px")}catch(e){}})()`;
