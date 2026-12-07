import type { QueryClient } from "@tanstack/react-query";
import type { FocusFilter } from "@/types/dash";
import { isFocusAware } from "./endpoints";

/**
 * Query keys are ["dash", path, params, tz] plus focus for focus-aware endpoints, so a changed
 * param, time zone or (where relevant) focus always means a different cache entry and a refetch.
 */
export function dashKey(path: string, params: unknown, focus: FocusFilter, tz: string) {
  return isFocusAware(path)
    ? (["dash", path, params ?? {}, tz, focus] as const)
    : (["dash", path, params ?? {}, tz] as const);
}

/** Invalidate every cached query whose path starts with one of the prefixes. */
export function invalidateDash(qc: QueryClient, ...prefixes: string[]) {
  return qc.invalidateQueries({
    predicate: (q) =>
      q.queryKey[0] === "dash" &&
      typeof q.queryKey[1] === "string" &&
      prefixes.some((p) => (q.queryKey[1] as string).startsWith(p)),
  });
}

/** Everything focus-aware (after the focus map changes). */
export function invalidateAllDash(qc: QueryClient) {
  return qc.invalidateQueries({ queryKey: ["dash"] });
}
