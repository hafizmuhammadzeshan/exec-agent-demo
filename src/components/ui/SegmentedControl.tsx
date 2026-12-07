"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { cx } from "./cx";
import { useControllable } from "./useControllable";
import type { SegmentOption } from "./types";

export interface SegmentedControlProps {
  options: (string | SegmentOption)[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** Accessible name for the group. */
  label: string;
  block?: boolean;
  size?: "sm" | "md";
}

function arrowDirection(key: string): -1 | 0 | 1 {
  if (key === "ArrowRight" || key === "ArrowDown") return 1;
  if (key === "ArrowLeft" || key === "ArrowUp") return -1;
  return 0;
}

export function SegmentedControl({
  options,
  value,
  defaultValue,
  onChange,
  label,
  block,
  size,
}: SegmentedControlProps) {
  const opts: { id: string; label: ReactNode }[] = options.map((o) =>
    typeof o === "string" ? { id: o, label: o } : o,
  );
  const [current, set] = useControllable(value, defaultValue ?? opts[0]?.id ?? "", onChange);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const dir = arrowDirection(e.key);
    if (!dir) return;
    e.preventDefault();
    const index = opts.findIndex((o) => o.id === current);
    const nextIndex = (index + dir + opts.length) % opts.length;
    const next = opts[nextIndex];
    if (!next) return;
    set(next.id);
    e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[nextIndex]?.focus();
  }

  return (
    <div
      className={cx("pd-seg", block && "pd-seg-block", size === "sm" && "pd-seg-sm")}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {opts.map((o) => {
        const checked = current === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            className="pd-seg-item"
            aria-checked={checked ? "true" : "false"}
            tabIndex={checked ? 0 : -1}
            onClick={() => set(o.id)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
