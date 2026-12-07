"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { FocusFilter, PageHeader } from "@/components/ui";
import { type FocusFilterId, useFocusFilter } from "./FocusProvider";
import { useTheme } from "./ThemeProvider";
import { useToast } from "./ToastProvider";

export interface PageFrameProps {
  title: ReactNode;
  meta?: ReactNode;
  eyebrow?: ReactNode;
  hero?: boolean;
  /** Right-aligned content on the FocusFilter row (e.g. "Review the week"). */
  trailing?: ReactNode;
  /** Pass `null` to hide the Slicers button; by default it jumps to Tasks, where slicers live. */
  onSlicers?: (() => void) | null;
  children: ReactNode;
}

/** The shared top of every page: PageHeader → FocusFilter, then the content below. */
export function PageFrame({
  title,
  meta,
  eyebrow,
  hero,
  trailing,
  onSlicers,
  children,
}: PageFrameProps) {
  const router = useRouter();
  const toast = useToast();
  const { toggle, resolved } = useTheme();
  const { focus, setFocus } = useFocusFilter();

  const slicers = onSlicers === null ? undefined : (onSlicers ?? (() => router.push("/tasks")));

  return (
    <>
      <div className="pd-stack" style={{ gap: 16 }}>
        <PageHeader
          title={title}
          meta={meta}
          eyebrow={eyebrow}
          hero={hero}
          themeIcon={resolved === "dark" ? "moon" : "sun"}
          onToggleTheme={toggle}
          onWidgets={() => router.push("/agents#portals")}
          onHelp={() =>
            toast.show("Press / to find anything. ⌘ or Ctrl + Enter saves what you've written.")
          }
        />
        <div className="pd-between">
          <FocusFilter
            value={focus}
            onChange={(id) => setFocus(id as FocusFilterId)}
            onSlicers={slicers}
          />
          {trailing}
        </div>
      </div>
      {children}
    </>
  );
}
