"use client";

import { useCallback, useState } from "react";

/**
 * Controlled/uncontrolled state in one hook.
 * A defined `value` wins; otherwise local state seeded with `defaultValue` is used.
 */
export function useControllable<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (next: T) => void,
): [T, (next: T) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const current = value !== undefined ? value : inner;
  const set = useCallback(
    (next: T) => {
      setInner(next);
      onChange?.(next);
    },
    [onChange],
  );
  return [current, set];
}
