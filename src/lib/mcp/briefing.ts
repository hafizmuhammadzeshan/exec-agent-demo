import type { AccountOf } from "@/lib/dash/accounts";
import {
  CARD_KIND_LABEL,
  cardSourceLabel,
  departmentLabel,
  PRIORITY_LABEL,
} from "@/lib/dash/engine-labels";
import type {
  CalendarEvent,
  CalendarEventsData,
  CardsListData,
  EngineStatusData,
  InboxDigestData,
  NeedsYouData,
  NeedsYouKind,
  SignalsListData,
  Task,
  TasksListData,
} from "@/types/dash";

/**
 * Turns the dashboard's raw lists into what Claude should say. Plain code, no model call: counts,
 * the next meeting, the top few items. The long lists stay one tool call away, so Claude can open
 * with a short summary and go into detail only when asked.
 *
 * Order is whatever n8n returned (focus, presets and ranking are n8n's job); nothing is re-ranked.
 */

const LOCALE = "en-GB";
const TOP = 3;

const KIND_LABEL: Record<NeedsYouKind, string> = {
  email_draft: "email drafts",
  calendar_proposal: "calendar proposals",
  filing: "filing suggestions",
  task_change: "task changes",
  bill: "bills",
  memory_write: "things to remember",
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function parts(tz: string) {
  const time = new Intl.DateTimeFormat(LOCALE, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const day = new Intl.DateTimeFormat(LOCALE, {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return {
    time: (d: Date) => time.format(d),
    day: (d: Date) => day.format(d),
    iso: (d: Date) => iso.format(d),
  };
}

export interface CompactEvent {
  /** For move_meeting / cancel_meeting. Never read out. */
  id?: string;
  day: string;
  time: string | "all day";
  title: string;
  durationMin?: number;
  location?: string;
  meetingLink?: boolean;
  people?: number;
  protected?: true;
  /** Whose calendar, once the owner has more than one account. */
  account?: string;
}

/** Events as a person would read them: local day and time, no ids or calendar plumbing. */
export function compactEvents(
  events: CalendarEvent[],
  tz: string,
  withIds = false,
  accountOf?: AccountOf,
): CompactEvent[] {
  const f = parts(tz);
  return events.map((e) => {
    const start = new Date(e.start);
    const end = new Date(e.end);
    const out: CompactEvent = {
      ...(withIds && e.id ? { id: e.id } : {}),
      day: f.day(start),
      time: e.allDay ? "all day" : `${f.time(start)}–${f.time(end)}`,
      title: e.title,
    };
    if (!e.allDay && e.durationMin) out.durationMin = e.durationMin;
    if (e.location) out.location = e.location;
    if (e.meetingUrl) out.meetingLink = true;
    if (e.attendees?.length) out.people = e.attendees.length;
    if (e.protected) out.protected = true;
    const account = accountOf?.(e.source, e.id);
    if (account) out.account = account;
    return out;
  });
}

export interface CompactTask {
  /** For update_task / complete_task. Never read out. */
  id?: string;
  title: string;
  due?: string;
  overdue?: true;
  status: string;
  assignee?: string;
  delegated?: true;
  byAgent?: true;
  link?: string;
}

/** `withIds` for the list tools, whose items Claude may act on; the briefing stays id-free. */
export function compactTasks(tasks: Task[], withIds = false): CompactTask[] {
  return tasks.map((t) => {
    const out: CompactTask = { ...(withIds ? { id: t.id } : {}), title: t.title, status: t.status };
    if (t.dueLabel) out.due = t.dueLabel;
    if (t.overdue) out.overdue = true;
    if (t.assignee) out.assignee = t.assignee;
    if (t.delegated) out.delegated = true;
    if (t.byAgent) out.byAgent = true;
    if (t.url) out.link = t.url;
    return out;
  });
}

/** `{ account }` when there is one to say, else nothing. */
export const withAccount = (account: string | undefined) => (account ? { account } : {});

const clip = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function compactNeedsYou(data: NeedsYouData, withIds = false) {
  return {
    count: data.count,
    items: data.items.map((i) => ({
      ...(withIds ? { id: i.id } : {}),
      kind: KIND_LABEL[i.kind] ?? i.kind,
      title: i.title,
      from: i.sourceLabel,
      ...(i.preview ? { preview: clip(i.preview) } : {}),
    })),
  };
}

export type Section<T> = { ok: true; data: T } | { ok: false; error: string };

export interface BriefingInput {
  calendar: Section<CalendarEventsData>;
  tasks: Section<TasksListData>;
  needsYou: Section<NeedsYouData>;
  inbox: Section<InboxDigestData>;
  /** The routing engine. Optional: absent when the engine isn't reachable. */
  engine?: Section<EngineStatusData>;
  cards?: Section<CardsListData>;
  /** Set once the owner has more than one mailbox. */
  accountOf?: AccountOf;
}

/**
 * Decisions the agent is waiting on, as a person would list them. With `withIds` (for
 * answer_decision) each also carries its id, the answers it takes and the drafted reply.
 */
export function compactCards(data: CardsListData, withIds = false, accountOf?: AccountOf) {
  return {
    waiting: data.pending.total,
    items: data.items.map((c) => ({
      ...(withIds ? { id: c.id } : {}),
      type: CARD_KIND_LABEL[c.kind] ?? c.kind,
      title: c.title,
      question: c.preview,
      ...(cardSourceLabel(c) ? { from: cardSourceLabel(c) } : {}),
      ...withAccount(accountOf?.(c.source, c.signalId)),
      ...(c.kind === "p1_path" && c.payload.to ? { replyTo: c.payload.to } : {}),
      ...(c.payload.delegateName ? { suggestedDelegate: c.payload.delegateName } : {}),
      ...(withIds && c.payload.options?.length ? { answers: c.payload.options } : {}),
      ...(withIds && c.kind === "p1_path" && c.payload.draft ? { draft: c.payload.draft } : {}),
      ...(withIds && c.payload.candidates?.length
        ? { linkTo: c.payload.candidates.map((t) => ({ taskId: t.taskId, title: t.title })) }
        : {}),
    })),
  };
}

/** Sorted email, as a person would read it. */
export function compactSignals(data: SignalsListData, tz: string, accountOf?: AccountOf) {
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return {
    total: data.counts.total ?? data.items.length,
    byOutcome: Object.fromEntries(
      Object.entries(data.counts)
        .filter(([k, v]) => k !== "total" && (v ?? 0) > 0)
        .map(([k, v]) => [PRIORITY_LABEL[k as keyof typeof PRIORITY_LABEL] ?? k, v]),
    ),
    emails: data.items.map((x) => ({
      received: day.format(new Date(x.receivedAt)),
      // items brought in from another connector (add_signal) say where they came from
      ...(x.source && !EMAIL_SOURCES.has(x.source) ? { source: x.source } : {}),
      from: x.from.name || x.from.email,
      ...withAccount(accountOf?.(x.source, x.id)),
      subject: x.subject,
      outcome: PRIORITY_LABEL[x.priority] ?? x.priority,
      urgency: x.urgency,
      importance: x.importance,
      why: x.reason || undefined,
      ...(x.delegatedTo ? { delegatedTo: x.delegatedTo } : {}),
      ...(x.department ? { department: departmentLabel(x.department) } : {}),
      ...(x.done ? { done: true } : {}),
    })),
    more: data.nextCursor !== null,
  };
}

const EMAIL_SOURCES: ReadonlySet<string> = new Set(["gmail", "outlook"]);

/** The "how is my day" answer: a headline plus a few facts per area, never the full lists. */
export function buildBriefing(input: BriefingInput, tz: string, now = new Date()) {
  const f = parts(tz);
  const headline: string[] = [];
  const briefing: Record<string, unknown> = { date: f.day(now), timeZone: tz };

  // Meetings
  if (input.calendar.ok) {
    const timed = input.calendar.data.events
      .filter((e) => !e.allDay)
      .sort((a, b) => a.start.localeCompare(b.start));
    const allDay = input.calendar.data.events.filter((e) => e.allDay);
    const left = timed.filter((e) => new Date(e.end) > now);
    const current = timed.find((e) => new Date(e.start) <= now && new Date(e.end) > now);
    const next = timed.find((e) => new Date(e.start) > now);
    const busy = timed.reduce((sum, e) => sum + (e.durationMin || 0), 0);
    briefing.meetings = {
      today: timed.length,
      stillToCome: left.length,
      ...(current ? { now: current.title, endsAt: f.time(new Date(current.end)) } : {}),
      ...(next
        ? {
            next: {
              title: next.title,
              at: f.time(new Date(next.start)),
              ...withAccount(input.accountOf?.(next.source, next.id)),
            },
          }
        : {}),
      ...(timed.length
        ? {
            firstStart: f.time(new Date(timed[0]!.start)),
            lastEnd: f.time(new Date(timed[timed.length - 1]!.end)),
            busyMinutes: busy,
          }
        : {}),
      ...(allDay.length ? { allDay: allDay.map((e) => e.title) } : {}),
    };
    headline.push(
      timed.length === 0
        ? "no meetings today"
        : `${plural(timed.length, "meeting")}` +
            (next ? `, next is ${next.title} at ${f.time(new Date(next.start))}` : ""),
    );
  } else {
    briefing.meetings = { unavailable: input.calendar.error };
    headline.push("couldn't read the calendar");
  }

  // Tasks
  if (input.tasks.ok) {
    const { counts, tasks } = input.tasks.data;
    const today = f.iso(now);
    const dueToday = tasks.filter((t) => t.due && t.due.slice(0, 10) === today && !t.overdue);
    briefing.tasks = {
      open: counts.open,
      overdue: counts.overdue,
      waiting: counts.waiting,
      dueToday: dueToday.length,
      top: compactTasks(tasks.slice(0, TOP)),
    };
    headline.push(
      `${plural(counts.open, "open task")}` +
        (counts.overdue ? ` (${counts.overdue} overdue)` : "") +
        (dueToday.length ? `, ${dueToday.length} due today` : ""),
    );
  } else {
    briefing.tasks = { unavailable: input.tasks.error };
    headline.push("couldn't read tasks");
  }

  // Decisions waiting
  if (input.needsYou.ok) {
    const { count, items } = input.needsYou.data;
    const byKind: Record<string, number> = {};
    for (const i of items)
      byKind[KIND_LABEL[i.kind] ?? i.kind] = (byKind[KIND_LABEL[i.kind] ?? i.kind] ?? 0) + 1;
    briefing.needsYou = {
      count,
      ...(count ? { byKind, top: items.slice(0, TOP).map((i) => i.title) } : {}),
    };
    if (count) headline.push(`${plural(count, "item")} waiting for your decision`);
  } else {
    briefing.needsYou = { unavailable: input.needsYou.error };
  }

  // Email
  if (input.inbox.ok) {
    const d = input.inbox.data;
    briefing.email = {
      ...(d.summary ? { summary: d.summary } : {}),
      important: d.counts.important,
      suggestedTasks: d.counts.suggested,
      draftReplies: d.counts.replies ?? d.replies?.length ?? 0,
      ...(d.highlights.length ? { highlights: d.highlights.slice(0, TOP) } : {}),
    };
    if (d.counts.important) headline.push(`${plural(d.counts.important, "important email")}`);
  } else {
    briefing.email = { unavailable: input.inbox.error };
  }

  // The routing engine: what it needs from the owner, and how Priority 1 stands.
  if (input.cards?.ok || input.engine?.ok) {
    const waiting = input.cards?.ok ? input.cards.data.pending.total : null;
    const byType = input.cards?.ok
      ? Object.fromEntries(
          Object.entries(input.cards.data.pending.byKind).map(([k, v]) => [
            CARD_KIND_LABEL[k as keyof typeof CARD_KIND_LABEL] ?? k,
            v,
          ]),
        )
      : undefined;
    const e = input.engine?.ok ? input.engine.data : null;
    const noRules = e !== null && e.surveyVersion === 0;
    const p1Yours = e?.priority1.ownerHeld ?? null;
    const p1Delegated = e?.priority1.delegatedAwaitingAcknowledgement ?? null;
    const cleared = e !== null && !noRules && p1Yours === 0 && p1Delegated === 0;

    briefing.agent = {
      ...(noRules ? { note: "The agent has no rules yet: the survey has not been imported." } : {}),
      ...(waiting !== null ? { decisionsWaiting: waiting, byType } : {}),
      ...(e && !noRules
        ? {
            priority1: {
              yours: p1Yours,
              waitingOnPeopleYouDelegatedTo: p1Delegated,
              cleared,
            },
            ...(e.mode === "rules_only"
              ? {
                  budget:
                    "The daily AI budget is used up, so it is sorting by rules only until midnight.",
                }
              : {}),
            ...(e.sources.some((x) => x.stale)
              ? {
                  attention: e.sources
                    .filter((x) => x.stale)
                    .map((x) => `${x.source} has stopped updating`),
                }
              : {}),
          }
        : {}),
    };
    if (waiting) headline.push(`${plural(waiting, "decision")} waiting for you`);
    if (cleared) headline.push("your Priority 1 tasks are cleared");
    else if (p1Yours !== null && !noRules && p1Yours > 0) {
      headline.push(`${p1Yours} of your own Priority 1 open`);
    }
  }

  return {
    headline: `${headline.join("; ")}.`.replace(/^./, (c) => c.toUpperCase()),
    ...briefing,
    forDetail: {
      meetings: "get_calendar",
      tasks: "list_tasks",
      decisions: "needs_you",
      agentDecisions: "get_agent_decisions",
      sortedEmail: "list_sorted_email",
      email: "inbox_digest",
    },
  };
}
