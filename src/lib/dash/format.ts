import type { IntegrationKey } from "@/types/dash";

/**
 * Small display helpers. The server already formats labels such as dueLabel and `when`; these are
 * only for raw timestamps it sends without a label (receivedAt, modifiedAt, decidedAt…).
 */

/** "HH:MM" from an ISO datetime that is already in the viewer's time zone. */
export const hhmm = (iso: string) => iso.slice(11, 16);

/** YYYY-MM-DD from an ISO datetime or date. */
export const dayOf = (iso: string) => iso.slice(0, 10);

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Adds days to a YYYY-MM-DD string without any time zone drift. */
export function addDays(date: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const ms = (s: string) => {
    const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export const currentMonth = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

/** "Mon 5 Oct" for a YYYY-MM-DD date. */
export function formatDayHeading(date: string): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** A raw timestamp for a row's meta line: time if today, otherwise a short date. */
export function formatWhen(iso: string | null | undefined, now = new Date()): string | undefined {
  if (!iso) return undefined;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  if (toDateString(t) === toDateString(now)) {
    return new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(t);
  }
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(t);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(value);
}

const SOURCE_NAMES: Record<string, string> = {
  google_calendar: "Google Calendar",
  gmail: "Gmail",
  outlook: "Outlook",
  outlook_calendar: "Outlook Calendar",
  twenty: "Task list",
  dropbox: "Dropbox",
  openai: "OpenAI",
  n8n: "n8n",
  litellm: "LiteLLM",
  app: "Dashboard log",
};

/** The mailbox an email link points into: Outlook on the web, otherwise Gmail. */
export function mailboxOf(url: string | null | undefined): "Gmail" | "Outlook" {
  return url && /^https:\/\/outlook\.(live|office|office365)\.com\//.test(url)
    ? "Outlook"
    : "Gmail";
}

/**
 * The source an item really came from. Mail and events from an extra Google account travel the
 * second-mailbox ("outlook") route, so their link is what tells them apart.
 */
export function realSource(source: string, url: string | null | undefined): string {
  if (source === "outlook" && url && mailboxOf(url) === "Gmail") return "gmail";
  if (source === "outlook_calendar" && url && /^https:\/\/(www|calendar)\.google\.com\//.test(url))
    return "google_calendar";
  return source;
}

/** "google_calendar" → "Google Calendar". Unknown sources are title-cased. */
export function sourceName(source: string | undefined): string | undefined {
  if (!source) return undefined;
  return (
    SOURCE_NAMES[source as IntegrationKey] ??
    source.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}
