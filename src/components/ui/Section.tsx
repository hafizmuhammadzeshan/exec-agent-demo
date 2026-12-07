"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { sectionSlug, useSectionMemory } from "./SectionMemory";

export interface SectionProps {
  /** Written in sentence case; uppercased by CSS. */
  title: string;
  count?: number;
  hint?: string;
  actions?: ReactNode;
  defaultOpen?: boolean;
  id?: string;
  /**
   * Collapsing is remembered (across reloads and devices) under the page and this key, which
   * defaults to `id` or the title. Pass false for a section whose title changes, such as one chat.
   */
  remember?: string | false;
  children?: ReactNode;
}

const noSubscribe = () => () => {};
const unknown = () => undefined;

/** A collapsible labelled group. Each section holds one Card. */
export function Section({
  title,
  count,
  hint,
  actions,
  defaultOpen = true,
  id,
  remember,
  children,
}: SectionProps) {
  const memory = useSectionMemory();
  const key = remember === false || !memory ? null : sectionSlug(remember ?? id ?? title);
  const saved = useSyncExternalStore(
    key && memory ? memory.subscribe : noSubscribe,
    key && memory ? () => memory.get(key) : unknown,
    unknown,
  );
  const [local, setLocal] = useState(defaultOpen);
  const open = key ? (saved === undefined ? defaultOpen : !saved) : local;
  const toggle = () => (key && memory ? memory.set(key, open) : setLocal((o) => !o));
  return (
    <section className="pd-section" id={id} data-open={open ? "true" : "false"}>
      <div className="pd-section-head">
        <button type="button" className="pd-section-toggle" aria-expanded={open} onClick={toggle}>
          <Icon name="chevron" />
          <span className="pd-section-label">{title}</span>
        </button>
        {count != null ? <Badge tone={count > 0 ? "accent" : undefined}>{count}</Badge> : null}
        {hint ? <span className="pd-section-hint">{hint}</span> : null}
        {actions ? <div className="pd-section-actions">{actions}</div> : null}
      </div>
      {open ? children : null}
    </section>
  );
}
