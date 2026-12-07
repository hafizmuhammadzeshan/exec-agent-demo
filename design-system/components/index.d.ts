// Personal Dashboard — component types (documentation). Global: window.Dash. Needs React 18.
import type { ReactNode } from "react";

export type Focus = "personal" | "family" | "work";
export type IconName = "today"|"tasks"|"brain"|"life"|"agents"|"search"|"settings"|"sliders"|"apps"|"help"|"moon"|"sun"|"chevron"|"chevron-right"|"mic"|"attach"|"send"|"arrow"|"route"|"lock"|"check"|"plus"|"talk"|"keyboard"|"plug"|"close";

/** Wrap the app once; ownerName comes from the OWNER_NAME env var. */
export interface BrandProviderProps { ownerName?: string; productName?: string; children: ReactNode }
export interface BrandProps { subtitle?: string | false; collapsed?: boolean }
export declare function useBrand(): { ownerName: string; productName: string; initials: string; hasOwner: boolean };

export interface NavItem { id: string; label: string; icon: IconName; badge?: number }
export interface SidebarProps { active?: string; defaultActive?: string; onNavigate?: (id: string) => void; items?: NavItem[]; utility?: NavItem[] }
export interface PageHeaderProps { title: ReactNode; meta?: ReactNode; eyebrow?: ReactNode; hero?: boolean; actions?: ReactNode | null; onToggleTheme?: () => void }

export interface FocusOption { id: string; label: string; dot?: Focus; count?: number }
export interface FocusFilterProps { value?: string; defaultValue?: string; onChange?: (id: string) => void; options?: FocusOption[]; onSlicers?: () => void; label?: string }
export interface ChipProps { selected?: boolean; onClick?: () => void; count?: number; dot?: Focus; children: ReactNode }
export interface SegmentedControlProps { options: (string | { id: string; label: ReactNode })[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; label: string; block?: boolean; size?: "sm" | "md" }

export interface SectionProps { title: string; count?: number; hint?: string; actions?: ReactNode; defaultOpen?: boolean; children?: ReactNode }
export interface CardProps { padded?: boolean; list?: boolean; tone?: "danger"; as?: string; className?: string; children?: ReactNode }

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; icon?: IconName; iconRight?: IconName; block?: boolean }
export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { icon: IconName; label: string; variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }
export interface BadgeProps { tone?: "accent" | "danger"; label?: string; children: ReactNode }
export interface TagProps { tone?: Focus | "accent" | "success" | "danger" | "outline" | "neutral"; dot?: boolean; children: ReactNode }

export interface TaskRowProps { title: string; source?: string; due?: string; overdue?: boolean; focus?: Focus; done?: boolean; onToggle?: (done: boolean) => void; trailing?: ReactNode }
export interface EventRowProps { time: string | null; title: string; meta?: string | string[]; focus?: Focus }
export interface CalendarEvent { title: string; start: string; end: string; focus?: Focus; protected?: boolean }
export interface CalendarDayProps { events?: CalendarEvent[]; startHour?: number; endHour?: number; now?: string; legend?: boolean }
export interface StatGridProps { items: { label: string; value: ReactNode | null; note?: string }[] }

export interface ComposerProps { placeholder?: string; label?: string; hint?: string; rows?: number; onSubmit?: (text: string) => void; onDictate?: (() => void) | false; onAttach?: false; submitOnEnter?: boolean; disabled?: boolean }
export interface SearchFieldProps { placeholder?: string; label?: string; defaultValue?: string; shortcut?: string; onChange?: React.ChangeEventHandler<HTMLInputElement> }
export interface SwitchProps { label: string; checked?: boolean; defaultChecked?: boolean; onChange?: (on: boolean) => void }
export interface SettingRowProps { title: string; description?: string; control: ReactNode }

export interface EmptyStateProps { title?: string; description?: string; icon?: IconName; action?: string; onAction?: () => void; dashed?: boolean }
export interface CaptureItemProps { text: string; routedTo?: string; via?: string; when?: string; tags?: (string | { label: string; tone: TagProps["tone"] })[]; onEdit?: () => void }
export interface PortalTileProps { name: string; mark?: string; detail?: string; connected?: boolean; onClick?: () => void }
export interface HoldToConfirmProps { duration?: number; onConfirm?: () => void; children?: ReactNode }
export interface IconProps { name: IconName; label?: string; size?: "sm" | "md"; className?: string }
