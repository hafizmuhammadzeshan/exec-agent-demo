/**
 * Types for the n8n dashboard API (POST /api/dash/<path>, proxied to n8n /webhook/dash/<path>).
 * Mirrors the endpoint reference one to one. Datetimes are ISO with offset in the viewer's tz;
 * date-only values are YYYY-MM-DD. Do not re-format server-formatted labels (dueLabel, when).
 */

// ── Envelope ───────────────────────────────────────────────────────────────

export type Focus = "personal" | "family" | "work";
/** The global filter. `null`-focus items only appear under "everything" (the server handles it). */
export type FocusFilter = "everything" | Focus;

export type DashErrorCode =
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "LOCKED"
  | "NOT_CONNECTED"
  | "UPSTREAM_ERROR"
  | "INTERNAL"
  /** Added by the proxy when n8n rejects the dashboard key. */
  | "AUTH";

export interface DashMeta {
  fetchedAt?: string;
  source?: string;
  nextCursor?: string | null;
  warning?: string;
  warnings?: string[];
  /** find/search: sources that are not connected and were skipped. */
  skippedSources?: string[];
}

export interface DashOk<T> {
  ok: true;
  data: T;
  meta: DashMeta;
}
export interface DashFail {
  ok: false;
  error: { code: DashErrorCode; message: string; source?: string };
}
export type DashEnvelope<T> = DashOk<T> | DashFail;

/** What dashApi resolves with. */
export interface DashResult<T> {
  data: T;
  meta: DashMeta;
}

export interface Page {
  limit?: number;
  cursor?: string | null;
}

export type IntegrationKey =
  "twenty" | "gmail" | "google_calendar" | "outlook" | "outlook_calendar" | "dropbox";

// ── Calendar ───────────────────────────────────────────────────────────────

export type CalendarRange = "today" | "3days" | "week" | "month";

export interface CalendarEventsRequest {
  range: CalendarRange;
  anchor?: string;
  calendarIds?: string[] | null;
}

export interface CalendarEvent {
  id: string;
  source: string;
  calendarId: string;
  calendarName: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  focus: Focus | null;
  protected: boolean;
  location: string | null;
  meetingUrl: string | null;
  attendees: unknown[];
  durationMin: number;
  url: string | null;
}

export interface CalendarEventsData {
  range: { start: string; end: string };
  events: CalendarEvent[];
}

// ── Tasks ──────────────────────────────────────────────────────────────────

export type TaskView = "list" | "board" | "done";
export type TaskPreset =
  "next_days" | "this_week" | "waiting" | "delegated" | "agent" | "recurring" | "all";
export type TaskStatus = "todo" | "in_progress" | "waiting" | "done";

export interface TasksListRequest extends Page {
  view: TaskView;
  preset: TaskPreset;
  days?: number;
}

export interface Task {
  id: string;
  source: string;
  title: string;
  due: string | null;
  dueLabel: string | null;
  overdue: boolean;
  status: TaskStatus;
  focus: Focus | null;
  assignee: string | null;
  delegated: boolean;
  byAgent: boolean;
  recurring: boolean;
  url: string | null;
}

export interface TasksListData {
  counts: { open: number; waiting: number; overdue: number };
  tasks: Task[];
  board: null | { columns: { status: TaskStatus; label: string; taskIds: string[] }[] };
}

export interface TasksGanttRequest {
  start: string;
  end: string;
}
export interface GanttItem {
  id: string;
  title: string;
  start: string;
  end: string;
  focus: Focus | null;
  status: TaskStatus;
  dependsOn: string[];
}
export interface TasksGanttData {
  items: GanttItem[];
}

export interface WaitingOnItem {
  id: string;
  title: string;
  who: string;
  since: string;
  focus: Focus | null;
  url: string | null;
}
export interface WaitingOnData {
  items: WaitingOnItem[];
}

export interface TaskPatch {
  status?: TaskStatus;
  title?: string;
  due?: string | null;
  focus?: Focus | null;
  assignee?: string | null;
}
export interface TasksUpdateRequest {
  id: string;
  patch: TaskPatch;
}
export interface TasksCreateRequest {
  title: string;
  due?: string;
  focus?: Focus;
  notes?: string;
}

// ── Needs you ──────────────────────────────────────────────────────────────

export type NeedsYouStatus = "pending" | "history";
export type NeedsYouKind =
  "email_draft" | "calendar_proposal" | "filing" | "task_change" | "bill" | "memory_write";

export interface NeedsYouItem {
  id: string;
  kind: NeedsYouKind;
  title: string;
  source: string;
  sourceLabel: string;
  focus: Focus | null;
  createdAt: string;
  preview: string | null;
  payload: Record<string, unknown>;
  status: string;
  decidedAt: string | null;
}
export interface NeedsYouData {
  count: number;
  items: NeedsYouItem[];
}
export type NeedsYouDecision = "approve" | "reject" | "edit";
export interface NeedsYouActRequest {
  id: string;
  decision: NeedsYouDecision;
  edit?: Record<string, unknown>;
}
export interface NeedsYouActData {
  id: string;
  status: string;
  decision: NeedsYouDecision;
}

// ── Glance, journal, replies ───────────────────────────────────────────────

export interface GlanceItem {
  key: string;
  label: string;
  /** null → "—". Money is "••••" when sensitive values are hidden. */
  value: string | number | null;
  note: string | null;
}
export interface GlanceData {
  items: GlanceItem[];
}

export interface Attachment {
  name: string;
  mime: string;
  base64: string;
}
export interface CloseDayRequest {
  text: string;
  date?: string;
  attachments?: Attachment[];
}
export interface CloseDayData {
  id: string;
  date: string;
  savedAt: string;
  captureId: string;
}

export interface Reply {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  focus: Focus | null;
  url: string | null;
}
export interface RepliesData {
  count: number;
  items: Reply[];
}

// ── Inbox (Gmail triage) ───────────────────────────────────────────────────

/** today = local midnight → now; 3days = local midnight two days ago → now. */
export type InboxRange = "today" | "3days";

export interface InboxEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  /** One line from the classifier. */
  summary: string;
  /** Why it was marked important. */
  reason: string | null;
  receivedAt: string;
  focus: Focus | null;
  url: string | null;
}

export interface InboxSuggestion {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  due: string | null;
  dueLabel: string | null;
  focus: Focus | null;
  notes: string | null;
  reason: string | null;
  createdAt: string;
  email: {
    id: string;
    threadId: string;
    from: string;
    subject: string;
    receivedAt: string;
    url: string | null;
  };
}

/** An email someone is waiting on, with the reply n8n drafted for it. */
export interface InboxReply {
  id: string;
  threadId: string;
  from: string;
  fromEmail: string;
  subject: string;
  /** What the sender wants, in one line. */
  ask: string;
  /** Plain text. The owner may edit it before it is saved as a Gmail draft. */
  draft: string;
  receivedAt: string;
  focus: Focus | null;
  url: string | null;
}

export interface InboxDigestRequest {
  range: InboxRange;
}
export interface InboxDigestData {
  range: InboxRange;
  window: { start: string; end: string };
  /** When the scheduled scan last reached Gmail; null before the first scan. */
  scannedAt: string | null;
  /** Not focus-filtered. null when there was no email in the window (or no scan yet). */
  summary: string | null;
  highlights: string[];
  counts: { total: number; important: number; suggested: number; replies?: number };
  /** High-importance email in the window, newest first, at most 10. */
  important: InboxEmail[];
  /** Every pending suggestion, whatever the window. */
  suggestions: InboxSuggestion[];
  /** Every pending draft reply, whatever the window. Absent until n8n drafts replies. */
  replies?: InboxReply[];
}

export interface InboxScanData {
  scannedAt: string;
  newEmails: number;
  newSuggestions: number;
  newReplies?: number;
}

export type InboxDecision = "approve" | "reject";
export interface InboxActRequest {
  id: string;
  decision: InboxDecision;
}
export interface InboxActData {
  id: string;
  status: "approved" | "rejected";
  taskId: string | null;
  taskUrl: string | null;
}

/**
 * draft = save `body` as a Gmail draft in the thread (never sent); log = a "reply later" task in
 * Twenty; reject = drop it. There is deliberately no "send": the owner sends from Gmail.
 */
export type InboxReplyDecision = "draft" | "log" | "reject";
export interface InboxReplyActRequest {
  id: string;
  decision: InboxReplyDecision;
  /** The reply text as the owner left it. Saved verbatim; required for `draft`. */
  body?: string;
}
export interface InboxReplyActData {
  id: string;
  status: "drafted" | "logged" | "rejected";
  taskId: string | null;
  taskUrl: string | null;
}

// ── Extra mailboxes (n8n "DASH · Mailboxes", ops/mailboxes) ──────────────────

export type MailboxProvider = "google" | "microsoft";
/** An account next to the main Gmail and Outlook, read for mail and/or calendar. */
export interface Mailbox {
  key: string;
  email: string;
  provider: MailboxProvider;
  mail: boolean;
  calendar: boolean;
  connected: boolean;
  /** The address the account signed in as, when it answered. */
  signedInAs: string | null;
  error: string | null;
  /** The account's sign-in page in n8n (the owner signs in there once). */
  signInUrl: string;
  addedAt: string | null;
}
export interface MailboxesData {
  items: Mailbox[];
  max: number;
  /** Which kinds this server can add (it needs the main Gmail's or Outlook's sign-in app). */
  providers: Record<MailboxProvider, boolean>;
}
export interface MailboxAddRequest {
  provider: MailboxProvider;
  email: string;
  mail?: boolean;
  calendar?: boolean;
}
export interface MailboxAddData {
  key: string;
  email: string;
  provider: MailboxProvider;
  connected: boolean;
  signInUrl: string;
}

// ── Brain ──────────────────────────────────────────────────────────────────

export type CaptureVia = "typed" | "voice" | "close_the_day";
export type CaptureRoute = "Tasks" | "Calendar" | "Memory" | "Journal" | "Files" | "Librarian";
/** `pending` exists only on the client, for an optimistic capture that the server hasn't confirmed. */
export type CaptureStatus = "filed" | "needs_you" | "unlabelled" | "pending";

export interface Capture {
  id: string;
  text: string;
  routedTo: string | null;
  via: string;
  when: string;
  createdAt: string;
  tags: string[];
  status: CaptureStatus;
  focus: Focus | null;
}
export interface CaptureRequest {
  text: string;
  via: CaptureVia;
  attachments?: Attachment[];
}
export interface BrainLatestRequest extends Page {
  label?: string;
}
export interface BrainLatestData {
  items: Capture[];
}
export interface CaptureUpdateRequest {
  id: string;
  patch: { tags?: string[]; routedTo?: CaptureRoute; text?: string };
}

export interface MemoryItem {
  id: string;
  text: string;
  focus: Focus | null;
  createdAt: string;
  sourceCaptureId: string | null;
}
export interface MemoryData {
  count: number;
  items: MemoryItem[];
}
export interface FileItem {
  id: string;
  name: string;
  path: string;
  mime: string;
  size: number;
  modifiedAt: string;
  url: string | null;
  focus: Focus | null;
}
export interface FilesData {
  count: number;
  items: FileItem[];
}
export interface SearchPage extends Page {
  q?: string;
}

// ── Find ───────────────────────────────────────────────────────────────────

export type FindSource = "gmail" | "calendar" | "tasks" | "captures" | "memory" | "files";
export interface FindRequest {
  q: string;
  sources?: FindSource[];
  limit?: number;
}
export interface FindResult {
  id: string;
  type: "email" | "event" | "task" | "capture" | "memory" | "file";
  source: string;
  sourceId: string;
  title: string;
  snippet: string;
  date: string | null;
  focus: Focus | null;
  url: string | null;
}
export interface FindData {
  answer: string | null;
  answerSources: string[];
  results: FindResult[];
}

// ── Agents, security, integrations ─────────────────────────────────────────

export type AgentsPeriod = "today" | "7d" | "30d";
export interface AgentsRunsData {
  totals: { runs: number; failed: number; spendUsd: number };
  byAgent: {
    agent: string;
    runs: number;
    failed: number;
    spendUsd: number;
    lastRunAt: string | null;
  }[];
}
export interface UsageRow {
  date: string;
  agent: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}
export interface AgentsUsageData {
  rows: UsageRow[];
  totals: { inputTokens: number; outputTokens: number; costUsd: number };
}
export interface AgentIssue {
  id: string;
  agent: string;
  severity: "warning" | "error";
  title: string;
  detail: string | null;
  firstSeen: string;
  lastSeen: string;
  executionUrl: string | null;
}
export interface AgentIssuesData {
  count: number;
  items: AgentIssue[];
}
export interface ActivityItem {
  id: string;
  at: string;
  agent: string;
  action: string;
  summary: string;
  status: string;
}
export interface AgentActivityData {
  items: ActivityItem[];
}
export interface Decision {
  id: string;
  title: string;
  decision: string;
  via: string;
  decidedAt: string;
}
export interface DecisionsData {
  items: Decision[];
}
export interface SecurityCheck {
  key: string;
  label: string;
  status: "ok" | "warn" | "fail";
  detail: string | null;
  checkedAt: string;
}
export interface SecurityChecksData {
  items: SecurityCheck[];
}
export interface EmergencyLockData {
  locked: true;
  at: string;
  revokedSessions: number;
  pausedWorkflows: string[];
  notified: string[];
}
/**
 * Two separate states: `locked` (the dashboard is signed off; every call answers 423) and
 * `agentsPaused` (the workflows are unpublished and waiting to be resumed). A lock sets both, an
 * unlock clears only `locked`, a resume clears `agentsPaused`.
 */
export interface SecurityStatusData {
  locked: boolean;
  agentsPaused: boolean;
  lockedAt: string | null;
  reason: string | null;
  /** Names of the workflows that are still unpublished. */
  waiting: string[];
}
export interface SecurityUnlockData {
  locked: false;
  agentsPaused: boolean;
  waiting: string[];
}
export interface SecurityResumeData {
  agentsPaused: boolean;
  resumed: string[];
  failed: { name: string; reason: string }[];
}
export interface Integration {
  key: IntegrationKey;
  name: string;
  detail: string | null;
  connected: boolean;
  lastSyncAt: string | null;
  url: string | null;
}
export interface IntegrationsData {
  items: Integration[];
}

// ── Settings ───────────────────────────────────────────────────────────────

export type Autonomy = "ask" | "propose" | "auto";
export interface AutonomySettings {
  emailDrafts: Autonomy;
  calendarProposals: Autonomy;
  filingCaptures: Autonomy;
  taskChanges: Autonomy;
  bills: Autonomy;
  memoryWrites: Autonomy;
}
export interface NotificationDevice {
  id: string;
  name: string;
  [key: string]: unknown;
}
export interface Settings {
  theme: string;
  timezone: string;
  hideSensitive: boolean;
  locked: boolean;
  quietHours: { start: string; end: string };
  notifications: { devices: NotificationDevice[]; telegram: unknown };
  autonomy: AutonomySettings;
  schedules: { needsYou: { windows: unknown; respectQuietHours: boolean } };
  security: {
    lockAfterMin: number;
    lockOnPutDown: boolean;
    /**
     * Collapsed dashboard sections, "page.section" → true. Kept under security because the deployed
     * settings workflow only takes its known top-level keys (see src/lib/dash/sections.ts).
     */
    collapsed?: Record<string, boolean>;
  };
  taskWindowDays: number;
  keepRecentFilesDays: number;
  searchResults: number;
  eaCalendarId: string | null;
  integrations?: {
    twentyUrl?: string;
    twentyOwnerMemberId?: string;
    notifyEmail?: string;
    dropboxRoot?: string;
  };
}
/** Any subset of Settings, nested allowed. */
export type SettingsPatch = {
  [K in keyof Settings]?: Settings[K] extends object ? DeepPartial<Settings[K]> : Settings[K];
};
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export interface EaRule {
  id: string;
  text: string;
  createdAt: string;
  fromCard: string | null;
}
export interface EaRulesData {
  count: number;
  items: EaRule[];
}
export interface EaRulesSetRequest {
  items: { id?: string; text: string }[];
}

export interface DevicesRequest {
  action: "list" | "remove" | "rename";
  id?: string;
  name?: string;
}
export interface DevicesData {
  devices: NotificationDevice[];
}

/** Telegram: the bot the EA answers on, and the one chat it answers. The token is never returned. */
export interface TelegramStatus {
  bot: { username: string; name: string } | null;
  linked: boolean;
  linkedName: string | null;
  /** A 6-digit code to send to the bot, while one is valid. */
  code: { code: string; expiresAt: string } | null;
  alerts: boolean;
}
export type TelegramSetupRequest =
  { op: "status" | "link" | "unlink" } | { op: "connect"; token: string };

export type FocusMatchType = "calendar_id" | "label" | "email_domain" | "list_id";
export interface FocusMapRule {
  id?: string;
  source: string;
  matchType: FocusMatchType;
  matchValue: string;
  focus: Focus;
}
export interface FocusMapData {
  rules: FocusMapRule[];
}
export interface FocusMapSetRequest {
  rules: Omit<FocusMapRule, "id">[];
}

// ── Routing engine (signals, cards, status) ────────────────────────────────
// As built by DASH · Engine API. Datetimes are ISO with an offset; the offset is not always the
// viewer's, so always parse them to an instant and format in the viewer's zone.

/** What the engine decided for an email. */
export type SignalPriority =
  | "P1"
  | "P2"
  | "P3"
  | "P3_prompt"
  | "P4"
  | "admin_batch"
  | "confirm"
  | "question"
  | "security"
  | "awareness"
  | "personal"
  | "queued";

export interface SignalFactor {
  name: string;
  points: number;
}

export interface Signal {
  id: string;
  source: string;
  receivedAt: string;
  from: { name: string; email: string };
  toOwner: boolean;
  subject: string;
  url: string;
  priority: SignalPriority;
  urgency: number;
  importance: number;
  /** One line, written by the engine from the factors. */
  reason: string;
  /** The top three positive factors. */
  factors: SignalFactor[];
  tags: { tag: string; strength: number }[];
  department: string | null;
  ownerHeld: boolean;
  delegatedTo: string | null;
  taskId: string | null;
  taskUrl: string | null;
  cardId: string | null;
  interrupt: boolean;
  notifyNow: boolean;
  /** The pre-gate that settled it without the model: bulk, injection, bank_change, ... */
  pregate: string | null;
  done: boolean;
  rulesVersion: number;
  processedAt: string;
}

export interface SignalLogEntry {
  at: string;
  step: string;
  note: string;
}
export interface SignalDetail extends Signal {
  /** What the model extracted. null when a pre-gate settled it. */
  facts: Record<string, unknown> | null;
  log: SignalLogEntry[];
}

export type SignalsRange = "today" | "3days" | "week";
export interface SignalsListRequest extends Page {
  range?: SignalsRange;
  priority?: SignalPriority | SignalPriority[];
  outcome?: "open" | "closed";
  department?: string;
  q?: string;
}
export interface SignalsListData {
  range: SignalsRange;
  items: Signal[];
  /** For the whole range (after the focus filter), before the other filters. */
  counts: Partial<Record<SignalPriority | "total", number>>;
  nextCursor: string | null;
}

export type CardKind =
  | "confirm_priority"
  | "delegate_or_keep"
  | "link_question"
  | "p1_path"
  | "ageing_review"
  | "verification"
  | "security_flag"
  | "notice"
  /** DASH · Urgent: move the next meeting to make room for an urgent call (answers do | dismiss). */
  | "urgent_reschedule";

export interface CardCandidate {
  taskId: string;
  title: string;
  confidence: number;
}

/** Fields vary by kind; `options` always lists the decisions the card accepts. */
export interface CardPayload {
  options: string[];
  urgency?: number;
  importance?: number;
  reason?: string;
  // confirm_priority
  clarify?: boolean;
  priorityIfConfirmed?: SignalPriority;
  // delegate_or_keep
  delegateName?: string;
  department?: string;
  priorityIfKept?: SignalPriority;
  // link_question
  candidates?: CardCandidate[];
  priorityIfNew?: SignalPriority;
  // p1_path
  plan?: string[];
  draft?: string;
  to?: string;
  subject?: string;
  // notice
  type?: string;
  // security_flag
  why?: string;
}

export interface EngineCard {
  id: number;
  kind: CardKind;
  signalId: string | null;
  /** Where the item came from ("gmail", "google_calendar", "twenty"). Absent on older engines. */
  source?: string | null;
  /** The engine's own words for it: "Gemini meeting notes", "Email from Priya Shah", "Calendar". */
  sourceLabel?: string | null;
  title: string;
  preview: string;
  payload: CardPayload;
  status: "pending" | "decided";
  decision: string | null;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export type CardsStatus = "pending" | "decided" | "all";
export interface CardsListData {
  items: EngineCard[];
  pending: { total: number; byKind: Partial<Record<CardKind, number>> };
}

/** The one-tap reasons. The engine only learns from the first three today. */
export type CardReason = "too_urgent" | "not_urgent" | "not_important";
export interface CardActRequest {
  id: number;
  decision: string;
  reason?: CardReason | string;
  /** The edited reply, with decision "edit" on a p1_path card. */
  body?: string;
  /** Which open task to link to, with decision "link". */
  taskId?: string;
  /** YYYY-MM-DD, with decision "set_date" on an ageing_review card. */
  date?: string;
}
export interface CardActData {
  id: number;
  status: "decided";
  decision: string;
  note: string | null;
  signal: Signal;
}

export interface EngineSource {
  source: string;
  enabled: boolean;
  lastPullOkAt: string | null;
  lastUpdatedAt: string | null;
  lastAccessedAt: string | null;
  consecutiveFailures: number;
  /** True after two missed cycles. */
  stale: boolean;
  lastError: string | null;
}
// ── Priorities (priorities/list): the OpenClaw agent's ranking of every open task ──

/** P1 do now (urgent and important), P2 plan, P3 delegate, P4 drop. */
export type AgentPriority = "P1" | "P2" | "P3" | "P4";

export interface PrioritisedTask {
  id: string;
  title: string;
  status: string;
  dueAt: string | null;
  /** null until the agent has scored the task */
  priority: AgentPriority | null;
  /** order of work across all open tasks, 1 first */
  rank: number | null;
  reason: string | null;
  nextStep: string | null;
  scoredAt: string | null;
}

export interface PrioritiesData {
  /** when the agent last saved a pass; null before the first one */
  ranAt: string | null;
  summary: string | null;
  model: string | null;
  /** true when a pass has run and no open task is P1: "Your Priority 1 tasks are cleared" */
  cleared: boolean;
  /** today's P1 tasks, in the agent's order */
  p1Today: PrioritisedTask[];
  /** every open task, ranked (unscored last) */
  tasks: PrioritisedTask[];
  counts: Record<AgentPriority | "unscored", number>;
}

// ── EA chat (assistant/ask): the owner talks to the EA; it answers and can ask for three safe things ──

export interface AssistantAction {
  /** preference: saved as a standing rule · replan: a prioritisation pass within 5 minutes ·
   * change_request: queued for the EA's coder, which opens a pull request for review ·
   * answer: the owner's answer to the coder's question */
  type: "preference" | "replan" | "change_request" | "answer";
  text: string;
  status: "saved" | "queued" | "noted";
  id?: string;
}

/**
 * A change request from the chat, as the EA's coder works it. A person merges it — except, where the
 * owner turned that on, a small looks-only change, which merges itself once every check passes
 * ("merged") and can be undone from the chat ("undo_requested" → "undone").
 */
export interface ChangeRequest {
  id?: string;
  text: string;
  at: string;
  status:
    | "noted"
    | "queued"
    | "working"
    | "needs_info"
    | "pushed"
    | "ci_passed"
    | "ci_failed"
    | "merged"
    | "undo_requested"
    | "undone"
    | "failed"
    | "done"
    | "cancelled";
  note?: string;
  question?: string;
  url?: string;
  branch?: string;
  /** "auto": small enough to go live by itself after the checks; "review": a person merges it */
  level?: "auto" | "review";
  updatedAt?: string;
  /** what the coder did, oldest first: each step it announced and each status change */
  history?: { at: string; status: ChangeRequest["status"]; note?: string }[];
}

export interface ChangeRequestsData {
  items: ChangeRequest[];
}

export interface AssistantAskData {
  reply: string;
  actions: AssistantAction[];
}

export interface EngineStatusData {
  lastRunAt: string | null;
  lastExtractAt: string | null;
  mode: "normal" | "rules_only";
  queuedCount: number;
  /** More mail is waiting than one run takes; the next run continues. */
  backlog: boolean;
  inProgress: boolean;
  lastError: string | null;
  /** 0 until a survey has been imported. */
  surveyVersion: number;
  rulesVersion: number;
  budget: {
    currency: string | null;
    daily: number | null;
    surge: number | null;
    monthly: number | null;
    spentToday: number | null;
    surgeSpentToday: number | null;
    spentMonth: number | null;
    monthlyAlert: boolean;
    /** What the numbers are measured in, as the engine reports it. */
    unit: string;
  };
  sources: EngineSource[];
  priority1: { ownerHeld: number; delegatedAwaitingAcknowledgement: number };
  pendingCards: number;
}

/** engine/budget: set any of the caps. Amounts are in the unit engine/status reports. */
export interface EngineBudgetRequest {
  daily?: number;
  surge?: number;
  monthly?: number;
}
export interface EngineBudgetData {
  budget: EngineStatusData["budget"];
}

export interface EngineRunData {
  ranAt: string;
  processed: number;
  settledByGates: number;
  extracted: number;
  queued: number;
  byPriority: Partial<Record<SignalPriority, number>>;
  mode: "normal" | "rules_only";
  tasksCreated: number;
  cost: number;
  /** Set when the run could not complete, for example "No survey imported yet." */
  error: string | null;
}

export interface Delegation {
  id: number;
  taskId: string;
  taskUrl: string | null;
  signalId: string;
  title: string;
  delegate: { name: string; email: string | null };
  backup: string | null;
  department: string;
  handedOffAt: string;
  dueAt: string | null;
  acknowledgedAt: string | null;
  lastChaseAt: string | null;
  nextChaseAt: string | null;
  chaseCount: number;
  status: "handed_off" | "acknowledged" | "not_cleared" | "done";
}
export interface DelegationsListData {
  items: Delegation[];
}

// ── WhatsApp (WAHA, through /api/whatsapp/<action>) ────────────────────────

/** WAHA session states, plus MISSING when the session doesn't exist yet. */
export type WhatsAppStatus =
  "MISSING" | "STOPPED" | "STARTING" | "SCAN_QR_CODE" | "WORKING" | "FAILED" | (string & {});

export interface WhatsAppSession {
  name: string;
  status: WhatsAppStatus;
  /** The linked account once WORKING. */
  account: { id: string; name: string | null; phone: string | null } | null;
  /**
   * Whether this server receives the session's message events (which is what lets the EA suggest
   * tasks from them), and if not, why. Read-only: nothing is ever sent on WhatsApp.
   */
  replies: { enabled: boolean; reason: string | null; canEnable: boolean };
}
export interface WhatsAppQr {
  /** A data: URL for an <img>. */
  image: string;
}
export interface WhatsAppMessage {
  id: string;
  /** ISO time, or null when WAHA gave none. */
  at: string | null;
  fromMe: boolean;
  /** Who wrote it in a group; null in a one to one chat or when sent by the owner. */
  author: string | null;
  /** Plain text; empty for media-only messages (see hasMedia). */
  text: string;
  hasMedia: boolean;
}
export interface WhatsAppChat {
  id: string;
  name: string;
  isGroup: boolean;
  lastMessage: Pick<WhatsAppMessage, "at" | "fromMe" | "text" | "hasMedia"> | null;
}
export interface WhatsAppChatsData {
  items: WhatsAppChat[];
}
export interface WhatsAppMessagesData {
  chatId: string;
  /** Oldest first, so a conversation reads top to bottom. */
  items: WhatsAppMessage[];
}
/**
 * What the webhook hands to n8n (`whatsapp/ingest`) for each message event: one message, text only.
 * n8n / the OpenClaw agent decides whether it implies a task and files a proposal for the owner.
 */
export interface WhatsAppIngestRequest {
  messageId: string;
  chatId: string;
  isGroup: boolean;
  fromMe: boolean;
  /** The sender's id (a group member in groups). */
  from: string;
  at: string | null;
  text: string;
  hasMedia: boolean;
}
