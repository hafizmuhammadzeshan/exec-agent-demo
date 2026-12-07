// A stand-in for the n8n dashboard webhooks, used only by the e2e tests (nothing in src/ imports it).
// It speaks the same envelope as the real API, keeps state between calls (so writes can be read
// back), and has control endpoints to flip it into the situations the UI must handle:
//   POST /__control/reset                      back to the default state
//   POST /__control/state { locked, settingsLocked, disconnected: ["google_calendar", ...], inboxNeverScanned, usageEmpty }
//   POST /__control/fail  { path, times, code, message }   fail the next N calls to a path
//   POST /__control/log                        every dash call so far (path + body, never the key)
// It also stands in for WAHA (WhatsApp) on /api/*, with X-Api-Key:
//   POST /__control/waha { status, config }    set the WhatsApp session (e.g. WORKING = scanned)
//   POST /__control/waha-log                   every WAHA call so far
//   GET  /api/default/chats/overview, /api/default/chats/<id>/messages   two fixed chats, once WORKING
import http from "node:http";

const PORT = Number(process.env.FAKE_N8N_PORT ?? 4100);
const KEY = process.env.FAKE_N8N_KEY ?? "test-key";

const source = (p) =>
  p.startsWith("calendar/")
    ? "google_calendar"
    : p.startsWith("tasks/")
      ? "twenty"
      : p === "replies/list" || p === "inbox/digest" || p === "inbox/scan"
        ? "gmail"
        : p === "files/list"
          ? "dropbox"
          : p === "agents/issues"
            ? "openai"
            : p === "life/overview"
              ? "life"
              : null;

const at0 = (h) => new Date(Date.now() - h * 3600_000).toISOString();

// The routing engine (DASH · Engine API). Like the real one it answers with the BARE body, with no
// { ok, data, meta } envelope, and { error: { code, message } } on failure.
function makeEngine() {
  const at = (h) => new Date(Date.now() - h * 3600_000).toISOString();
  const sig = (over) => ({
    source: "gmail",
    toOwner: true,
    url: "https://mail.google.com/mail/u/0/#inbox/x",
    reason: "",
    factors: [],
    tags: [],
    department: null,
    ownerHeld: false,
    delegatedTo: null,
    taskId: null,
    taskUrl: null,
    cardId: null,
    interrupt: false,
    notifyNow: false,
    pregate: null,
    done: false,
    rulesVersion: 2,
    processedAt: at(1),
    ...over,
  });
  const from = (name, email) => ({ name, email });
  return {
    surveyVersion: 2,
    mode: "normal",
    budget: { daily: 5, surge: 5, monthly: 100 },
    runs: 0,
    signals: [
      sig({
        id: "gmail:a1",
        receivedAt: at(2),
        from: from("Priya Shah", "priya@northwind.com"),
        subject: "Revised quote by 5 pm?",
        priority: "P1",
        urgency: 90,
        importance: 100,
        reason: "Tier A client, deadline in 3 working hours",
        factors: [
          { name: "Tag: client relationships", points: 75 },
          { name: "Deadline in 3 working hours", points: 90 },
          { name: "Tier A client", points: 20 },
        ],
        department: "sales",
        ownerHeld: true,
        taskId: "tw1",
        taskUrl: "https://twenty.test/object/task/tw1",
      }),
      sig({
        id: "gmail:a2",
        receivedAt: at(5),
        from: from("Kev Patel", "kev@example.com"),
        subject: "Board pack for Friday",
        priority: "P2",
        urgency: 15,
        importance: 84,
        reason: "Matches a goal, no time pressure",
        factors: [
          { name: "Tag: strategic goals", points: 60 },
          { name: "Matches a goal", points: 15 },
        ],
        department: "engineering",
        ownerHeld: true,
        taskId: "tw2",
        taskUrl: "https://twenty.test/object/task/tw2",
      }),
      sig({
        id: "gmail:a3",
        receivedAt: at(7),
        from: from("Gemini", "gemini-notes@google.com"),
        subject: "Notes: AIS Sync Oct 12",
        priority: "P3",
        urgency: 16,
        importance: 48,
        reason: "Department sales is always delegated",
        factors: [{ name: "Tag: client relationships", points: 48 }],
        department: "sales",
        delegatedTo: "Jo Smith",
        taskId: "tw3",
        taskUrl: "https://twenty.test/object/task/tw3",
      }),
      sig({
        id: "gmail:a4",
        receivedAt: at(9),
        from: from("Read AI", "executiveassistant@e.read.ai"),
        subject: "AIS Sync meeting report",
        priority: "P4",
        urgency: 0,
        importance: 0,
        reason: "Bulk or promotional mail",
        pregate: "bulk",
      }),
      sig({
        id: "gmail:a5",
        receivedAt: at(3),
        from: from("CI Bot", "ci@example.com"),
        subject: "Fix second failing CI build on main",
        priority: "confirm",
        urgency: 12,
        importance: 52,
        reason: "Tag: internal operations, No time pressure",
        factors: [{ name: "Tag: internal operations", points: 52 }],
        department: "engineering",
        cardId: "1",
      }),
      sig({
        id: "gmail:a6",
        receivedAt: at(4),
        from: from("Jira", "jira@example.com"),
        subject: "Update sprint info for BLD-1407",
        priority: "question",
        urgency: 16,
        importance: 37,
        reason: "May belong to an open task",
        cardId: "2",
      }),
      sig({
        id: "gmail:a7",
        receivedAt: at(6),
        from: from("Supabase", "billing@supabase.test"),
        subject: "Pay overdue Supabase invoice $45.19",
        priority: "P3_prompt",
        urgency: 20,
        importance: 60,
        reason: "Money at or above your threshold",
        factors: [{ name: "Accounts", points: 60 }],
        department: "accounts",
        cardId: "3",
      }),
      sig({
        id: "gmail:a8",
        receivedAt: at(8),
        from: from("Expensify", "receipts@example.com"),
        subject: "Expense receipts to upload",
        priority: "admin_batch",
        urgency: 95,
        importance: 28,
        reason: "Urgent but minor: batched with admin",
        factors: [{ name: "Deadline has passed", points: 90 }],
      }),
    ],
    cards: [
      {
        id: 1,
        kind: "confirm_priority",
        signalId: "gmail:a5",
        title: "Fix second failing CI build on main",
        preview: "Confirm as Priority 1, or hold as Priority 2?",
        payload: {
          options: ["confirm_p1", "not_p1"],
          urgency: 12,
          importance: 52,
          reason: "Tag: internal operations, No time pressure",
        },
      },
      {
        id: 2,
        kind: "link_question",
        signalId: "gmail:a6",
        title: "Same topic as an open task? Update sprint info for BLD-1407",
        preview: "This may belong to an existing task. Link it, or start a new task?",
        payload: {
          candidates: [
            { taskId: "tc1", title: "Complete overdue Jira item BLD-1407", confidence: 0.5 },
            { taskId: "tc2", title: "Resolve overdue Jira item BLD-1407", confidence: 0.5 },
          ],
          options: ["link", "new"],
          priorityIfNew: "P4",
          urgency: 16,
          importance: 37,
        },
      },
      {
        id: 3,
        kind: "delegate_or_keep",
        signalId: "gmail:a7",
        title: "Pay overdue Supabase invoice $45.19",
        preview: "Delegate to Ali Khan (Accounts), or keep it?",
        payload: {
          delegateName: "Ali Khan",
          department: "accounts",
          priorityIfKept: "P2",
          urgency: 20,
          importance: 60,
          reason: "Accounts",
          options: ["delegate", "keep"],
        },
      },
      {
        id: 4,
        kind: "p1_path",
        signalId: "gmail:a1",
        title: "Path forward: Revised quote by 5 pm?",
        preview: "Send the revised quote to Priya before 5 pm.",
        payload: {
          plan: ["Check the revised numbers", "Send the quote", "Book a call if she wants one"],
          draft: "Hi Priya, here is the revised quote. Happy to talk it through today.",
          to: "priya@northwind.com",
          subject: "Re: Revised quote by 5 pm?",
          options: ["approve", "reject", "edit"],
        },
      },
      {
        id: 5,
        kind: "notice",
        signalId: "gmail:a3",
        title: "Not picked up: Follow up with interested prospects",
        preview:
          "Jo Smith has not acknowledged this within a working day. It is back in your queue.",
        payload: { options: ["dismiss"], type: "not_cleared" },
      },
      {
        id: 6,
        kind: "ageing_review",
        signalId: "gmail:a2",
        title: "Untouched for 10 working days: Board pack for Friday",
        preview: "Do it, delegate it, drop it, or set a date?",
        payload: { options: ["do", "delegate", "drop", "set_date"], urgency: 15, importance: 84 },
      },
      {
        id: 7,
        kind: "verification",
        signalId: null,
        title: "Request to change bank details",
        preview: "Verify by phone on a number you already know. Nothing was done.",
        payload: { options: ["verified", "dismiss"] },
      },
    ].map((c) => ({
      status: "pending",
      decision: null,
      reason: null,
      createdAt: at(1),
      decidedAt: null,
      // Same shape the engine sends: the signal's source plus its own label for it.
      source: c.signalId ? "gmail" : null,
      sourceLabel:
        {
          "gmail:a3": "Gemini meeting notes",
          "gmail:a1": "Email from Priya Shah",
        }[c.signalId] ?? (c.signalId ? "Email" : null),
      ...c,
    })),
    delegations: [
      {
        id: 1,
        taskId: "tw3",
        taskUrl: "https://twenty.test/object/task/tw3",
        signalId: "gmail:a3",
        title: "Follow up with interested prospects",
        delegate: { name: "Jo Smith", email: null },
        backup: "Kim Wu",
        department: "sales",
        handedOffAt: at(30),
        dueAt: null,
        acknowledgedAt: null,
        lastChaseAt: null,
        nextChaseAt: at(-18),
        chaseCount: 0,
        status: "not_cleared",
      },
    ],
  };
}

let s;
function reset() {
  s = {
    locked: false,
    agentsPaused: false, // workflows unpublished, waiting for security/resume
    waiting: [], // their names
    resumeFails: new Set(), // names security/resume can't publish
    issuesExtra: 0, // how many failed-model-call issues agents/issues adds
    rejectKey: false,
    usageEmpty: false, // agents/usage has nothing logged this month (the real n8n did this)
    warning: null,
    disconnected: new Set(),
    falseStatus: new Set(), // integrations/status says disconnected although the endpoints work
    mailboxes: [], // extra Google / Microsoft accounts (DASH · Mailboxes)
    failures: [],
    log: [],
    seq: 100,
    tasks: [
      {
        id: "t1",
        title: "Set up Zapier integrations",
        due: "2026-05-06",
        dueLabel: "Due 6 May",
        overdue: true,
        status: "todo",
        focus: "work",
        assignee: null,
        delegated: false,
        byAgent: false,
        recurring: false,
      },
      {
        id: "t2",
        title: "Order R1 indicators",
        due: "2026-10-09",
        dueLabel: "Fri",
        overdue: false,
        status: "in_progress",
        focus: "personal",
        assignee: null,
        delegated: false,
        byAgent: false,
        recurring: false,
      },
      {
        id: "t3",
        title: "Sell stockpot, track return date",
        due: "2027-02-13",
        dueLabel: "13 Feb",
        overdue: false,
        status: "todo",
        focus: "personal",
        assignee: null,
        delegated: false,
        byAgent: false,
        recurring: true,
      },
      {
        id: "t4",
        title: "Waiting on contract from legal",
        due: "2026-10-12",
        dueLabel: "Mon",
        overdue: false,
        status: "waiting",
        focus: "work",
        assignee: "Legal",
        delegated: false,
        byAgent: false,
        recurring: false,
      },
      {
        id: "t5",
        title: "Book school trip payment",
        due: "2026-10-14",
        dueLabel: "Wed",
        overdue: false,
        status: "todo",
        focus: "family",
        assignee: null,
        delegated: true,
        byAgent: true,
        recurring: false,
      },
      {
        id: "t6",
        title: "Send Q3 invoice reminders",
        due: "2026-09-30",
        dueLabel: "30 Sep",
        overdue: false,
        status: "done",
        focus: "work",
        assignee: null,
        delegated: false,
        byAgent: true,
        recurring: false,
      },
      {
        id: "t7",
        title: "Renew passport",
        due: null,
        dueLabel: null,
        overdue: false,
        status: "todo",
        focus: null,
        assignee: null,
        delegated: false,
        byAgent: false,
        recurring: false,
      },
    ].map((t) => ({ source: "twenty", url: null, ...t })),
    needs: [
      {
        id: "n1",
        kind: "email_draft",
        title: "Approve reply to Kev about Q4 budget",
        source: "gmail",
        sourceLabel: "Gmail draft",
        focus: "work",
        createdAt: "2026-10-06T08:00:00Z",
        preview: "Hi Kev, …",
        payload: {},
        status: "pending",
        decidedAt: null,
      },
      {
        id: "n2",
        kind: "calendar_proposal",
        title: "Confirm dentist moved to Thursday",
        source: "google_calendar",
        sourceLabel: "Calendar proposal",
        focus: "family",
        createdAt: "2026-10-06T08:10:00Z",
        preview: null,
        payload: {},
        status: "pending",
        decidedAt: null,
      },
    ],
    decisions: [
      {
        id: "d0",
        title: "Declined a vendor demo request",
        decision: "reject",
        via: "Gmail",
        decidedAt: "2026-10-05T10:00:00Z",
      },
    ],
    captures: [
      {
        id: "c1",
        text: "Ask the accountant about the home office",
        routedTo: "Tasks",
        via: "Voice",
        when: "Today 3:37",
        createdAt: "2026-10-06T15:37:00Z",
        tags: ["personal"],
        status: "filed",
        focus: "personal",
      },
      {
        id: "c2",
        text: "Idea: weekly review email",
        routedTo: "Memory",
        via: "Typed",
        when: "Today 9:12",
        createdAt: "2026-10-06T09:12:00Z",
        tags: ["work", "idea"],
        status: "filed",
        focus: "work",
      },
      {
        id: "c3",
        text: "Pick up the birthday present",
        routedTo: null,
        via: "Voice",
        when: "Fri",
        createdAt: "2026-10-02T12:00:00Z",
        tags: [],
        status: "unlabelled",
        focus: null,
      },
    ],
    memory: [
      {
        id: "m1",
        text: "Prefers meetings after 10:00",
        focus: "work",
        createdAt: "2026-09-29T10:00:00Z",
        sourceCaptureId: null,
      },
      {
        id: "m2",
        text: "Kev is the finance lead",
        focus: "work",
        createdAt: "2026-09-22T10:00:00Z",
        sourceCaptureId: null,
      },
    ],
    files: [
      {
        id: "f1",
        name: "Q4 budget.xlsx",
        path: "/Finance/Q4 budget.xlsx",
        mime: "application/vnd.ms-excel",
        size: 48200,
        modifiedAt: "2026-10-05T09:00:00Z",
        url: "https://example.com/f1",
        focus: "work",
      },
      {
        id: "f2",
        name: "Passport scan.pdf",
        path: "/Personal/Passport scan.pdf",
        mime: "application/pdf",
        size: 1200000,
        modifiedAt: "2026-10-01T09:00:00Z",
        url: null,
        focus: "personal",
      },
    ],
    replies: [
      {
        id: "r1",
        threadId: "th1",
        from: "Kev",
        subject: "Re: Q4 budget",
        snippet: "Looks good, one question…",
        receivedAt: "2026-10-06T07:45:00Z",
        focus: "work",
        url: "https://example.com/r1",
      },
    ],
    // Inbox triage: what the scheduled Gmail scan has stored.
    inbox: {
      scannedAt: "2026-10-06T08:30:00Z",
      digest: {
        today: {
          summary:
            "A quiet morning: 6 emails, mostly project updates. Kev needs the signed Q4 budget before Friday.",
          highlights: [
            "Kev needs the signed Q4 budget by Friday",
            "School trip form due Wednesday",
          ],
        },
        "3days": {
          summary: "18 emails over three days. Budget sign-off and the school trip need you.",
          highlights: ["Q4 budget sign-off", "School trip payment", "Dentist moved to Thursday"],
        },
      },
      emails: [
        {
          id: "e1",
          threadId: "th-e1",
          from: "Kev",
          subject: "Q4 budget sign-off",
          summary: "Asks you to sign and return the Q4 budget before Friday.",
          reason: "Deadline Friday, needs your signature",
          receivedAt: "2026-10-06T07:50:00Z",
          focus: "work",
          url: "https://mail.google.com/mail/u/0/#inbox/th-e1",
          today: true,
        },
        {
          id: "e2",
          threadId: "th-e2",
          from: "Hill School",
          subject: "Year 5 trip form",
          summary: "Trip form and payment due Wednesday.",
          reason: "Payment due Wednesday",
          receivedAt: "2026-10-04T16:00:00Z",
          focus: "family",
          url: "https://mail.google.com/mail/u/0/#inbox/th-e2",
          today: false,
        },
      ],
      totals: { today: 6, "3days": 18 },
      replies: [
        {
          id: "rp1",
          threadId: "th-e3",
          from: "Priya Shah",
          fromEmail: "priya@example.com",
          subject: "Offsite dates",
          ask: "Wants to know if the 21st works for the offsite.",
          draft: "Hi Priya,\n\nThe 21st works for me.\n\nBest,",
          receivedAt: "2026-10-06T08:05:00Z",
          focus: "work",
          url: "https://mail.google.com/mail/u/0/#inbox/th-e3",
          status: "pending",
        },
        {
          id: "rp2",
          threadId: "th-e4",
          from: "Hill School",
          fromEmail: "office@hillschool.example",
          subject: "Parents evening slot",
          ask: "Asks which evening slot you prefer.",
          draft: "Hello,\n\nThe 18:30 slot suits us.\n\nThanks,",
          receivedAt: "2026-10-05T15:00:00Z",
          focus: "family",
          url: null,
          status: "pending",
        },
      ],
      suggestions: [
        {
          id: "s1",
          title: "Send Kev the signed Q4 budget",
          due: "2026-10-09",
          dueLabel: "Fri",
          focus: "work",
          notes: "Board meeting Friday; Kev needs the PDF signed.",
          reason: "Kev asked you directly",
          createdAt: "2026-10-06T08:30:00Z",
          status: "pending",
          email: {
            id: "e1",
            threadId: "th-e1",
            from: "Kev",
            subject: "Q4 budget sign-off",
            receivedAt: "2026-10-06T07:50:00Z",
            url: "https://mail.google.com/mail/u/0/#inbox/th-e1",
          },
        },
        {
          id: "s2",
          title: "Pay for the Year 5 school trip",
          due: null,
          dueLabel: null,
          focus: "family",
          notes: null,
          reason: "Payment requested",
          createdAt: "2026-10-04T16:10:00Z",
          status: "pending",
          email: {
            id: "e2",
            threadId: "th-e2",
            from: "Hill School",
            subject: "Year 5 trip form",
            receivedAt: "2026-10-04T16:00:00Z",
            url: "https://mail.google.com/mail/u/0/#inbox/th-e2",
          },
        },
      ],
    },
    settings: {
      theme: "dark",
      timezone: "Europe/London",
      hideSensitive: false,
      locked: false,
      quietHours: { start: "22:00", end: "07:00" },
      notifications: {
        devices: [
          { id: "dev1", name: "Pixel" },
          { id: "dev2", name: "MacBook" },
        ],
        telegram: null,
      },
      autonomy: {
        emailDrafts: "propose",
        calendarProposals: "ask",
        filingCaptures: "auto",
        taskChanges: "ask",
        bills: "ask",
        memoryWrites: "propose",
      },
      schedules: { needsYou: { windows: [], respectQuietHours: true } },
      security: { lockAfterMin: 15, lockOnPutDown: false },
      taskWindowDays: 90,
      keepRecentFilesDays: 14,
      searchResults: 50,
      eaCalendarId: null,
    },
    rules: [
      {
        id: "rule1",
        text: "Never book meetings before 10:00",
        createdAt: "2026-09-01T00:00:00Z",
        fromCard: null,
      },
    ],
    focusMap: [
      {
        id: "fm1",
        source: "google_calendar",
        matchType: "calendar_id",
        matchValue: "work@example.com",
        focus: "work",
      },
    ],
    // The stand-in WAHA (WhatsApp) session: MISSING until the app connects it.
    waha: { status: "MISSING", config: null, calls: [] },
    engine: makeEngine(),
  };
}
reset();

const ok = (data, meta = {}) => ({
  ok: true,
  data,
  meta: {
    fetchedAt: new Date().toISOString(),
    ...(s.warning ? { warning: s.warning } : {}),
    ...meta,
  },
});
const fail = (code, message, src) => ({
  ok: false,
  error: { code, message, ...(src ? { source: src } : {}) },
});
const STATUS = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  LOCKED: 423,
  NOT_CONNECTED: 502,
  UPSTREAM_ERROR: 502,
  INTERNAL: 500,
};

const byFocus = (items, body) =>
  !body.focus || body.focus === "everything" ? items : items.filter((i) => i.focus === body.focus);

function page(items, body, key = "items", extra = {}) {
  const limit = Number(body.limit) || 25;
  const start = Number(body.cursor) || 0;
  const slice = items.slice(start, start + limit);
  const next = start + limit < items.length ? String(start + limit) : null;
  return [{ ...extra, [key]: slice }, { nextCursor: next }];
}

// ISO datetime in the viewer's time zone, e.g. 2026-10-06T09:00:00+01:00
function localISO(tz, dayOffset, hhmm) {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = fmt.format(now).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + dayOffset));
  const date = day.toISOString().slice(0, 10);
  const part =
    new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const offset = part === "GMT" ? "+00:00" : part.replace("GMT", "");
  return { date, iso: `${date}T${hhmm}:00${offset}` };
}

function calendarEvents(body) {
  const tz = body.tz || "UTC";
  const days = {
    today: [0],
    "3days": [0, 1, 2],
    week: [0, 1, 2, 3, 4, 5, 6],
    month: Array.from({ length: 14 }, (_, i) => i),
  }[body.range] ?? [0];
  const make = (id, off, a, b, title, focus, extra = {}) => {
    const s0 = localISO(tz, off, a);
    return {
      id: `${id}-${off}`,
      source: "google_calendar",
      calendarId: "cal1",
      calendarName: "Main",
      title,
      start: s0.iso,
      end: localISO(tz, off, b).iso,
      allDay: false,
      focus,
      protected: false,
      location: null,
      meetingUrl: null,
      attendees: [],
      durationMin: 30,
      url: null,
      ...extra,
    };
  };
  const events = [];
  for (const off of days) {
    const allDay = make("bday", off, "00:00", "23:59", "Geoff Hughes birthday", "family", {
      allDay: true,
    });
    events.push(allDay);
    events.push(
      make("deep", off, "08:00", "10:00", "Deep work", "work", {
        protected: true,
        durationMin: 120,
      }),
    );
    events.push(
      make("chat", off, "11:00", "11:30", "Jo & Sam chat", "work", {
        meetingUrl: "https://meet.google.com/abc",
      }),
    );
    events.push(
      make("late", off, "23:00", "23:59", "Late planning", "personal", { durationMin: 59 }),
    );
  }
  const first = localISO(tz, days[0], "00:00").date;
  const last = localISO(tz, days.at(-1), "23:59").date;
  return { range: { start: first, end: last }, events: byFocus(events, body) };
}

const taskCounts = () => ({
  open: s.tasks.filter((t) => t.status === "todo" || t.status === "in_progress").length,
  waiting: s.tasks.filter((t) => t.status === "waiting").length,
  overdue: s.tasks.filter((t) => t.overdue && t.status !== "done").length,
});

function tasksList(body) {
  let items = byFocus(s.tasks, body);
  if (body.view === "done") items = items.filter((t) => t.status === "done");
  else items = items.filter((t) => t.status !== "done");
  const p = body.preset;
  if (p === "waiting") items = items.filter((t) => t.status === "waiting");
  if (p === "delegated") items = items.filter((t) => t.delegated);
  if (p === "agent") items = items.filter((t) => t.byAgent);
  if (p === "recurring") items = items.filter((t) => t.recurring);
  if (p === "next_days") items = items.filter((t) => t.due);
  const [data, meta] = page(items, body, "tasks", {
    counts: taskCounts(),
    board:
      body.view === "board"
        ? {
            columns: [
              { status: "todo", label: "To do", taskIds: [] },
              { status: "in_progress", label: "In progress", taskIds: [] },
              { status: "waiting", label: "Waiting", taskIds: [] },
            ],
          }
        : null,
  });
  return ok(data, meta);
}

/** The top-level keys the real `DASH · Settings` accepts; anything else is a BAD_REQUEST there. */
const SETTINGS_KEYS = new Set([
  "theme",
  "timezone",
  "hideSensitive",
  "quietHours",
  "notifications",
  "autonomy",
  "schedules",
  "security",
  "taskWindowDays",
  "keepRecentFilesDays",
  "stopListeningAfterSec",
  "searchResults",
  "eaCalendarId",
  "integrations",
  "assistant",
]);

function validateSettings(patch) {
  const unknown = Object.keys(patch).filter((k) => !SETTINGS_KEYS.has(k));
  if (unknown.length) return `Unknown or read-only field(s): ${unknown.join(", ")}`;
  const lock = patch.security?.lockAfterMin;
  if (lock !== undefined && ![5, 10, 15, 30, 60].includes(lock))
    return "security.lockAfterMin must be one of 5, 10, 15, 30, 60";
  const win = patch.taskWindowDays;
  if (win !== undefined && !(Number.isInteger(win) && win >= 1 && win <= 365))
    return "taskWindowDays must be between 1 and 365";
  const n = patch.searchResults;
  if (n !== undefined && !(Number.isInteger(n) && n >= 10 && n <= 200))
    return "searchResults must be between 10 and 200";
  return null;
}
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b))
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object"
        ? merge(a[k], v)
        : v;
  return out;
};

function find(body) {
  const q = String(body.q ?? "").toLowerCase();
  const results = [];
  const add = (type, src, item, title, snippet, date) => {
    if (title.toLowerCase().includes(q) || snippet.toLowerCase().includes(q))
      results.push({
        id: `${type}-${item.id}`,
        type,
        source: src,
        sourceId: item.id,
        title,
        snippet,
        date,
        focus: item.focus ?? null,
        url: item.url ?? null,
      });
  };
  s.tasks.forEach((t) => add("task", "twenty", t, t.title, t.dueLabel ?? "", t.due));
  s.captures.forEach((c) => add("capture", "captures", c, c.text, c.routedTo ?? "", c.createdAt));
  s.memory.forEach((m) => add("memory", "memory", m, m.text, "", m.createdAt));
  s.files.forEach((f) => add("file", "dropbox", f, f.name, f.path, f.modifiedAt));
  s.replies.forEach((r) => add("email", "gmail", r, r.subject, r.snippet, r.receivedAt));
  const skipped = ["gmail", "google_calendar", "dropbox", "twenty"]
    .filter((k) => s.disconnected.has(k))
    .map((k) =>
      k === "google_calendar"
        ? "calendar"
        : k === "twenty"
          ? "tasks"
          : k === "dropbox"
            ? "files"
            : k,
    );
  const shown = byFocus(results, body).filter((r) => !skipped.includes(r.source));
  const answer = q === "budget" && shown.length ? "The Q4 budget was discussed with Kev." : null;
  return ok(
    {
      answer,
      answerSources: answer ? [shown[0].id] : [],
      results: shown.slice(0, body.limit ?? 50),
    },
    { skippedSources: skipped },
  );
}

// What the lock unpublishes in the fake. Real n8n has ~17; three is enough to see a list.
const LOCK_WORKFLOWS = ["DASH · Inbox", "DASH · Engine API", "DASH · Calendar"];
// Workflows that stay published while the agents are paused (settings: the lock flag is read there).
const STAYS_LIVE = new Set(["settings/get", "settings/update"]);

/** n8n's own answer for a webhook whose workflow isn't published. */
const notRegistered = (path) => [
  404,
  {
    code: 404,
    message: `The requested webhook "POST dash/${path}" is not registered.`,
    hint: "The workflow must be active for a production URL to run successfully.",
  },
];

/**
 * The three webhooks of `DASH · Security unlock`. They skip the lock gate and answer while locked or
 * paused. The fake never checks a password: the dashboard's server does that before it asks.
 */
function securityRoute(path, body) {
  const status = () => ({
    locked: s.locked || s.settings.locked,
    agentsPaused: s.agentsPaused,
    lockedAt: s.locked ? "2026-10-13T09:12:00Z" : null,
    reason: s.locked ? "Manual lock" : null,
    waiting: [...s.waiting],
  });
  switch (path) {
    case "security/status":
      return [200, ok(status())];
    case "assistant/ask": {
      // the EA chat: a canned answer; "prefer…" saves a preference, "replan" asks for a pass
      const text = String(body.message ?? "");
      const actions = [];
      if (/prefer|don't|never/i.test(text))
        actions.push({ type: "preference", text: text.slice(0, 200), status: "saved" });
      if (/replan|re-plan/i.test(text))
        actions.push({ type: "replan", text: "", status: "queued" });
      if (/button|move|change the/i.test(text)) {
        const id = `cr${++s.seq}`;
        // "go live": stands in for a small change the coder already merged after the checks passed
        const live = /go live/i.test(text);
        s.requests = [
          {
            id,
            text: text.slice(0, 200),
            at: new Date().toISOString(),
            status: live ? "merged" : "queued",
            ...(live ? { level: "auto", mergedSha: "abc1234" } : {}),
          },
          ...(s.requests ?? []),
        ];
        actions.push({ type: "change_request", text: text.slice(0, 200), status: "queued", id });
      }
      return [200, ok({ reply: `Start with your Priority 1 list. (You said: ${text})`, actions })];
    }
    case "assistant/requests":
      return [200, ok({ items: s.requests ?? [] })];
    case "assistant/requests/update": {
      // the dashboard only ever sends Undo; like n8n, only a merged change can be undone
      const r = (s.requests ?? []).find((x) => x.id === body.id);
      if (!r) return [400, fail("BAD_REQUEST", "no such request")];
      if (body.status !== "undo_requested" || r.status !== "merged")
        return [400, fail("BAD_REQUEST", "Only a change that went live can be undone")];
      Object.assign(r, { status: "undo_requested", note: body.note });
      return [200, ok(r)];
    }
    case "whatsapp/ingest": {
      // a WhatsApp message handed over by the webhook: acknowledged; the log shows what arrived
      if (!body.messageId || !body.chatId || typeof body.text !== "string")
        return [400, fail("BAD_REQUEST", "messageId, chatId and text are required")];
      return [200, ok({ received: true })];
    }
    case "security/unlock": {
      if (body.confirm !== "UNLOCK") return [400, fail("BAD_REQUEST", "confirm must be UNLOCK")];
      if (!s.locked) return [400, fail("BAD_REQUEST", "The dashboard isn't locked")];
      s.locked = false;
      return [200, ok({ locked: false, agentsPaused: s.agentsPaused, waiting: [...s.waiting] })];
    }
    case "security/resume": {
      if (body.confirm !== "RESUME") return [400, fail("BAD_REQUEST", "confirm must be RESUME")];
      if (s.locked) return [400, fail("BAD_REQUEST", "Unlock the dashboard first")];
      if (!s.agentsPaused) return [400, fail("BAD_REQUEST", "Agents aren't paused")];
      const failed = s.waiting
        .filter((name) => s.resumeFails.has(name))
        .map((name) => ({ name, reason: "Workflow could not be activated" }));
      const resumed = s.waiting.filter((name) => !s.resumeFails.has(name));
      s.waiting = failed.map((f) => f.name);
      s.agentsPaused = s.waiting.length > 0;
      return [200, ok({ agentsPaused: s.agentsPaused, resumed, failed })];
    }
    default:
      return null;
  }
}

function route(path, body) {
  const security = securityRoute(path, body);
  if (security) return security;
  if (s.locked) return [423, fail("LOCKED", "Dashboard is locked")];
  if (s.agentsPaused && !STAYS_LIVE.has(path) && path !== "security/emergency-lock")
    return notRegistered(path);
  const f = s.failures.find((x) => x.path === path && x.times > 0);
  if (f) {
    f.times -= 1;
    return [STATUS[f.code] ?? 500, fail(f.code, f.message ?? "Injected failure", f.source)];
  }
  const src = source(path);
  if (src === "life") return [502, fail("NOT_CONNECTED", "Life is not connected", "life")];
  if (src && s.disconnected.has(src))
    return [502, fail("NOT_CONNECTED", `${src} is not connected`, src)];

  switch (path) {
    case "calendar/events":
      return [200, ok(calendarEvents(body))];
    case "tasks/list":
      return [200, tasksList(body)];
    case "tasks/gantt":
      return [
        200,
        ok({
          items: s.tasks
            .filter((t) => t.due && t.status !== "done")
            .map((t) => ({
              id: t.id,
              title: t.title,
              start: t.due,
              end: t.due,
              focus: t.focus,
              status: t.status,
              dependsOn: [],
            })),
        }),
      ];
    case "tasks/waiting-on":
      return [
        200,
        ok({
          items: s.tasks
            .filter((t) => t.status === "waiting")
            .map((t) => ({
              id: t.id,
              title: t.title,
              who: t.assignee ?? "Someone",
              since: "2026-10-01T00:00:00Z",
              focus: t.focus,
              url: null,
            })),
        }),
      ];
    case "tasks/update": {
      const t = s.tasks.find((x) => x.id === body.id);
      if (!t) return [404, fail("NOT_FOUND", "No such task")];
      Object.assign(t, body.patch);
      return [200, ok(t)];
    }
    case "tasks/create": {
      if (!body.title) return [400, fail("BAD_REQUEST", "title is required")];
      const t = {
        id: `t${++s.seq}`,
        source: "twenty",
        title: body.title,
        due: body.due ?? null,
        dueLabel: null,
        overdue: false,
        status: "todo",
        focus: body.focus ?? null,
        assignee: null,
        delegated: false,
        byAgent: false,
        recurring: false,
        url: null,
      };
      s.tasks.unshift(t);
      return [200, ok(t)];
    }
    case "needs-you/list": {
      const items =
        body.status === "history"
          ? s.needs.filter((n) => n.status !== "pending")
          : s.needs.filter((n) => n.status === "pending");
      const shown = byFocus(items, body);
      return [200, ok({ count: shown.length, items: shown })];
    }
    case "needs-you/act": {
      const n = s.needs.find((x) => x.id === body.id);
      if (!n) return [404, fail("NOT_FOUND", "No such item")];
      n.status = body.decision === "approve" ? "approved" : "rejected";
      n.decidedAt = new Date().toISOString();
      s.decisions.unshift({
        id: `d${++s.seq}`,
        title: n.title,
        decision: body.decision,
        via: "Dashboard",
        decidedAt: n.decidedAt,
      });
      return [200, ok({ id: n.id, status: n.status, decision: body.decision })];
    }
    case "priorities/list": {
      // the agent's ranking after one pass. By default nothing is P1 (Today shows the cleared state);
      // a test sets `s.p1Count` to make the first open tasks Priority 1.
      const p1Count = s.p1Count ?? 0;
      const open = s.tasks.filter((t) => t.status !== "done");
      const tasks = open.map((t, i) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        dueAt: null,
        priority: i < p1Count ? "P1" : "P2",
        rank: i + 1,
        reason: i < p1Count ? "Due today and client-facing" : "Important, not urgent yet",
        nextStep: null,
        scoredAt: "2026-10-06T08:00:00.000Z",
      }));
      const p1Today = tasks.filter((t) => t.priority === "P1");
      return [
        200,
        ok({
          ranAt: "2026-10-06T08:00:00.000Z",
          summary: p1Count ? `${p1Count} P1 tasks today.` : "Nothing urgent and important today.",
          model: "fake",
          cleared: p1Today.length === 0,
          p1Today,
          tasks,
          counts: {
            P1: p1Today.length,
            P2: tasks.length - p1Today.length,
            P3: 0,
            P4: 0,
            unscored: 0,
          },
        }),
      ];
    }
    case "glance/stats":
      return [
        200,
        ok({
          items: [
            { key: "habits", label: "Habits", value: "4/6", note: "2 left today" },
            { key: "people", label: "People", value: 3, note: "to follow up" },
            { key: "money", label: "Money", value: body.hideSensitive ? "••••" : null, note: null },
            { key: "goals", label: "Goals", value: 2, note: "on track" },
          ],
        }),
      ];
    case "journal/close-day": {
      if (!String(body.text ?? "").trim()) return [400, fail("BAD_REQUEST", "text is required")];
      return [
        200,
        ok({
          id: `j${++s.seq}`,
          date: "2026-10-06",
          savedAt: new Date().toISOString(),
          captureId: `c${s.seq}`,
        }),
      ];
    }
    case "replies/list": {
      const [data, meta] = page(byFocus(s.replies, body), body, "items", {
        count: byFocus(s.replies, body).length,
      });
      return [200, ok(data, meta)];
    }
    case "inbox/digest": {
      const range = body.range ?? "today";
      if (range !== "today" && range !== "3days")
        return [400, fail("BAD_REQUEST", "range must be today or 3days")];
      const inbox = s.inbox;
      const inWindow = inbox.emails.filter((e) => range === "3days" || e.today);
      const important = byFocus(inWindow, body).map(({ today: _today, ...e }) => e);
      const suggestions = byFocus(
        inbox.suggestions.filter((x) => x.status === "pending"),
        body,
      ).map(({ status: _status, ...x }) => x);
      const replies = byFocus(
        inbox.replies.filter((x) => x.status === "pending"),
        body,
      ).map(({ status: _status, ...x }) => x);
      const digest = inbox.digest[range];
      return [
        200,
        ok(
          {
            range,
            window: { start: "2026-10-06T00:00:00+01:00", end: "2026-10-06T09:00:00+01:00" },
            scannedAt: inbox.scannedAt,
            summary: digest?.summary ?? null,
            highlights: digest?.highlights ?? [],
            counts: {
              total: inbox.totals[range],
              important: important.length,
              suggested: suggestions.length,
              replies: replies.length,
            },
            important,
            suggestions,
            replies,
          },
          { source: "gmail" },
        ),
      ];
    }
    case "inbox/scan": {
      s.inbox.scannedAt = new Date().toISOString();
      return [
        200,
        ok({ scannedAt: s.inbox.scannedAt, newEmails: 2, newSuggestions: 0, newReplies: 1 }),
      ];
    }
    case "inbox/reply/act": {
      if (!body.id) return [400, fail("BAD_REQUEST", "id is required")];
      if (!["draft", "log", "reject"].includes(body.decision))
        return [400, fail("BAD_REQUEST", "decision must be draft, log or reject")];
      const x = s.inbox.replies.find((y) => y.id === body.id);
      if (!x) return [404, fail("NOT_FOUND", `Reply ${body.id} not found`)];
      if (x.status !== "pending")
        return [400, fail("BAD_REQUEST", `This reply was already decided (${x.status})`)];
      let task = null;
      if (body.decision === "draft") {
        if (!String(body.body ?? "").trim())
          return [400, fail("BAD_REQUEST", "body is required to save a draft")];
        if (s.disconnected.has("gmail"))
          return [502, fail("NOT_CONNECTED", "Gmail is not connected", "gmail")];
        x.status = "drafted";
      } else if (body.decision === "log") {
        if (s.disconnected.has("twenty"))
          return [502, fail("NOT_CONNECTED", "Twenty is not connected", "twenty")];
        task = {
          id: `t${++s.seq}`,
          source: "twenty",
          title: `Reply to ${x.from}: ${x.subject}`,
          due: null,
          dueLabel: null,
          overdue: false,
          status: "todo",
          focus: x.focus,
          assignee: null,
          delegated: false,
          byAgent: true,
          recurring: false,
          url: null,
        };
        s.tasks.unshift(task);
        x.status = "logged";
      } else x.status = "rejected";
      s.decisions.unshift({
        id: `d${++s.seq}`,
        title: `Reply to ${x.from}: ${x.subject}`,
        decision: body.decision,
        via: "Dashboard",
        decidedAt: new Date().toISOString(),
      });
      return [200, ok({ id: x.id, status: x.status, taskId: task?.id ?? null, taskUrl: null })];
    }
    case "inbox/act": {
      if (!body.id) return [400, fail("BAD_REQUEST", "id is required")];
      if (body.decision !== "approve" && body.decision !== "reject")
        return [400, fail("BAD_REQUEST", "decision must be approve or reject")];
      const x = s.inbox.suggestions.find((y) => y.id === body.id);
      if (!x) return [404, fail("NOT_FOUND", `Suggestion ${body.id} not found`)];
      if (x.status !== "pending")
        return [400, fail("BAD_REQUEST", `This suggestion was already decided (${x.status})`)];
      let task = null;
      if (body.decision === "approve") {
        if (s.disconnected.has("twenty"))
          return [502, fail("NOT_CONNECTED", "Twenty is not connected", "twenty")];
        task = {
          id: `t${++s.seq}`,
          source: "twenty",
          title: x.title,
          due: x.due,
          dueLabel: x.dueLabel,
          overdue: false,
          status: "todo",
          focus: x.focus,
          assignee: null,
          delegated: false,
          byAgent: true,
          recurring: false,
          url: null,
        };
        s.tasks.unshift(task);
      }
      x.status = body.decision === "approve" ? "approved" : "rejected";
      s.decisions.unshift({
        id: `d${++s.seq}`,
        title: `Task from email: ${x.title}`,
        decision: body.decision,
        via: "Dashboard",
        decidedAt: new Date().toISOString(),
      });
      return [200, ok({ id: x.id, status: x.status, taskId: task?.id ?? null, taskUrl: null })];
    }
    case "brain/capture": {
      if (!String(body.text ?? "").trim()) return [400, fail("BAD_REQUEST", "text is required")];
      const c = {
        id: `c${++s.seq}`,
        text: body.text,
        routedTo: "Tasks",
        via: "Typed",
        when: "Just now",
        createdAt: new Date().toISOString(),
        tags: [],
        status: "filed",
        focus: null,
      };
      s.captures.unshift(c);
      return [200, ok(c)];
    }
    case "brain/latest": {
      const [data, meta] = page(byFocus(s.captures, body), body);
      return [200, ok(data, meta)];
    }
    case "brain/capture/update": {
      const c = s.captures.find((x) => x.id === body.id);
      if (!c) return [404, fail("NOT_FOUND", "No such capture")];
      Object.assign(c, body.patch, body.patch.routedTo ? { status: "filed" } : {});
      return [200, ok(c)];
    }
    case "memory/list": {
      const items = byFocus(s.memory, body).filter(
        (m) => !body.q || m.text.toLowerCase().includes(String(body.q).toLowerCase()),
      );
      const [data, meta] = page(items, body, "items", { count: items.length });
      return [200, ok(data, meta)];
    }
    case "files/list": {
      const items = byFocus(s.files, body);
      const [data, meta] = page(items, body, "items", { count: items.length });
      return [200, ok(data, meta)];
    }
    case "find/search":
      return [200, find(body)];
    case "agents/runs":
      return [
        200,
        ok(
          {
            totals: { runs: 18, failed: 1, spendUsd: 6.4 },
            byAgent: [
              {
                agent: "Librarian",
                runs: 12,
                failed: 0,
                spendUsd: 3.2,
                lastRunAt: "2026-10-06T08:00:00Z",
              },
              { agent: "Scheduler", runs: 6, failed: 1, spendUsd: 3.2, lastRunAt: null },
            ],
          },
          { source: "litellm" },
        ),
      ];
    case "agents/usage":
      if (s.usageEmpty)
        return [
          200,
          ok(
            { rows: [], totals: { inputTokens: 0, outputTokens: 0, costUsd: 0 } },
            { source: "app" },
          ),
        ];
      return [
        200,
        ok(
          {
            rows: [
              {
                date: "2026-10-01",
                agent: "Librarian",
                model: "gpt",
                inputTokens: 1000,
                outputTokens: 200,
                costUsd: 0.5,
              },
              {
                date: "2026-10-02",
                agent: "=Scheduler",
                model: "a,b",
                inputTokens: 10,
                outputTokens: 5,
                costUsd: 0.01,
              },
            ],
            totals: { inputTokens: 1010, outputTokens: 205, costUsd: 0.51 },
          },
          { source: "litellm" },
        ),
      ];
    case "agents/issues": {
      // `issuesExtra` (control/state) adds failed-model-call issues, to see a long list.
      const extra = Array.from({ length: s.issuesExtra }, (_, i) => ({
        id: `x${i}`,
        agent: "Other",
        severity: "error",
        title: "Other had 1 failed model call",
        detail: "401: LiteLLM Virtual Key expected. Received=****, expected to start with 'sk-'.",
        firstSeen: "2026-10-06T02:22:00Z",
        lastSeen: "2026-10-06T02:22:00Z",
        executionUrl: null,
      }));
      return [
        200,
        ok({
          count: 1 + extra.length,
          items: [
            {
              id: "i1",
              agent: "Librarian",
              severity: "warning",
              title: "Dropbox token expires in 3 days",
              detail: "Reconnect it",
              firstSeen: "2026-10-04T00:00:00Z",
              lastSeen: "2026-10-06T00:00:00Z",
              executionUrl: null,
            },
            ...extra,
          ],
        }),
      ];
    }
    case "agents/activity":
      return [
        200,
        ok({
          items: [
            {
              id: "a1",
              at: "2026-10-06T08:14:00Z",
              agent: "Scheduler",
              action: "draft",
              summary: "Drafted a reply to Kev",
              status: "ok",
            },
          ],
        }),
      ];
    case "decisions/list": {
      const [data, meta] = page(s.decisions, body);
      return [200, ok(data, meta)];
    }
    case "security/checks":
      return [
        200,
        ok({
          items: [
            {
              key: "sessions",
              label: "Sessions",
              status: "ok",
              detail: "1 active",
              checkedAt: "2026-10-06T08:00:00Z",
            },
            {
              key: "tokens",
              label: "API tokens",
              status: "warn",
              detail: "Dropbox expires soon",
              checkedAt: "2026-10-06T08:00:00Z",
            },
          ],
        }),
      ];
    case "security/emergency-lock": {
      if (body.confirm !== "LOCK") return [400, fail("BAD_REQUEST", "confirm must be LOCK")];
      s.locked = true;
      s.agentsPaused = true;
      s.waiting = [...LOCK_WORKFLOWS];
      return [
        200,
        ok({
          locked: true,
          at: new Date().toISOString(),
          revokedSessions: 0,
          pausedWorkflows: [...LOCK_WORKFLOWS],
          notified: [],
        }),
      ];
    }
    case "integrations/status": {
      const row = (key, name) => ({
        key,
        name,
        detail: s.disconnected.has(key) || s.falseStatus.has(key) ? null : "Synced 2 min ago",
        connected: !s.disconnected.has(key) && !s.falseStatus.has(key),
        lastSyncAt: null,
        url: null,
      });
      return [
        200,
        ok({
          items: [
            row("twenty", "Twenty"),
            row("gmail", "Gmail"),
            row("google_calendar", "Google Calendar"),
            row("dropbox", "Dropbox"),
          ],
        }),
      ];
    }
    case "settings/get":
      return [200, ok(s.settings)];
    case "settings/update": {
      const bad = validateSettings(body.patch ?? {});
      if (bad) return [400, fail("BAD_REQUEST", bad)];
      s.settings = merge(s.settings, body.patch ?? {});
      return [200, ok(s.settings)];
    }
    case "ea/rules/list":
      return [200, ok({ count: s.rules.length, items: s.rules })];
    case "ea/rules/set": {
      s.rules = (body.items ?? []).map((i) => ({
        id: i.id ?? `rule${++s.seq}`,
        text: i.text,
        createdAt: new Date().toISOString(),
        fromCard: null,
      }));
      return [200, ok({ count: s.rules.length, items: s.rules })];
    }
    case "notifications/devices": {
      const list = s.settings.notifications.devices;
      if (body.action === "remove")
        s.settings.notifications.devices = list.filter((d) => d.id !== body.id);
      if (body.action === "rename") list.forEach((d) => d.id === body.id && (d.name = body.name));
      return [200, ok({ devices: s.settings.notifications.devices })];
    }
    case "mailboxes/list":
      return [
        200,
        ok({ items: s.mailboxes, max: 10, providers: { google: true, microsoft: true } }),
      ];
    case "mailboxes/add": {
      const email = String(body.email ?? "")
        .trim()
        .toLowerCase();
      if (!["google", "microsoft"].includes(body.provider))
        return [400, fail("BAD_REQUEST", "provider must be google or microsoft", "mailboxes")];
      if (s.mailboxes.some((m) => m.email === email))
        return [400, fail("BAD_REQUEST", `${email} is added already`, "mailboxes")];
      const key = `mbx${String(++s.seq).padStart(26, "0")}`;
      const signInUrl = `http://localhost/n8n/home/credentials/${key}`;
      s.mailboxes.push({
        key,
        email,
        provider: body.provider,
        mail: true,
        calendar: true,
        connected: false,
        signedInAs: null,
        error: "Not signed in yet",
        signInUrl,
        addedAt: new Date().toISOString(),
      });
      return [200, ok({ key, email, provider: body.provider, connected: false, signInUrl })];
    }
    case "mailboxes/remove": {
      const before = s.mailboxes.length;
      s.mailboxes = s.mailboxes.filter((m) => m.key !== body.key);
      if (s.mailboxes.length === before)
        return [404, fail("NOT_FOUND", "No extra account", "mailboxes")];
      return [200, ok({ key: body.key, removed: true })];
    }
    case "focus/map/get":
      return [200, ok({ rules: s.focusMap })];
    case "focus/map/set": {
      s.focusMap = (body.rules ?? []).map((r, i) => ({ id: `fm${i + 1}`, ...r }));
      return [200, ok({ rules: s.focusMap })];
    }
    case "engine/status": {
      const e = s.engine;
      const pending = e.cards.filter((c) => c.status === "pending");
      const now = new Date().toISOString();
      const src = (name, stale = false) => ({
        source: name,
        enabled: true,
        lastPullOkAt: now,
        lastUpdatedAt: now,
        lastAccessedAt: now,
        consecutiveFailures: stale ? 2 : 0,
        stale,
        lastError: stale ? "Gmail is not connected" : null,
      });
      return [
        200,
        {
          lastRunAt: e.runs ? now : e.surveyVersion ? at0(1) : null,
          lastExtractAt: e.surveyVersion ? at0(1) : null,
          mode: e.mode,
          queuedCount: 0,
          backlog: false,
          inProgress: false,
          lastError: null,
          surveyVersion: e.surveyVersion,
          rulesVersion: e.surveyVersion,
          budget: {
            currency: null,
            daily: e.surveyVersion ? e.budget.daily : null,
            surge: e.surveyVersion ? e.budget.surge : null,
            monthly: e.surveyVersion ? e.budget.monthly : null,
            spentToday: e.surveyVersion ? 1.396 : null,
            surgeSpentToday: e.surveyVersion ? 0 : null,
            spentMonth: e.surveyVersion ? 31.9 : null,
            monthlyAlert: false,
            unit: "USD as reported by the model gateway",
          },
          sources: [src("gmail", e.gmailStale), src("twenty"), src("calendar")],
          priority1: {
            ownerHeld: e.p1Cleared
              ? 0
              : e.signals.filter((x) => x.priority === "P1" && !x.done).length,
            delegatedAwaitingAcknowledgement: e.p1Cleared
              ? 0
              : e.delegations.filter((d) => d.status === "handed_off" || d.status === "not_cleared")
                  .length,
          },
          pendingCards: pending.length,
        },
      ];
    }
    case "engine/budget": {
      const e = s.engine;
      const bad = (message) => [400, { error: { code: "BAD_REQUEST", message } }];
      if (!e.surveyVersion) return bad("No survey imported yet. Import it before setting caps.");
      const next = { ...e.budget };
      for (const k of ["daily", "surge", "monthly"]) {
        if (body[k] === undefined) continue;
        if (typeof body[k] !== "number" || !(body[k] >= 0))
          return bad(`${k} must be a number of 0 or more`);
        next[k] = body[k];
      }
      if (next.daily > next.monthly) return bad("daily can't be higher than monthly");
      e.budget = next;
      return [
        200,
        {
          budget: {
            currency: null,
            ...next,
            spentToday: 1.396,
            surgeSpentToday: 0,
            spentMonth: 31.9,
            monthlyAlert: false,
            unit: "USD as reported by the model gateway",
          },
        },
      ];
    }
    case "engine/run": {
      const e = s.engine;
      e.runs += 1;
      if (!e.surveyVersion) {
        return [
          200,
          {
            ranAt: new Date().toISOString(),
            processed: 0,
            settledByGates: 0,
            extracted: 0,
            queued: 0,
            byPriority: {},
            mode: "normal",
            tasksCreated: 0,
            cost: 0,
            error: "No survey imported yet. Call survey/import first.",
          },
        ];
      }
      return [
        200,
        {
          ranAt: new Date().toISOString(),
          processed: 3,
          settledByGates: 1,
          extracted: 2,
          queued: 0,
          byPriority: { P2: 1, P4: 2 },
          mode: e.mode,
          tasksCreated: 1,
          cost: 0.08,
          error: null,
        },
      ];
    }
    case "signals/list": {
      const e = s.engine;
      const wanted = [].concat(body.priority ?? []);
      let items = e.signals;
      if (body.focus === "personal") items = items.filter((x) => x.priority === "personal");
      const counts = { total: items.length };
      for (const x of items) counts[x.priority] = (counts[x.priority] ?? 0) + 1;
      if (wanted.length) items = items.filter((x) => wanted.includes(x.priority));
      if (body.outcome === "open") items = items.filter((x) => !x.done);
      if (body.department) items = items.filter((x) => x.department === body.department);
      if (body.q) {
        const q = String(body.q).toLowerCase();
        items = items.filter((x) => (x.subject + x.from.name).toLowerCase().includes(q));
      }
      const limit = Math.min(body.limit ?? 25, 100);
      const start = Number(body.cursor ?? 0) || 0;
      const slice = items.slice(start, start + limit);
      const next = start + limit < items.length ? String(start + limit) : null;
      return [200, { range: body.range ?? "today", items: slice, counts, nextCursor: next }];
    }
    case "signals/get": {
      if (!body.id) return [400, { error: { code: "BAD_REQUEST", message: "id is required" } }];
      const x = s.engine.signals.find((y) => y.id === body.id);
      if (!x) return [404, { error: { code: "NOT_FOUND", message: "No signal with that id" } }];
      return [
        200,
        {
          ...x,
          facts: x.pregate
            ? null
            : { ask_type: "request", department: x.department, duration_min: 30 },
          log: [
            { at: x.receivedAt, step: "ingest", note: "From " + x.from.email + ", to you" },
            ...(x.pregate
              ? [{ at: x.receivedAt, step: "gate", note: "bulk: Bulk or promotional mail" }]
              : [
                  { at: x.receivedAt, step: "extract", note: "Facts extracted: request" },
                  { at: x.receivedAt, step: "route", note: "Routed " + x.priority },
                ]),
          ],
        },
      ];
    }
    case "cards/list": {
      const e = s.engine;
      const status = body.status ?? "pending";
      const items =
        status === "all"
          ? e.cards
          : status === "pending" || status === "decided"
            ? e.cards.filter((c) => c.status === status)
            : [];
      const pending = e.cards.filter((c) => c.status === "pending");
      const byKind = {};
      for (const c of pending) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
      return [
        200,
        { items: items.slice(0, body.limit ?? 50), pending: { total: pending.length, byKind } },
      ];
    }
    case "cards/act": {
      const e = s.engine;
      const bad = (message) => [400, { error: { code: "BAD_REQUEST", message } }];
      if (body.id === undefined || !body.decision) return bad("id and decision are required");
      const card = e.cards.find((c) => c.id === Number(body.id));
      if (!card) return [404, { error: { code: "NOT_FOUND", message: "No card with that id" } }];
      if (card.status === "decided") {
        return bad(`This card was already decided (${card.decision})`);
      }
      if (!card.payload.options.includes(body.decision)) {
        return bad(`decision must be one of: ${card.payload.options.join(", ")}`);
      }
      if (body.decision === "link" && !body.taskId) return bad("taskId is required to link");
      if (body.decision === "edit" && !String(body.body ?? "").trim())
        return bad("body is required");
      if (body.decision === "set_date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date ?? ""))) {
        return bad("date must be YYYY-MM-DD");
      }
      card.status = "decided";
      card.decision = body.decision;
      card.reason = body.reason ?? null;
      card.decidedAt = new Date().toISOString();
      const x = e.signals.find((y) => y.id === card.signalId);
      if (x) {
        const next = {
          confirm_p1: "P1",
          not_p1: "P2",
          delegate: "P3",
          keep: "P2",
          do: "P1",
          drop: "P4",
          new: "P2",
        }[body.decision];
        if (next) x.priority = next;
        if (["confirm_p1", "not_p1", "keep", "do", "new"].includes(body.decision)) {
          x.ownerHeld = true;
          x.taskId ??= `tw${++s.seq}`;
          x.taskUrl = `https://twenty.test/object/task/${x.taskId}`;
        }
        if (body.decision === "delegate") {
          x.delegatedTo = card.payload.delegateName ?? "Jo Smith";
          x.ownerHeld = false;
        }
        if (body.decision === "link") x.taskId = body.taskId;
        if (body.decision === "drop") x.done = true;
      }
      return [
        200,
        { id: card.id, status: "decided", decision: body.decision, note: null, signal: x ?? null },
      ];
    }
    case "delegations/list":
      return [200, { items: s.engine.delegations }];
    case "rules/list":
      return [
        200,
        {
          hard: [
            "Money at or above your threshold always asks you (delegate or keep).",
            "Bank or payroll changes are never actioned: verify by phone.",
            "Nothing is sent outside the team without your approval.",
          ],
          learned: s.engine.learned ?? [],
          preferences: [],
        },
      ];
    case "digests/list":
      return [200, { items: [] }];
    default:
      return [404, fail("NOT_FOUND", `Unknown endpoint ${path}`)];
  }
}

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

// ── A stand-in WAHA (WhatsApp HTTP API) on /api/*, for the WhatsApp webhook ──
const WAHA_KEY = process.env.FAKE_WAHA_KEY ?? "waha-test-key";
const OWNER_WA = "447700900001@c.us";
const QR_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

// The owner's chats and their messages, newest first (as WAHA answers).
const WA_CHATS = [
  {
    id: "447700900123@c.us",
    name: "Sara Ahmed",
    lastMessage: {
      id: "m3",
      timestamp: 1_760_000_300,
      fromMe: false,
      body: "Can you send me the signed contract by Friday?",
    },
  },
  {
    id: "120363000000000001@g.us",
    name: "Launch team",
    lastMessage: {
      id: "g2",
      timestamp: 1_760_000_100,
      fromMe: true,
      body: "I'll book the venue tomorrow",
    },
  },
];
const WA_MESSAGES = {
  "447700900123@c.us": [
    {
      id: "m3",
      timestamp: 1_760_000_300,
      fromMe: false,
      body: "Can you send me the signed contract by Friday?",
    },
    { id: "m2", timestamp: 1_760_000_200, fromMe: true, body: "Morning Sara" },
    { id: "m1", timestamp: 1_760_000_100, fromMe: false, body: "Hi, are you around?" },
  ],
  "120363000000000001@g.us": [
    {
      id: "g2",
      timestamp: 1_760_000_100,
      fromMe: true,
      body: "I'll book the venue tomorrow",
    },
  ],
};

function waha(method, path, body) {
  const w = s.waha;
  const session = () => ({
    name: "default",
    status: w.status,
    config: w.config ?? {},
    me: w.status === "WORKING" ? { id: OWNER_WA, pushName: "Fake Owner" } : null,
  });
  const exists = w.status !== "MISSING";
  if (method === "GET" && path === "/api/sessions/default")
    return exists ? [200, session()] : [404, { message: "Session not found" }];
  if (method === "POST" && path === "/api/sessions") {
    w.config = body.config ?? {};
    w.status = "SCAN_QR_CODE";
    return [201, session()];
  }
  if (method === "PUT" && path === "/api/sessions/default") {
    w.config = body.config ?? {};
    return [200, session()];
  }
  if (method === "POST" && /^\/api\/sessions\/default\/(start|restart)$/.test(path)) {
    if (w.status !== "WORKING") w.status = "SCAN_QR_CODE";
    return [201, session()];
  }
  if (method === "POST" && path === "/api/sessions/default/logout") {
    w.status = "STOPPED";
    return [201, session()];
  }
  if (method === "GET" && path === "/api/default/auth/qr")
    return w.status === "SCAN_QR_CODE"
      ? [200, { mimetype: "image/png", data: QR_PNG }]
      : [422, { message: "Not waiting for a QR scan" }];
  if (method === "GET" && path === "/api/default/chats/overview")
    return w.status === "WORKING" ? [200, WA_CHATS] : [422, { message: "Session is not working" }];
  const chat = path.match(/^\/api\/default\/chats\/([^/]+)\/messages$/);
  if (method === "GET" && chat)
    return w.status === "WORKING"
      ? [200, WA_MESSAGES[decodeURIComponent(chat[1])] ?? []]
      : [422, { message: "Session is not working" }];
  // Never reached by the app; here so a test can see that nothing tried to send.
  if (method === "POST" && ["/api/sendText", "/api/startTyping", "/api/stopTyping"].includes(path))
    return [201, { id: `sent-${w.calls.length}` }];
  return [404, { message: "Unknown WAHA endpoint" }];
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });
    const body = await readBody(req);

    if (url.pathname.startsWith("/__control/")) {
      const what = url.pathname.slice("/__control/".length);
      if (what === "reset") reset();
      else if (what === "state") {
        if (body.locked !== undefined) s.locked = !!body.locked;
        // the settings flag the lock workflow sets (settings/update refuses `locked`, as n8n does)
        if (body.settingsLocked !== undefined) s.settings.locked = !!body.settingsLocked;
        if (body.agentsPaused !== undefined) {
          s.agentsPaused = !!body.agentsPaused;
          s.waiting = s.agentsPaused ? [...LOCK_WORKFLOWS] : [];
        }
        if (body.resumeFails) s.resumeFails = new Set(body.resumeFails);
        if (body.issuesExtra !== undefined) s.issuesExtra = Number(body.issuesExtra) || 0;
        if (body.disconnected) s.disconnected = new Set(body.disconnected);
        if (body.falseStatus) s.falseStatus = new Set(body.falseStatus);
        if (body.rejectKey !== undefined) s.rejectKey = !!body.rejectKey;
        if (body.usageEmpty !== undefined) s.usageEmpty = !!body.usageEmpty;
        if (body.warning !== undefined) s.warning = body.warning;
        if (body.engine) Object.assign(s.engine, body.engine);
        if (body.p1Count !== undefined) s.p1Count = Number(body.p1Count);
        if (body.inboxNeverScanned)
          s.inbox = {
            ...s.inbox,
            scannedAt: null,
            digest: {},
            emails: [],
            suggestions: [],
            replies: [],
            totals: { today: 0, "3days": 0 },
          };
      } else if (what === "seed") {
        for (let i = 0; i < (body.tasks ?? 0); i++)
          s.tasks.push({
            id: `seed${i}`,
            source: "twenty",
            title: `Seeded task ${String(i + 1).padStart(2, "0")}`,
            due: null,
            dueLabel: null,
            overdue: false,
            status: "todo",
            focus: null,
            assignee: null,
            delegated: false,
            byAgent: false,
            recurring: false,
            url: null,
          });
      } else if (what === "fail")
        s.failures.push({
          path: body.path,
          times: body.times ?? 1,
          code: body.code ?? "UPSTREAM_ERROR",
          message: body.message,
          source: body.source,
        });
      else if (what === "log") return send(res, 200, { log: s.log });
      // WhatsApp: set the session status (e.g. WORKING once "scanned"), read every WAHA call.
      else if (what === "waha") {
        if (body.status) s.waha.status = body.status;
        if (body.config !== undefined) s.waha.config = body.config;
      } else if (what === "waha-log") return send(res, 200, { calls: s.waha.calls });
      return send(res, 200, { ok: true });
    }

    if (url.pathname.startsWith("/api/")) {
      const authed = req.headers["x-api-key"] === WAHA_KEY;
      s.waha.calls.push({ method: req.method, path: url.pathname, body, authed });
      if (!authed) return send(res, 401, { message: "Unauthorized" });
      const [status, payload] = waha(req.method, url.pathname, body);
      return send(res, status, payload);
    }

    const m = url.pathname.match(/^\/webhook\/dash\/(.+)$/);
    if (req.method !== "POST" || !m)
      return send(res, 404, fail("NOT_FOUND", "Not a dash endpoint"));
    const path = m[1];
    const key = req.headers["x-dashboard-key"];
    s.log.push({ path, body, authed: key === KEY });
    if (s.rejectKey || key !== KEY) return send(res, 401, { message: "Unauthorized" });
    const [status, payload] = route(path, body);
    send(res, status, payload);
  })
  .listen(PORT, "127.0.0.1", () => console.log(`fake n8n on :${PORT}`));
