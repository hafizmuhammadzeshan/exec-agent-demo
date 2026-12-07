import type { TagTone } from "@/components/ui";
import type { SignalPriority } from "@/types/dash";

export {
  CARD_KIND_LABEL,
  cardSourceLabel,
  departmentLabel,
  PRIORITY_LABEL,
  priorityOneCleared,
} from "@/lib/dash/engine-labels";

export const PRIORITY_TONE: Record<SignalPriority, TagTone> = {
  P1: "accent",
  P2: "outline",
  P3: "success",
  P3_prompt: "accent",
  P4: "neutral",
  admin_batch: "neutral",
  confirm: "accent",
  question: "accent",
  security: "danger",
  awareness: "neutral",
  personal: "personal",
  queued: "neutral",
};

/** The order the filter chips and counts are shown in. */
export const PRIORITY_ORDER: SignalPriority[] = [
  "P1",
  "P2",
  "P3_prompt",
  "confirm",
  "question",
  "P3",
  "admin_batch",
  "personal",
  "awareness",
  "security",
  "P4",
  "queued",
];

/** "5 minutes ago", from an ISO timestamp. Falls back to "never" for null. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "never";
  const seconds = Math.round((t - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86_400), "day");
}
