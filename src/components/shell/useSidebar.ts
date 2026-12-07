"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import {
  SIDEBAR_COLLAPSE_BELOW,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_STORAGE_KEY,
  SIDEBAR_WIDTH_STORAGE_KEY,
  SIDEBAR_WIDTH_VAR,
  applySidebar,
  clampSidebarWidth,
  readSidebarPreference,
  type SidebarState,
} from "@/lib/sidebar";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

const root = () => document.documentElement;
const isCollapsed = () => root().getAttribute("data-sidebar") === "collapsed";
const currentWidth = () => {
  const n = Number.parseInt(root().style.getPropertyValue(SIDEBAR_WIDTH_VAR), 10);
  return Number.isFinite(n) ? n : SIDEBAR_DEFAULT_WIDTH;
};

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the choice still applies for this page view */
  }
}

/**
 * Sidebar state, shared by every consumer. It lives on <html> (data-sidebar and --sidebar-expanded),
 * which an inline head script sets before first paint; CSS does the rest. Choices made with the
 * toggle or the drag handle are remembered; without one the sidebar follows the window width.
 */
export function useSidebar() {
  const collapsed = useSyncExternalStore(subscribe, isCollapsed, () => false);
  const width = useSyncExternalStore(subscribe, currentWidth, () => SIDEBAR_DEFAULT_WIDTH);

  // React's dev-mode remount can clear attributes the head script set; re-apply on mount.
  useLayoutEffect(() => {
    applySidebar();
    notify();
  }, []);

  // With no saved choice, follow the window width as it is resized.
  useEffect(() => {
    function onResize() {
      if (readSidebarPreference()) return;
      applySidebar();
      notify();
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const setCollapsed = useCallback((next: boolean) => {
    if (isCollapsed() === next) return;
    const state: SidebarState = next ? "collapsed" : "expanded";
    remember(SIDEBAR_STORAGE_KEY, state);
    root().setAttribute("data-sidebar", state);
    notify();
  }, []);

  const setWidth = useCallback((next: number) => {
    const clamped = clampSidebarWidth(next);
    if (clamped === currentWidth()) return;
    remember(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
    root().style.setProperty(SIDEBAR_WIDTH_VAR, `${clamped}px`);
    notify();
  }, []);

  const toggle = useCallback(() => setCollapsed(!isCollapsed()), [setCollapsed]);

  const resize = useMemo(
    () => ({
      width,
      min: SIDEBAR_MIN_WIDTH,
      max: SIDEBAR_MAX_WIDTH,
      collapseBelow: SIDEBAR_COLLAPSE_BELOW,
      onWidthChange: setWidth,
      onCollapsedChange: setCollapsed,
      onReset: () => {
        setWidth(SIDEBAR_DEFAULT_WIDTH);
        setCollapsed(false);
      },
    }),
    [width, setWidth, setCollapsed],
  );

  return { collapsed, toggle, resize };
}
