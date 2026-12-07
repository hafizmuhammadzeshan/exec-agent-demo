"use client";

import { useSyncExternalStore } from "react";
import type { FocusFilter } from "@/types/dash";
import { getCurrentFocus, setCurrentFocus } from "./client";

/**
 * The global focus filter ("everything" | personal | family | work). It lives outside React so
 * dashApi can add it to every request, and components subscribe to it. Changing it changes the
 * query key of every focus-aware query, which refetches them.
 */
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setFocus(next: FocusFilter) {
  if (getCurrentFocus() === next) return;
  setCurrentFocus(next);
  listeners.forEach((fn) => fn());
}

export function useFocusValue(): FocusFilter {
  return useSyncExternalStore(subscribe, getCurrentFocus, () => "everything" as const);
}
