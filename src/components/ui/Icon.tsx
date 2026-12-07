import { cx } from "./cx";
import type { IconName } from "./types";

/** 24-grid, 1.6 stroke, round caps, currentColor. Styled by .pd-icon. */
const PATHS: Record<IconName, string> = {
  today:
    "M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z",
  tasks: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8 12.5l2.8 2.8L16.5 9.5",
  brain:
    "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.9 10.6c.6.6.9 1.3.9 2.1V16h6v-.3c0-.8.3-1.5.9-2.1A6 6 0 0 0 12 3z",
  life: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
  agents:
    "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM5 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM19 3.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM5 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM19 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM6.1 6.1l4.1 4.1M17.9 6.1l-4.1 4.1M6.1 17.9l4.1-4.1M17.9 17.9l-4.1-4.1",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM16.2 16.2L21 21",
  settings:
    "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
  apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.6 9.2a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.5M12 17h.01",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  sun: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2",
  chevron: "M6 9l6 6 6-6",
  "chevron-right": "M9 6l6 6-6 6",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  attach:
    "M20.5 11.5l-8.4 8.4a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9",
  send: "M12 19V5M5.5 11.5L12 5l6.5 6.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  "arrow-up": "M12 19V5M5.5 11.5L12 5l6.5 6.5",
  route: "M5 12h12M13 8l4 4-4 4",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  talk: "M4 5h16v11H10l-5 4v-4H4z",
  keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  close: "M6 6l12 12M18 6L6 18",
  sidebar: "M4 5h16v14H4zM9.5 5v14",
};

export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps {
  name: IconName;
  /** Accessible name. Omit for decorative icons (they are hidden from assistive tech). */
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

export function Icon({ name, label, size, className }: IconProps) {
  return (
    <svg
      className={cx("pd-icon", size === "sm" && "pd-icon-sm", className)}
      viewBox="0 0 24 24"
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      <path d={PATHS[name] ?? PATHS.plus} />
    </svg>
  );
}
