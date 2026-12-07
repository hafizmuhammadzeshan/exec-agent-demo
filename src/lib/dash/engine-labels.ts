import type { CardKind, EngineCard, EngineStatusData, SignalPriority } from "@/types/dash";

/**
 * What the owner reads for each thing the routing engine can decide. Plain strings, no React, so
 * the screens and the Claude (MCP) briefing describe things in the same words.
 */
export const PRIORITY_LABEL: Record<SignalPriority, string> = {
  P1: "Priority 1",
  P2: "Priority 2",
  P3: "Delegated",
  P3_prompt: "Delegate or keep?",
  P4: "Low priority",
  admin_batch: "Admin batch",
  confirm: "Confirm priority",
  question: "Question",
  security: "Security flag",
  awareness: "For awareness",
  personal: "Personal",
  queued: "Queued",
};

export const CARD_KIND_LABEL: Record<CardKind, string> = {
  confirm_priority: "Confirm priority",
  delegate_or_keep: "Delegate or keep",
  link_question: "Same task?",
  p1_path: "Reply ready",
  ageing_review: "Gone quiet",
  verification: "Verify",
  security_flag: "Security flag",
  notice: "Notice",
  urgent_reschedule: "Urgent: make room",
};

const SOURCE_FALLBACK: Record<string, string> = {
  gmail: "Email",
  outlook: "Email",
  calendar: "Calendar",
  google_calendar: "Calendar",
  outlook_calendar: "Calendar",
  twenty: "Twenty task",
};

/**
 * Where a decision came from, in the engine's own words ("Gemini meeting notes"). When it only
 * sent the source key, a plain name for it; null when it sent neither, so nothing is invented.
 */
export function cardSourceLabel(card: Pick<EngineCard, "source" | "sourceLabel">): string | null {
  const label = card.sourceLabel?.trim();
  if (label) return label;
  const key = card.source?.trim();
  if (!key) return null;
  return SOURCE_FALLBACK[key] ?? key.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Tidies the engine's department slugs: "operations" → "Operations", "hr" → "HR". */
export function departmentLabel(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const spaced = slug.replace(/[_-]+/g, " ");
  return spaced === "hr" ? "HR" : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * "Your Priority 1 tasks are cleared": nothing of yours is open and nothing handed to someone is
 * still waiting for them to pick it up. Only meaningful once the engine has rules to work from.
 */
export function priorityOneCleared(status: EngineStatusData): boolean {
  return (
    status.surveyVersion > 0 &&
    status.priority1.ownerHeld === 0 &&
    status.priority1.delegatedAwaitingAcknowledgement === 0
  );
}
