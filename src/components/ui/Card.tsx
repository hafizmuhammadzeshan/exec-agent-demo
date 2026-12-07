import { createElement, type HTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Adds `space-4` padding. */
  padded?: boolean;
  /** Divides direct children with `line` borders. */
  list?: boolean;
  /** Caps the height and scrolls the rows inside the card, for lists that can grow without bound. */
  scroll?: boolean;
  tone?: "danger";
  /** Element to render, e.g. "section" or "article". Defaults to "div". */
  as?: "div" | "section" | "article" | "li" | "aside";
  className?: string;
  children?: ReactNode;
}

export function Card({
  padded,
  list,
  scroll,
  tone,
  as = "div",
  className,
  children,
  ...rest
}: CardProps) {
  return createElement(
    as,
    {
      ...rest,
      className: cx(
        "pd-card",
        padded && "pd-card-pad",
        tone === "danger" && "pd-card-danger",
        list && "pd-list",
        scroll && "pd-scroll",
        className,
      ),
    },
    children,
  );
}
