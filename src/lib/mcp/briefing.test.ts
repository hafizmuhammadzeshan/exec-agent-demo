import { describe, expect, it } from "vitest";
import type {
  CalendarEvent,
  EngineCard,
  InboxDigestData,
  NeedsYouData,
  Task,
  TasksListData,
} from "@/types/dash";
import {
  buildBriefing,
  compactCards,
  compactEvents,
  compactNeedsYou,
  compactTasks,
} from "./briefing";

const TZ = "Europe/London";
// 12 Oct 2026, 09:05 in London (BST, UTC+1): the stand-up is in progress.
const NOW = new Date("2026-10-12T08:05:00Z");

const event = (over: Partial<CalendarEvent> & Pick<CalendarEvent, "title" | "start" | "end">) =>
  ({
    id: over.title,
    source: "google_calendar",
    calendarId: "c1",
    calendarName: "Work",
    allDay: false,
    focus: "work",
    protected: false,
    location: null,
    meetingUrl: null,
    attendees: [],
    durationMin: 30,
    url: null,
    ...over,
  }) satisfies CalendarEvent;

const task = (over: Partial<Task> & Pick<Task, "title">): Task => ({
  id: over.title,
  source: "twenty",
  due: null,
  dueLabel: null,
  overdue: false,
  status: "todo",
  focus: "work",
  assignee: null,
  delegated: false,
  byAgent: false,
  recurring: false,
  url: "https://twenty.test/t",
  ...over,
});

const EVENTS: CalendarEvent[] = [
  event({
    title: "Standup",
    start: "2026-10-12T09:00:00+01:00",
    end: "2026-10-12T09:15:00+01:00",
    durationMin: 15,
  }),
  event({
    title: "Board prep",
    start: "2026-10-12T11:30:00+01:00",
    end: "2026-10-12T12:30:00+01:00",
    durationMin: 60,
    location: "Room 2",
    attendees: [{}, {}, {}],
    protected: true,
  }),
  event({ title: "Sam 1:1", start: "2026-10-12T15:00:00+01:00", end: "2026-10-12T15:30:00+01:00" }),
  event({ title: "Bank holiday abroad", start: "2026-10-12", end: "2026-10-13", allDay: true }),
];

const TASKS: TasksListData = {
  counts: { open: 6, waiting: 2, overdue: 1 },
  board: null,
  tasks: [
    task({ title: "Send quote", due: "2026-10-12", dueLabel: "Today" }),
    task({ title: "Chase invoice", due: "2026-10-09", dueLabel: "Fri", overdue: true }),
    task({ title: "Review deck", due: "2026-10-14", dueLabel: "Wed" }),
    task({ title: "Book travel" }),
  ],
};

const NEEDS_YOU: NeedsYouData = {
  count: 2,
  items: [
    {
      id: "n1",
      kind: "email_draft",
      title: "Reply to Sam",
      source: "gmail",
      sourceLabel: "Gmail",
      focus: "work",
      createdAt: "2026-10-12T07:00:00Z",
      preview: "x".repeat(500),
      payload: {},
      status: "pending",
      decidedAt: null,
    },
    {
      id: "n2",
      kind: "bill",
      title: "Pay hosting",
      source: "twenty",
      sourceLabel: "Twenty",
      focus: null,
      createdAt: "2026-10-12T07:00:00Z",
      preview: null,
      payload: {},
      status: "pending",
      decidedAt: null,
    },
  ],
};

const INBOX: InboxDigestData = {
  range: "today",
  window: { start: "", end: "" },
  scannedAt: null,
  summary: "Quiet morning, one thread from a client.",
  highlights: ["Client asked for a revised quote", "Invoice paid"],
  counts: { total: 14, important: 2, suggested: 1, replies: 1 },
  important: [],
  suggestions: [],
};

const input = () => ({
  calendar: { ok: true as const, data: { range: { start: "", end: "" }, events: EVENTS } },
  tasks: { ok: true as const, data: TASKS },
  needsYou: { ok: true as const, data: NEEDS_YOU },
  inbox: { ok: true as const, data: INBOX },
});

describe("buildBriefing", () => {
  it("opens with a one-line headline, not the lists", () => {
    const b = buildBriefing(input(), TZ, NOW);
    expect(b.headline).toBe(
      "3 meetings, next is Board prep at 11:30; 6 open tasks (1 overdue), 1 due today; " +
        "2 items waiting for your decision; 2 important emails.",
    );
    // The full meeting list is not in the briefing: that is get_calendar.
    expect(JSON.stringify(b)).not.toContain("Sam 1:1");
  });

  it("summarises meetings in the owner's time zone", () => {
    const { meetings } = buildBriefing(input(), TZ, NOW) as unknown as {
      meetings: Record<string, unknown>;
    };
    expect(meetings).toMatchObject({
      today: 3,
      stillToCome: 3,
      now: "Standup",
      endsAt: "09:15",
      next: { title: "Board prep", at: "11:30" },
      firstStart: "09:00",
      lastEnd: "15:30",
      busyMinutes: 105,
      allDay: ["Bank holiday abroad"],
    });
  });

  it("shows only the top three tasks, in the order n8n gave them", () => {
    const { tasks } = buildBriefing(input(), TZ, NOW) as unknown as {
      tasks: { top: { title: string }[]; open: number; overdue: number };
    };
    expect(tasks.open).toBe(6);
    expect(tasks.overdue).toBe(1);
    expect(tasks.top.map((t) => t.title)).toEqual(["Send quote", "Chase invoice", "Review deck"]);
  });

  it("says plainly when nothing is on", () => {
    const b = buildBriefing(
      {
        ...input(),
        calendar: { ok: true, data: { range: { start: "", end: "" }, events: [] } },
        needsYou: { ok: true, data: { count: 0, items: [] } },
        inbox: { ok: true, data: { ...INBOX, counts: { total: 0, important: 0, suggested: 0 } } },
      },
      TZ,
      NOW,
    );
    expect(b.headline).toMatch(/^No meetings today; 6 open tasks/);
    expect(b.headline).not.toMatch(/waiting for your decision|important email/);
  });

  it("keeps going when one source fails, and names it", () => {
    const b = buildBriefing(
      { ...input(), calendar: { ok: false, error: "Google Calendar is not connected yet" } },
      TZ,
      NOW,
    );
    expect(b.headline).toMatch(/^Couldn't read the calendar; 6 open tasks/);
    expect((b as unknown as { meetings: object }).meetings).toEqual({
      unavailable: "Google Calendar is not connected yet",
    });
  });
});

describe("compact detail", () => {
  it("events read as day, local time and title, without ids", () => {
    const [standup, prep] = compactEvents(EVENTS, TZ);
    expect(standup).toEqual({
      day: "Mon 12 Oct",
      time: "09:00–09:15",
      title: "Standup",
      durationMin: 15,
    });
    expect(prep).toMatchObject({
      time: "11:30–12:30",
      location: "Room 2",
      people: 3,
      protected: true,
    });
    expect(JSON.stringify([standup, prep])).not.toMatch(/calendarId|"id"|google_calendar/);
  });

  it("tasks drop ids and empty fields", () => {
    const [first] = compactTasks(TASKS.tasks);
    expect(first).toEqual({
      title: "Send quote",
      due: "Today",
      status: "todo",
      link: "https://twenty.test/t",
    });
  });

  it("decisions are labelled by kind and long previews are clipped", () => {
    const out = compactNeedsYou(NEEDS_YOU);
    expect(out.items[0]).toMatchObject({
      kind: "email drafts",
      title: "Reply to Sam",
      from: "Gmail",
    });
    expect((out.items[0] as { preview: string }).preview.length).toBeLessThanOrEqual(200);
    expect(out.items[1]).toMatchObject({ kind: "bills" });
  });

  it("engine decisions say where they came from, and leave it out when unknown", () => {
    const card = (over: Partial<EngineCard>): EngineCard => ({
      id: 1,
      kind: "delegate_or_keep",
      signalId: "gmail:a3",
      title: "Follow up with prospects",
      preview: "Delegate, or keep it?",
      payload: { options: ["delegate", "keep"] },
      status: "pending",
      decision: null,
      reason: null,
      createdAt: "2026-10-12T09:00:00+01:00",
      decidedAt: null,
      ...over,
    });
    const out = compactCards({
      items: [
        card({ source: "gmail", sourceLabel: "Gemini meeting notes" }),
        card({ id: 2, source: "gmail" }),
        card({ id: 3 }),
      ],
      pending: { total: 3, byKind: { delegate_or_keep: 3 } },
    });
    expect(out.items[0]).toMatchObject({ from: "Gemini meeting notes" });
    expect(out.items[1]).toMatchObject({ from: "Email" });
    expect(out.items[2]).not.toHaveProperty("from");
  });
});
