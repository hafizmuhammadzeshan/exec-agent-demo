import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getEnvBrand } from "@/lib/brand";
import { accountResolver, type AccountOf } from "@/lib/dash/accounts";
import { mailboxOf } from "@/lib/dash/format";
import { forwardToN8n } from "@/lib/dash/proxy";
import type {
  CalendarEventsData,
  CardsListData,
  DashEnvelope,
  DelegationsListData,
  EngineStatusData,
  FindData,
  SignalsListData,
  InboxDigestData,
  MailboxesData,
  NeedsYouData,
  PrioritiesData,
  TasksListData,
} from "@/types/dash";
import {
  buildBriefing,
  compactCards,
  compactEvents,
  compactSignals,
  compactNeedsYou,
  compactTasks,
  type Section,
  withAccount,
} from "./briefing";

/**
 * Everything Claude can see through MCP. Reads go through `callRead`, which refuses any path not in
 * this list; the actions (write-tools.ts) have their own list. Lock, unlock and resume are in
 * neither, so Claude can never lock the dashboard or bring it back.
 */
export const MCP_READ_PATHS = [
  "calendar/events",
  "tasks/list",
  "tasks/waiting-on",
  "needs-you/list",
  "inbox/digest",
  "find/search",
  "glance/stats",
  "brain/latest",
  "settings/get",
  "engine/status",
  "cards/list",
  "signals/list",
  "priorities/list",
  "ea/rules/list",
  "delegations/list",
  "survey/get",
  "team/list",
  "mailboxes/list",
] as const;
export type ReadPath = (typeof MCP_READ_PATHS)[number];
const READ_PATHS: ReadonlySet<string> = new Set(MCP_READ_PATHS);

export const MCP_TOOL_NAMES = [
  "get_my_day",
  "get_calendar",
  "list_tasks",
  "waiting_on",
  "needs_you",
  "inbox_digest",
  "find",
  "get_glance",
  "recent_captures",
  "get_agent_decisions",
  "list_sorted_email",
  "get_priorities",
  "get_settings",
  "list_assistant_rules",
  "list_delegations",
  "get_setup",
] as const;

export const FOCUS = z
  .enum(["everything", "personal", "family", "work"])
  .optional()
  .describe("Which part of life to look at. Defaults to everything.");

export type Result = { ok: true; data: unknown; warning?: string } | { ok: false; error: string };

/** One read against n8n. Never throws. */
async function callRead(path: ReadPath, body: Record<string, unknown>): Promise<Result> {
  if (!READ_PATHS.has(path)) return { ok: false, error: `${path} is not a read endpoint` };
  return callN8n(path, body);
}

/** One call to n8n through the dashboard's proxy, with its key. Never throws. */
export async function callN8n(path: string, body: Record<string, unknown>): Promise<Result> {
  let envelope: DashEnvelope<unknown> | null = null;
  try {
    const res = await forwardToN8n(path, JSON.stringify(body));
    envelope = (await res.json()) as DashEnvelope<unknown>;
  } catch {
    return { ok: false, error: "The dashboard could not be reached" };
  }
  if (!envelope?.ok) {
    const e = envelope?.error;
    if (e?.code === "LOCKED") return { ok: false, error: "The dashboard is locked" };
    if (e?.code === "NOT_CONNECTED") {
      return { ok: false, error: `${e.source ?? "That source"} is not connected yet` };
    }
    return { ok: false, error: e?.message ?? "The dashboard returned an error" };
  }
  return { ok: true, data: envelope.data, warning: envelope.meta?.warning };
}

export const asContent = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});

export function asToolResult(r: Result) {
  if (!r.ok) return { isError: true, ...asContent({ error: r.error }) };
  return asContent(r.warning ? { data: r.data, warning: r.warning } : r.data);
}

/** Like asToolResult, but reshapes the data into the compact form Claude reads from. */
function shaped<T>(r: Result, shape: (data: T) => Record<string, unknown>) {
  if (!r.ok) return asToolResult(r);
  const out = shape(r.data as T);
  return asContent(r.warning ? { ...out, warning: r.warning } : out);
}

const section = <T>(r: Result): Section<T> =>
  r.ok ? { ok: true, data: r.data as T } : { ok: false, error: r.error };

/**
 * Where the answers come from. Without this Claude sometimes reaches for web search or guesses
 * for "my day" questions; this data is only here.
 */
const SOURCE_OF_TRUTH =
  "These tools are the owner's own live data and the only source for it. For anything about " +
  "their day, meetings, calendar, tasks, priorities, email, decisions, notes, rules, settings or " +
  "their assistant, call these tools first and answer from them: never from web search, memory " +
  "of earlier chats or a guess. If a tool says a source is not connected, say so plainly; do not " +
  "look it up elsewhere. Use web search only when the owner asks about the outside world. " +
  "When the owner has more than one email account, email and meetings carry an account: the " +
  "address they came to or the calendar they are in. Say which account when it matters, and " +
  "when they ask about one account, answer from that account's items only.";

/**
 * How Claude should talk about this dashboard. Sent as the server's instructions and repeated in
 * the descriptions of the tools that matter, because not every client shows server instructions.
 */
const HOW_TO_ANSWER =
  "Answer like a chief of staff briefing the owner, not like a database. " +
  "Open with a short, natural summary (2 to 4 sentences): how many meetings and which is next, " +
  "the few tasks that matter most, anything waiting for their decision. " +
  "Do not list every item and do not read out ids, links or field names. " +
  'Then offer to go deeper, for example "Want the meeting list?". ' +
  "When they ask about one area (meetings, tasks, decisions, email), call that area's tool and " +
  "list it clearly, with times in their time zone.";

/** How Claude should act for the owner (write-tools.ts). */
const HOW_TO_ACT =
  "You can also act for the owner, as the dashboard's buttons do: add, change and complete " +
  "tasks, hand tasks to people on their team, book, move and cancel meetings (guests are only " +
  "invited when the owner says so), answer the agent's decisions, save email replies as drafts " +
  "(never sent: the owner sends from their mailbox), capture notes, close the day, add rules for the assistant, change " +
  "settings, and talk to the assistant. Get the id from the matching list tool first. Do what " +
  "is asked; for anything the owner did not clearly ask for, ask first. After an action, say in " +
  "one line what changed. The assistant (OpenClaw) re-ranks priorities by itself after changes.";

export function registerReadTools(server: McpServer) {
  // The owner's time zone, read once from their settings (Claude does not know it).
  let tzPromise: Promise<string> | undefined;
  const timeZone = () =>
    (tzPromise ??= callRead("settings/get", {}).then((r) => {
      const tz = r.ok ? (r.data as { timezone?: unknown }).timezone : undefined;
      return typeof tz === "string" && tz ? tz : "UTC";
    }));
  const read = async (path: ReadPath, body: Record<string, unknown>, focus?: string) =>
    callRead(path, { tz: await timeZone(), focus: focus ?? "everything", ...body });
  // The extra email accounts, read once; a server without them answers an error, so nothing is labelled.
  let mailboxesPromise: Promise<MailboxesData["items"] | null> | undefined;
  const mailboxes = () =>
    (mailboxesPromise ??= callRead("mailboxes/list", {}).then((r) =>
      r.ok ? ((r.data as MailboxesData).items ?? []) : null,
    ));
  const accounts = async (): Promise<AccountOf | undefined> => accountResolver(await mailboxes());

  const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

  server.registerTool(
    "get_my_day",
    {
      title: "My day",
      description:
        "A short briefing for today: how many meetings and the next one, open and overdue tasks " +
        "with the top few, items waiting for a decision, the email digest, what the agent is " +
        "waiting on you for and whether your Priority 1 is cleared. Start here for " +
        'questions like "what is my day looking like?" (the owner\'s live data: use this, not ' +
        "web search). It is already a summary, so tell it " +
        "in a few sentences and offer detail; do not list everything. For the full list of an " +
        "area use get_calendar, list_tasks, needs_you, get_agent_decisions or list_sorted_email.",
      inputSchema: { focus: FOCUS },
      annotations: readOnly,
    },
    async ({ focus }) => {
      const [tz, accountOf, calendar, tasks, needsYou, inbox, engine, cards] = await Promise.all([
        timeZone(),
        accounts(),
        read("calendar/events", { range: "today" }, focus),
        read("tasks/list", { view: "list", preset: "next_days", limit: 15 }, focus),
        read("needs-you/list", { status: "pending" }, focus),
        read("inbox/digest", { range: "today" }, focus),
        read("engine/status", {}, focus),
        read("cards/list", { status: "pending", limit: 50 }, focus),
      ]);
      return asContent(
        buildBriefing(
          {
            calendar: section<CalendarEventsData>(calendar),
            tasks: section<TasksListData>(tasks),
            needsYou: section<NeedsYouData>(needsYou),
            inbox: section<InboxDigestData>(inbox),
            engine: section<EngineStatusData>(engine),
            cards: section<CardsListData>(cards),
            accountOf,
          },
          tz,
        ),
      );
    },
  );

  server.registerTool(
    "get_priorities",
    {
      title: "Priorities",
      description:
        "What to work on, in order: the agent's Priority 1 tasks for today and every open task " +
        "ranked P1 (do now) to P4 (drop), each with a one-line reason and next step, plus when it " +
        'last planned. Use it for "what should I do first?" or "what are my priorities?". ' +
        "Lead with the Priority 1 tasks and their reasons; mention the rest only if asked.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () =>
      shaped<PrioritiesData>(await read("priorities/list", {}), (d) => ({
        planned: d.ranAt,
        summary: d.summary,
        cleared: d.cleared,
        priority1Today: d.p1Today.map((t) => ({ title: t.title, why: t.reason, next: t.nextStep })),
        counts: d.counts,
        ranked: d.tasks
          .filter((t) => t.priority)
          .map((t) => ({ rank: t.rank, priority: t.priority, title: t.title, why: t.reason })),
      })),
  );

  server.registerTool(
    "get_calendar",
    {
      title: "Calendar",
      description:
        "The full list of calendar events for today, the next 3 days, the week or the month, " +
        "with local times. Use it when asked what the meetings are, or about a specific day. " +
        "Each has an id for move_meeting / cancel_meeting (only meetings booked through Claude " +
        "can be changed).",
      inputSchema: {
        range: z.enum(["today", "3days", "week", "month"]).default("today"),
        anchor: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("A date (YYYY-MM-DD) to centre the range on. Defaults to today."),
        focus: FOCUS,
      },
      annotations: readOnly,
    },
    async ({ range, anchor, focus }) => {
      const [tz, accountOf] = await Promise.all([timeZone(), accounts()]);
      return shaped<CalendarEventsData>(
        await read("calendar/events", { range, ...(anchor ? { anchor } : {}) }, focus),
        (d) => ({
          range,
          count: d.events.length,
          events: compactEvents(d.events, tz, true, accountOf),
        }),
      );
    },
  );

  server.registerTool(
    "list_tasks",
    {
      title: "Tasks",
      description:
        'The full list of tasks. Use preset "waiting" for things waiting on someone and ' +
        '"delegated" for tasks handed to others. For an overview, get_my_day is enough.',
      inputSchema: {
        preset: z
          .enum(["next_days", "this_week", "waiting", "delegated", "agent", "recurring", "all"])
          .default("next_days"),
        status: z.enum(["open", "done"]).default("open"),
        limit: z.number().int().min(1).max(50).default(25),
        focus: FOCUS,
      },
      annotations: readOnly,
    },
    async ({ preset, status, limit, focus }) =>
      shaped<TasksListData>(
        await read(
          "tasks/list",
          { view: status === "done" ? "done" : "list", preset, limit },
          focus,
        ),
        (d) => ({ counts: d.counts, tasks: compactTasks(d.tasks, true) }),
      ),
  );

  server.registerTool(
    "waiting_on",
    {
      title: "Waiting on",
      description: "What the owner is waiting on from other people, and since when.",
      inputSchema: { focus: FOCUS },
      annotations: readOnly,
    },
    async ({ focus }) => asToolResult(await read("tasks/waiting-on", {}, focus)),
  );

  server.registerTool(
    "needs_you",
    {
      title: "Needs you",
      description:
        "Items the assistant has prepared that wait for the owner's decision (pending), or the recent decisions (history). Approve or reject one with answer_needs_you.",
      inputSchema: { status: z.enum(["pending", "history"]).default("pending"), focus: FOCUS },
      annotations: readOnly,
    },
    async ({ status, focus }) =>
      shaped<NeedsYouData>(await read("needs-you/list", { status }, focus), (d) =>
        compactNeedsYou(d, true),
      ),
  );

  server.registerTool(
    "inbox_digest",
    {
      title: "Email digest",
      description:
        "The email digest: a summary, important email, suggested tasks and drafted replies for today or the last 3 days.",
      inputSchema: { range: z.enum(["today", "3days"]).default("today") },
      annotations: readOnly,
    },
    async ({ range }) => {
      const [r, accountOf] = await Promise.all([read("inbox/digest", { range }), accounts()]);
      if (!accountOf) return asToolResult(r);
      // the digest has no source per email: its link says Gmail or Outlook
      const of = (x: { id: string; threadId: string; url: string | null }) =>
        withAccount(
          accountOf(mailboxOf(x.url) === "Outlook" ? "outlook" : "gmail", x.id, x.threadId),
        );
      return shaped<InboxDigestData>(r, (d) => ({
        ...d,
        important: d.important.map((x) => ({ ...x, ...of(x) })),
        ...(d.replies ? { replies: d.replies.map((x) => ({ ...x, ...of(x) })) } : {}),
      }));
    },
  );

  server.registerTool(
    "find",
    {
      title: "Search",
      description: "Search email, calendar, tasks, notes, memory and files for a word or phrase.",
      inputSchema: {
        q: z.string().trim().min(2).max(200),
        sources: z
          .array(z.enum(["gmail", "calendar", "tasks", "captures", "memory", "files"]))
          .optional()
          .describe("Limit the search to these sources. Defaults to all connected ones."),
        limit: z.number().int().min(1).max(50).default(20),
        focus: FOCUS,
      },
      annotations: readOnly,
    },
    async ({ q, sources, limit, focus }) => {
      const [r, accountOf] = await Promise.all([
        read("find/search", { q, limit, ...(sources ? { sources } : {}) }, focus),
        accounts(),
      ]);
      if (!accountOf) return asToolResult(r);
      return shaped<FindData>(r, (d) => ({
        ...d,
        results: d.results.map((x) => ({
          ...x,
          ...withAccount(accountOf(x.source, x.sourceId, x.id)),
        })),
      }));
    },
  );

  server.registerTool(
    "get_glance",
    {
      title: "At a glance",
      description: "The headline numbers from the dashboard. Sensitive values stay hidden.",
      inputSchema: { focus: FOCUS },
      annotations: readOnly,
    },
    async ({ focus }) => asToolResult(await read("glance/stats", { hideSensitive: true }, focus)),
  );

  server.registerTool(
    "get_agent_decisions",
    {
      title: "Decisions the agent needs",
      description:
        "What the agent is waiting for the owner to decide: whether to delegate or keep a task, " +
        "confirm a priority, save a drafted reply as a draft, and so on. Each has the answers " +
        "it takes; answer one with answer_decision once the owner has chosen.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () => {
      const [r, accountOf] = await Promise.all([
        read("cards/list", { status: "pending", limit: 50 }),
        accounts(),
      ]);
      return shaped<CardsListData>(r, (d) => compactCards(d, true, accountOf));
    },
  );

  server.registerTool(
    "get_settings",
    {
      title: "Settings",
      description:
        "The dashboard's settings: time zone, quiet hours, how much the assistant may do on its " +
        "own (autonomy), when Needs you is sent, and the task window. Change them with update_settings.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () =>
      shaped<Record<string, unknown>>(await read("settings/get", {}), (s) => ({
        timezone: s.timezone,
        quietHours: s.quietHours,
        autonomy: s.autonomy,
        needsYouSchedule: (s.schedules as { needsYou?: unknown } | undefined)?.needsYou,
        taskWindowDays: s.taskWindowDays,
        searchResults: s.searchResults,
        hideSensitive: s.hideSensitive,
      })),
  );

  server.registerTool(
    "list_assistant_rules",
    {
      title: "Assistant rules",
      description:
        'The standing rules the owner has given the assistant (for example "never book meetings ' +
        'before 10am"), with ids for remove_assistant_rule.',
      inputSchema: {},
      annotations: readOnly,
    },
    async () => asToolResult(await read("ea/rules/list", {})),
  );

  server.registerTool(
    "list_delegations",
    {
      title: "Delegated",
      description:
        "Who has what: every task handed to someone on the team (by the agent or with " +
        "delegate_task), whether they have picked it up, when it is due and when they will next " +
        'be chased. Use it for "what have I delegated?" or "what is Ray working on for me?".',
      inputSchema: {
        status: z
          .enum(["open", "all"])
          .default("open")
          .describe("open: not done yet (default); all: include finished ones"),
      },
      annotations: readOnly,
    },
    async ({ status }) => {
      const tz = await timeZone();
      const day = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      const when = (iso: string | null) => (iso ? day.format(new Date(iso)) : null);
      return shaped<DelegationsListData>(await read("delegations/list", {}), (d) => {
        const items = d.items.filter((x) => status === "all" || x.status !== "done");
        return {
          count: items.length,
          delegated: items.map((x) => ({
            taskId: x.taskId,
            title: x.title,
            to: x.delegate.name,
            ...(x.backup ? { backup: x.backup } : {}),
            status: x.status === "handed_off" ? "not picked up yet" : x.status.replace("_", " "),
            handedOff: when(x.handedOffAt),
            ...(x.dueAt ? { due: when(x.dueAt) } : {}),
            ...(x.nextChaseAt && x.status !== "done" ? { nextChase: when(x.nextChaseAt) } : {}),
            ...(x.chaseCount ? { chased: x.chaseCount } : {}),
          })),
        };
      });
    },
  );

  server.registerTool(
    "get_setup",
    {
      title: "How the agent is set up",
      description:
        "Everything the owner's agent is configured with, for a setup walk-through or a check: " +
        "the survey (business profile, goals, client tiers and VIPs, money threshold, who each " +
        "department's work goes to and their backups, working and focus hours, what may " +
        "interrupt, digest times, budget), the team list, and the general settings (time zone, " +
        "quiet hours, autonomy). Change it with update_setup, set_team_member, " +
        "remove_team_member and update_settings.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () => {
      const [survey, team, settings, extra] = await Promise.all([
        read("survey/get", {}),
        read("team/list", {}),
        read("settings/get", {}),
        mailboxes(),
      ]);
      if (!survey.ok) return asToolResult(survey);
      const sv = survey.data as { settings?: unknown; version?: number; importedAt?: string };
      const st = (settings.ok ? settings.data : {}) as Record<string, unknown>;
      return asContent({
        survey: sv.settings ?? null,
        surveyVersion: sv.version ?? null,
        team: team.ok
          ? ((team.data as { members?: unknown[] }).members ?? [])
          : { error: team.error },
        settings: settings.ok
          ? { timezone: st.timezone, quietHours: st.quietHours, autonomy: st.autonomy }
          : { error: settings.error },
        ...(extra?.length
          ? {
              extraEmailAccounts: extra.map((m) => ({
                email: m.email,
                provider: m.provider === "microsoft" ? "Outlook" : "Google",
                connected: m.connected,
                mail: m.mail,
                calendar: m.calendar,
              })),
            }
          : {}),
      });
    },
  );

  server.registerTool(
    "list_sorted_email",
    {
      title: "Sorted email",
      description:
        "Email the agent has sorted, plus items brought in from other connectors (they carry a " +
        "source, e.g. xero): who it came from, what the agent decided (Priority 1, delegated, " +
        'low priority, for awareness ...), why, and who it was delegated to. Use it for "what ' +
        'did you do with my email?" or "what did you delegate?".',
      inputSchema: {
        range: z.enum(["today", "3days", "week"]).default("today"),
        outcome: z
          .enum(["P1", "P2", "P3", "P3_prompt", "P4", "admin_batch", "confirm", "question"])
          .optional()
          .describe("Only this outcome. P3 is delegated, P4 is low priority."),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: readOnly,
    },
    async ({ range, outcome, limit }) => {
      const [tz, accountOf] = await Promise.all([timeZone(), accounts()]);
      return shaped<SignalsListData>(
        await read("signals/list", { range, limit, ...(outcome ? { priority: outcome } : {}) }),
        (d) => compactSignals(d, tz, accountOf),
      );
    },
  );

  server.registerTool(
    "recent_captures",
    {
      title: "Recent notes",
      description: "The latest notes and captures the owner has filed.",
      inputSchema: { limit: z.number().int().min(1).max(50).default(20), focus: FOCUS },
      annotations: readOnly,
    },
    async ({ limit, focus }) => asToolResult(await read("brain/latest", { limit }, focus)),
  );
}

export function mcpInstructions(canAct: boolean): string {
  const { productName, hasOwner, ownerName } = getEnvBrand();
  const whose = hasOwner ? `${ownerName}'s` : "the owner's";
  if (!canAct) {
    return (
      `Read-only access to ${whose} ${productName} dashboard: calendar, tasks, email digest, ` +
      "items waiting for a decision, notes and search. Nothing here can create, change, approve, " +
      `send or delete anything. ${SOURCE_OF_TRUTH} ${HOW_TO_ANSWER}`
    );
  }
  return (
    `${whose[0]!.toUpperCase()}${whose.slice(1)} ${productName} dashboard, in Claude: calendar, ` +
    "tasks, priorities, email, items waiting for a decision, notes, search and settings. " +
    `${SOURCE_OF_TRUTH} ${HOW_TO_ANSWER} ${HOW_TO_ACT}`
  );
}
