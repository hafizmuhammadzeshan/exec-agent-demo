"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, type ReactNode } from "react";

/** A "pd-link" that navigates (History, View all, Configure). */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="pd-link pd-link-a">
      {children}
    </Link>
  );
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="pd-link pd-link-a" target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export function useGoTo() {
  const router = useRouter();
  return useCallback((href: string) => router.push(href), [router]);
}
