import type { ReactNode } from "react";
import { cx } from "./cx";
import type { Focus } from "./types";

export interface ChipProps {
  selected?: boolean;
  onClick?: () => void;
  count?: number;
  dot?: Focus;
  children: ReactNode;
}

export function Chip({ selected, onClick, count, dot, children }: ChipProps) {
  return (
    <button
      type="button"
      className="pd-chip"
      aria-pressed={selected ? "true" : "false"}
      onClick={onClick}
    >
      {dot ? <span className={cx("pd-tag-dot", `pd-chip-dot-${dot}`)} /> : null}
      {children}
      {count != null ? <span className="pd-chip-count">{count}</span> : null}
    </button>
  );
}
