"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  const id = setInterval(callback, 30_000);
  return () => clearInterval(id);
}

const minute = () => Math.floor(Date.now() / 60_000);

/**
 * The current time as a Date, or null on the server and during hydration.
 * Dates depend on the viewer's locale and time zone, so they are only rendered on the client.
 * Ticks every 30s so the calendar now-line stays current.
 */
export function useNow(): Date | null {
  const minuteStamp = useSyncExternalStore(subscribe, minute, () => null);
  return minuteStamp === null ? null : new Date(minuteStamp * 60_000);
}

export function greetingFor(date: Date): string {
  const h = date.getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function hhmm(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
