import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";
import { Icon } from "./Icon";
import type { ButtonVariant, IconName } from "./types";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
}

/** One primary button per view. */
export function Button({
  variant = "secondary",
  size,
  icon,
  iconRight,
  block,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      className={cx(
        "pd-btn",
        `pd-btn-${variant}`,
        size === "sm" && "pd-btn-sm",
        block && "pd-btn-block",
        className,
      )}
    >
      {icon ? <Icon name={icon} size={size === "sm" ? "sm" : undefined} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size="sm" /> : null}
    </button>
  );
}
