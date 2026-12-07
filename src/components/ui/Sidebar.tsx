"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Badge } from "./Badge";
import { Brand } from "./Brand";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { useControllable } from "./useControllable";
import type { NavItem } from "./types";

export const NAV: NavItem[] = [
  { id: "today", label: "Today", icon: "today", href: "/" },
  { id: "tasks", label: "Tasks", icon: "tasks", href: "/tasks" },
  { id: "signals", label: "Signals", icon: "route", href: "/signals" },
  { id: "brain", label: "Brain", icon: "brain", href: "/brain" },
  { id: "agents", label: "Agents", icon: "agents", href: "/agents" },
  { id: "whatsapp", label: "WhatsApp", icon: "talk", href: "/whatsapp" },
];
export const NAV_UTILITY: NavItem[] = [
  { id: "find", label: "Find", icon: "search", href: "/find" },
  { id: "settings", label: "Settings", icon: "settings", href: "/settings" },
];

/** Drag-to-resize configuration. Widths are in px. */
export interface SidebarResize {
  /** Current expanded width. */
  width: number;
  min: number;
  max: number;
  /** Dragging the edge narrower than this collapses to the rail; dragging past it expands. */
  collapseBelow: number;
  onWidthChange: (width: number) => void;
  onCollapsedChange: (collapsed: boolean) => void;
  /** Double-click on the handle. */
  onReset: () => void;
}

export interface SidebarProps {
  active?: string;
  defaultActive?: string;
  onNavigate?: (id: string) => void;
  items?: NavItem[];
  utility?: NavItem[];
  /** Shows the collapse/expand icon button beside the name (≥768px). */
  onToggle?: () => void;
  /** Reflects the current state on the toggle's label and aria-expanded. */
  collapsed?: boolean;
  /** Adds a drag handle on the right edge. */
  resize?: SidebarResize;
}

const PEEK_IN_MS = 120;
const PEEK_OUT_MS = 200;
const KEY_STEP = 16;

/**
 * Expanded sidebar or icon rail (≥768px), bottom tab bar below (CSS only).
 * When collapsed: hovering peeks it open over the page, tapping empty space expands it for good,
 * and the right edge can be dragged to resize.
 */
export function Sidebar({
  active,
  defaultActive = "today",
  onNavigate,
  items = NAV,
  utility = NAV_UTILITY,
  onToggle,
  collapsed = false,
  resize,
}: SidebarProps) {
  const [current, set] = useControllable(active, defaultActive, onNavigate);
  const asideRef = useRef<HTMLElement>(null);
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** After clicking collapse (or dragging), don't re-open on hover until the pointer has left. */
  const suppressPeek = useRef(false);
  const dragging = useRef(false);
  /** True only when the current peek was opened by keyboard focus (so blur may close it). */
  const focusPeek = useRef(false);

  const peeking = collapsed && peek;

  useEffect(
    () => () => {
      clearTimeout(peekTimer.current);
      document.documentElement.classList.remove("pd-resizing");
    },
    [],
  );

  function schedulePeek(next: boolean, delay: number) {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeek(next), delay);
  }
  function closePeek() {
    clearTimeout(peekTimer.current);
    focusPeek.current = false;
    setPeek(false);
  }

  function onPointerEnter(e: PointerEvent) {
    if (!collapsed || e.pointerType !== "mouse" || suppressPeek.current || dragging.current) return;
    schedulePeek(true, PEEK_IN_MS);
  }
  function onPointerLeave() {
    suppressPeek.current = false;
    schedulePeek(false, PEEK_OUT_MS);
  }
  function onFocus(e: FocusEvent<HTMLElement>) {
    // Keyboard users get the same peek; mouse clicks (not :focus-visible) don't.
    if (collapsed && e.target.matches(":focus-visible")) {
      focusPeek.current = true;
      setPeekNow(true);
    }
  }
  function onBlur(e: FocusEvent<HTMLElement>) {
    // A hover peek must survive a blur: mouse-down on empty space blurs the last-focused button.
    if (focusPeek.current && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
      focusPeek.current = false;
      closePeek();
    }
  }
  function setPeekNow(next: boolean) {
    clearTimeout(peekTimer.current);
    setPeek(next);
  }

  function toggle() {
    suppressPeek.current = true;
    closePeek();
    onToggle?.();
  }

  /** Collapsed + tap on empty space (not a link, button or the resize handle) → expand. */
  function onAsideClick(e: MouseEvent<HTMLElement>) {
    if (!collapsed || !onToggle) return;
    if ((e.target as HTMLElement).closest("a, button, [role=separator]")) return;
    toggle();
  }

  function onHandlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!resize || e.button !== 0) return;
    e.preventDefault();
    // Capture keeps the drag alive when the pointer leaves the thin handle (absent in jsdom).
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragging.current = true;
    suppressPeek.current = true;
    closePeek();
    document.documentElement.classList.add("pd-resizing");
  }
  function onHandlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!resize || !dragging.current) return;
    const left = asideRef.current?.getBoundingClientRect().left ?? 0;
    const next = e.clientX - left;
    if (next < resize.collapseBelow) {
      resize.onCollapsedChange(true);
      return;
    }
    resize.onCollapsedChange(false);
    resize.onWidthChange(Math.min(resize.max, Math.max(resize.min, next)));
  }
  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    document.documentElement.classList.remove("pd-resizing");
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }
  function onHandleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!resize) return;
    const step = e.shiftKey ? KEY_STEP * 3 : KEY_STEP;
    const shown = collapsed ? resize.min : resize.width;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = collapsed ? resize.width : shown + step;
    else if (e.key === "ArrowLeft") next = shown - step;
    else if (e.key === "Home") next = resize.min;
    else if (e.key === "End") next = resize.max;
    else if (e.key === "Enter") {
      e.preventDefault();
      resize.onReset();
      return;
    }
    if (next === null) return;
    e.preventDefault();
    if (e.key === "ArrowLeft" && !collapsed && next < resize.min) {
      resize.onCollapsedChange(true);
      return;
    }
    resize.onCollapsedChange(false);
    resize.onWidthChange(Math.min(resize.max, Math.max(resize.min, next)));
  }

  function renderItem(n: NavItem) {
    const ariaCurrent = current === n.id ? ("page" as const) : undefined;
    const content = (
      <>
        <Icon name={n.icon} />
        <span className="pd-nav-label">{n.label}</span>
        {n.badge ? <Badge tone="accent">{n.badge}</Badge> : null}
      </>
    );
    return n.href ? (
      <Link
        key={n.id}
        href={n.href}
        className="pd-nav-item"
        aria-current={ariaCurrent}
        title={n.label}
        onClick={() => set(n.id)}
      >
        {content}
      </Link>
    ) : (
      <button
        key={n.id}
        type="button"
        className="pd-nav-item"
        aria-current={ariaCurrent}
        title={n.label}
        onClick={() => set(n.id)}
      >
        {content}
      </button>
    );
  }

  return (
    <aside
      ref={asideRef}
      className="pd-sidebar"
      data-peek={peeking ? "true" : undefined}
      onClick={onAsideClick}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <div className="pd-sidebar-head">
        <Brand />
        {onToggle ? (
          <IconButton
            icon="sidebar"
            label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            size="sm"
            className="pd-sidebar-toggle"
            onClick={toggle}
          />
        ) : null}
      </div>
      <nav className="pd-nav" aria-label="Main">
        {items.map(renderItem)}
      </nav>
      <nav className="pd-nav pd-sidebar-foot" aria-label="Utility">
        {utility.map(renderItem)}
      </nav>
      {resize ? (
        <div
          className="pd-sidebar-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={resize.min}
          aria-valuemax={resize.max}
          aria-valuenow={collapsed ? resize.min : resize.width}
          tabIndex={0}
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={resize.onReset}
          onKeyDown={onHandleKeyDown}
        />
      ) : null}
    </aside>
  );
}
