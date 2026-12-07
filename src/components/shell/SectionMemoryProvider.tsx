"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { SectionMemoryContext, type SectionMemory } from "@/components/ui/SectionMemory";
import { dashApi } from "@/lib/dash/client";
import { isDashError } from "@/lib/dash/errors";
import { useSettingsQuery } from "@/lib/dash/hooks";
import {
  isSectionCollapsed,
  markSectionsSynced,
  mergeServerSections,
  setSectionCollapsed,
  subscribeSections,
  unsyncedSections,
} from "@/lib/dash/sections";
import type { DashResult, Settings } from "@/types/dash";

export const SECTIONS_SYNC_MS = 400;

/**
 * Remembers which sections are collapsed, per page, on this device and in settings, so a collapsed
 * section stays collapsed after a reload and on the owner's other devices. Sits inside LockGate, so
 * nothing is sent while the dashboard is locked or paused.
 */
export function SectionMemoryProvider({ children }: { children: ReactNode }) {
  const [first] = usePathname().split("/").filter(Boolean);
  const page = first ?? "today";
  const qc = useQueryClient();
  const settings = useSettingsQuery();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const send = useCallback(async () => {
    const sent = unsyncedSections();
    if (Object.keys(sent).length === 0) return;
    try {
      const result = await dashApi<Settings>("settings/update", {
        patch: { security: { collapsed: sent } },
      });
      markSectionsSynced(sent);
      // only this field: other settings may hold optimistic edits from the Settings page
      const collapsed = result.data.security?.collapsed;
      qc.setQueriesData<DashResult<Settings>>({ queryKey: ["dash", "settings/get"] }, (old) =>
        old
          ? { ...old, data: { ...old.data, security: { ...old.data.security, collapsed } } }
          : old,
      );
    } catch (error) {
      // a refusal won't change on a retry: keep the choice on this device only
      if (isDashError(error) && error.code === "BAD_REQUEST") markSectionsSynced(sent);
    }
  }, [qc]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void send(), SECTIONS_SYNC_MS);
  }, [send]);

  // a toggle the server never confirmed (a reload straight after it, or a failed save) goes again
  useEffect(() => {
    schedule();
    return () => clearTimeout(timer.current);
  }, [schedule]);

  const server = settings.data?.data.security?.collapsed;
  const loaded = settings.isSuccess;
  useEffect(() => {
    if (loaded) mergeServerSections(server);
  }, [loaded, server]);

  const memory = useMemo<SectionMemory>(
    () => ({
      subscribe: subscribeSections,
      get: (key) => isSectionCollapsed(`${page}.${key}`),
      set: (key, collapsed) => {
        setSectionCollapsed(`${page}.${key}`, collapsed);
        schedule();
      },
    }),
    [page, schedule],
  );

  return <SectionMemoryContext.Provider value={memory}>{children}</SectionMemoryContext.Provider>;
}
