"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DashResult, Settings, SettingsPatch } from "@/types/dash";
import { dashApi, viewerTimeZone } from "./client";
import { isDashError } from "./errors";
import { useFocusValue } from "./focus";
import { dashKey } from "./keys";
import { deepMerge, leafPaths } from "./merge";

export const SETTINGS_DEBOUNCE_MS = 400;

/** Which of the patched fields does a BAD_REQUEST message blame? Falls back to all of them. */
export function blamedPaths(paths: string[], message: string): string[] {
  const lower = message.toLowerCase();
  const hit = paths.filter((p) => {
    const leaf = p.split(".").at(-1) ?? p;
    return lower.includes(p.toLowerCase()) || lower.includes(leaf.toLowerCase());
  });
  return hit.length ? hit : paths;
}

/**
 * Settings edits: applied to the cache at once (optimistic), merged into one patch and sent 400ms
 * after the last change. If the server refuses, the cache is rolled back and the server's message
 * is kept per field so the page can show it beside the control.
 */
export function useSettingsPatch() {
  const qc = useQueryClient();
  const focus = useFocusValue();
  const [tz] = useState(viewerTimeZone);
  const key = dashKey("settings/get", {}, focus, tz);
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  });

  const pending = useRef<SettingsPatch>({});
  const snapshot = useRef<DashResult<Settings> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (patch: SettingsPatch) => dashApi<Settings>("settings/update", { patch }),
  });
  const mutateAsync = mutation.mutateAsync;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const patch = pending.current;
    const paths = leafPaths(patch);
    if (paths.length === 0) return;
    const before = snapshot.current;
    pending.current = {};
    snapshot.current = undefined;

    try {
      const result = await mutateAsync(patch);
      // Edits made while the request was in flight stay on top of the server's copy.
      qc.setQueryData<DashResult<Settings>>(keyRef.current, {
        ...result,
        data: deepMerge(result.data, pending.current),
      });
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([p]) => !paths.includes(p))));
    } catch (error) {
      if (before) {
        qc.setQueryData<DashResult<Settings>>(keyRef.current, {
          ...before,
          data: deepMerge(before.data, pending.current),
        });
      }
      const message = isDashError(error) ? error.message : "Couldn't save that. Try again.";
      const blamed = blamedPaths(paths, message);
      setErrors((e) => ({ ...e, ...Object.fromEntries(blamed.map((p) => [p, message])) }));
    }
  }, [mutateAsync, qc]);

  const update = useCallback(
    (partial: SettingsPatch) => {
      if (!snapshot.current)
        snapshot.current = qc.getQueryData<DashResult<Settings>>(keyRef.current);
      pending.current = deepMerge(pending.current, partial);
      qc.setQueryData<DashResult<Settings>>(keyRef.current, (old) =>
        old ? { ...old, data: deepMerge(old.data, partial) } : old,
      );
      const touched = leafPaths(partial);
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([p]) => !touched.includes(p))));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SETTINGS_DEBOUNCE_MS);
    },
    [flush, qc],
  );

  // Don't lose an edit made just before leaving the page.
  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  return { update, flush, errors, saving: mutation.isPending };
}
