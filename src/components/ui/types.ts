import type { ReactNode } from "react";

/** Life areas. Colour always comes with the word (tag) or a legend. */
export type Focus = "personal" | "family" | "work";

export type IconName =
  | "today"
  | "tasks"
  | "brain"
  | "life"
  | "agents"
  | "search"
  | "settings"
  | "sliders"
  | "apps"
  | "help"
  | "moon"
  | "sun"
  | "chevron"
  | "chevron-right"
  | "mic"
  | "attach"
  | "send"
  | "arrow"
  | "arrow-up"
  | "route"
  | "lock"
  | "check"
  | "plus"
  | "talk"
  | "keyboard"
  | "plug"
  | "close"
  | "sidebar";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type TagTone = Focus | "accent" | "success" | "danger" | "outline" | "neutral";

export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** When set, the item renders as a link (client-side navigation). */
  href?: string;
}

export interface FocusOption {
  id: string;
  label: string;
  dot?: Focus;
  count?: number;
}

export interface CalendarEvent {
  title: string;
  start: string;
  end: string;
  focus?: Focus;
  protected?: boolean;
}

export interface StatItem {
  label: string;
  value: ReactNode | null;
  note?: string;
}

export interface SegmentOption {
  id: string;
  label: ReactNode;
}
