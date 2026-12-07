"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NAV, NAV_UTILITY, Sidebar } from "@/components/ui";
import { useNeedsYou } from "@/lib/dash/hooks";
import { FocusProvider } from "./FocusProvider";
import { LockGate } from "./LockGate";
import { ScrollToTop } from "./ScrollToTop";
import { SectionMemoryProvider } from "./SectionMemoryProvider";
import { ToastProvider } from "./ToastProvider";
import { useSidebar } from "./useSidebar";
import { AssistantPanel } from "./AssistantPanel";

/** Maps a pathname to a nav id: "/" is Today, "/tasks/x" is Tasks. */
export function activeNavId(pathname: string): string {
  const [first] = pathname.split("/").filter(Boolean);
  return first ?? "today";
}

function ShellSidebar() {
  const active = activeNavId(usePathname());
  const { collapsed, toggle, resize } = useSidebar();
  // The Today badge is the live count of things waiting on you (shared with the Today page's query).
  const needsYou = useNeedsYou("pending").data?.data.count;
  const withBadge = (items: typeof NAV) =>
    items.map((item) => ({ ...item, badge: item.id === "today" ? needsYou : undefined }));
  return (
    <Sidebar
      active={active}
      items={withBadge(NAV)}
      utility={withBadge(NAV_UTILITY)}
      collapsed={collapsed}
      onToggle={toggle}
      resize={resize}
    />
  );
}

/** "/" jumps to Find from anywhere, unless you're typing. */
function useFindShortcut() {
  const router = useRouter();
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      router.push("/find");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);
}

/** Sidebar + main column, wrapped in the providers every page needs. */
export function AppShell({ children }: { children: ReactNode }) {
  useFindShortcut();
  return (
    <FocusProvider>
      <ToastProvider>
        <LockGate>
          <SectionMemoryProvider>
            <a className="pd-skip" href="#main">
              Skip to content
            </a>
            <div className="pd-app">
              <ShellSidebar />
              <main className="pd-main" id="main">
                {children}
              </main>
            </div>
            <ScrollToTop />
            <AssistantPanel />
          </SectionMemoryProvider>
        </LockGate>
      </ToastProvider>
    </FocusProvider>
  );
}
