"use client";

import { useMemo, type ReactNode } from "react";
import { setFocus as setGlobalFocus, useFocusValue } from "@/lib/dash/focus";
import type { FocusFilter } from "@/types/dash";

export type FocusFilterId = FocusFilter;

/** The selected life area is shared by every page, so "Work" stays selected as you navigate. */
export function FocusProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useFocusFilter(): { focus: FocusFilter; setFocus: (id: FocusFilter) => void } {
  const focus = useFocusValue();
  return useMemo(() => ({ focus, setFocus: setGlobalFocus }), [focus]);
}
