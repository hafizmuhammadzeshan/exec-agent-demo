import type { ReactNode } from "react";
import { cx } from "./cx";
import type { TagTone } from "./types";

export interface TagProps {
  tone?: TagTone;
  /** Leading dot in the tone colour. */
  dot?: boolean;
  children: ReactNode;
}

export function Tag({ tone = "neutral", dot, children }: TagProps) {
  return (
    <span className={cx("pd-tag", `pd-tag-${tone}`)}>
      {dot ? <span className="pd-tag-dot" /> : null}
      {children}
    </span>
  );
}
