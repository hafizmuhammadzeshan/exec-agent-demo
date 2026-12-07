import type { ReactNode } from "react";
import { cx } from "./cx";

export interface BadgeProps {
  /** `accent` for non-zero counts, `danger` for failures. Omit for a neutral count. */
  tone?: "accent" | "danger";
  label?: string;
  children: ReactNode;
}

export function Badge({ tone, label, children }: BadgeProps) {
  return (
    <span className={cx("pd-badge", tone && `pd-badge-${tone}`)} aria-label={label}>
      {children}
    </span>
  );
}
