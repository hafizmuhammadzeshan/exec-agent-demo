import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import { Icon } from "./Icon";
import type { ButtonVariant, IconName } from "./types";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Required: becomes the tooltip and the aria-label. */
  label: string;
  variant?: ButtonVariant;
  size?: "sm" | "md";
}

export function IconButton({
  icon,
  label,
  variant = "ghost",
  size,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        "pd-btn pd-iconbtn",
        `pd-btn-${variant}`,
        size === "sm" && "pd-btn-sm",
        className,
      )}
    >
      <Icon name={icon} size={size === "sm" ? "sm" : undefined} />
    </button>
  );
}
