/**
 * The only paths the proxy will forward (relative to /api/dash/ and to n8n's /webhook/dash/).
 * Anything else gets 404. Shared by the proxy and the client so they cannot drift apart.
 * No secrets live here.
 */
export const ENDPOINTS = [
  // Today
  "calendar/events",
  "tasks/list",
  "needs-you/list",
  "needs-you/act",
  "glance/stats",
  "journal/close-day",
  "replies/list",
  "inbox/digest",
  "inbox/scan",
  "inbox/act",
  "inbox/reply/act",
  // Tasks
  "tasks/gantt",
  "tasks/waiting-on",
  "tasks/update",
  "tasks/create",
  // Brain
  "brain/capture",
  "brain/latest",
  "brain/capture/update",
  "memory/list",
  "files/list",
  // Find
  "find/search",
  // Agents
  "agents/runs",
  "agents/usage",
  "agents/issues",
  "agents/activity",
  "decisions/list",
  "security/checks",
  "security/emergency-lock",
  // Lock state and the way back. `security/unlock` is deliberately NOT listed: it needs the owner's
  // password, so the proxy handles it itself (see handleUnlock in proxy.ts).
  "security/status",
  "security/resume",
  "integrations/status",
  // Settings
  "settings/get",
  "settings/update",
  "ea/rules/list",
  "ea/rules/set",
  "notifications/devices",
  "focus/map/get",
  "focus/map/set",
  // More Google and Microsoft accounts (DASH · Mailboxes, ops/mailboxes)
  "mailboxes/list",
  "mailboxes/add",
  "mailboxes/remove",
  // Telegram: which bot, which chat is linked (a 6-digit code), op status | connect | link | unlink
  "telegram/setup",
  // Life
  "life/overview",
  // Routing engine: who owns each email and how much it matters (DASH · Engine API)
  "engine/status",
  "engine/run",
  "engine/budget",
  "signals/list",
  "signals/get",
  "cards/list",
  "cards/act",
  "delegations/list",
  "rules/list",
  "rules/delete",
  "rules/add",
  "rules/reset",
  "digests/list",
  // Priorities: the OpenClaw agent's P1–P4, order and reasons for every open task (DASH · Priorities).
  // Read only: the agent writes through n8n directly, never through this proxy.
  "priorities/list",
] as const;

/**
 * Engine endpoints answer with the bare body ({ items, … }) and, on failure, { error: { code,
 * message } }, without the { ok, data, meta } envelope the rest of the API uses. The server turns
 * them into the usual envelope (see forwardToN8n), so nothing else in the app has to know.
 */
export const BARE_BODY_PATHS: ReadonlySet<string> = new Set([
  "engine/status",
  "engine/run",
  "engine/budget",
  "signals/list",
  "signals/get",
  "cards/list",
  "cards/act",
  "delegations/list",
  "rules/list",
  "rules/delete",
  "rules/add",
  "rules/reset",
  "digests/list",
]);

export type DashPath = (typeof ENDPOINTS)[number];

const ALLOWED: ReadonlySet<string> = new Set(ENDPOINTS);
export const isAllowedPath = (path: string): path is DashPath => ALLOWED.has(path);

/**
 * Upstream timeouts in ms: 90 s engine run, 60 s inbox scan and the lock / resume (they publish or
 * unpublish every workflow one by one), 45 s agents/runs (it reads LiteLLM's spend logs), 30 s
 * search, capture and the extra mailboxes, 15 s everything else.
 */
export function timeoutFor(path: string): number {
  if (path === "engine/run") return 90_000;
  if (path === "assistant/ask") return 120_000; // the EA thinks with the whole task list

  if (path === "inbox/scan") return 60_000;
  // reads the calendar, moves a meeting and books the call (DASH · Urgent)
  if (path === "urgent/plan" || path === "urgent/act") return 45_000;
  if (path === "security/emergency-lock" || path === "security/resume") return 60_000;
  if (path === "agents/runs") return 45_000;
  if (path === "find/search" || path === "brain/capture") return 30_000;
  // asks every extra account, or creates an account's sign-in and workflow through n8n's API
  if (path.startsWith("mailboxes/")) return 30_000;
  return 15_000;
}

/**
 * Endpoints whose results change with the focus filter. Their query keys include `focus`, so
 * switching it refetches them (and nothing else).
 */
const FOCUS_AWARE_PREFIXES = [
  "calendar/",
  "tasks/",
  "needs-you/",
  "glance/",
  "replies/",
  "inbox/",
  "brain/latest",
  "memory/",
  "files/",
  "find/",
] as const;
export const isFocusAware = (path: string) => FOCUS_AWARE_PREFIXES.some((p) => path.startsWith(p));
