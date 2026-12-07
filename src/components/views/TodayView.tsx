"use client";

import { useState } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { useToast } from "@/components/shell/ToastProvider";
import { greetingFor, hhmm as clockNow, useNow } from "@/components/shell/useNow";
import {
  Button,
  CalendarDay,
  Card,
  Composer,
  EmptyState,
  EventRow,
  IconButton,
  Section,
  SegmentedControl,
  TaskRow,
  useBrand,
} from "@/components/ui";
import { mailboxKeyOf } from "@/lib/dash/accounts";
import { useFocusValue } from "@/lib/dash/focus";
import { dayOf, formatDayHeading, formatWhen, hhmm, sourceName } from "@/lib/dash/format";
import {
  firstMeta,
  flatten,
  useCalendarEvents,
  useCloseDay,
  useIntegrationGate,
  useIntegrations,
  useNeedsYou,
  useNeedsYouAct,
  usePriorities,
  useTasksList,
  useUpdateTask,
} from "@/lib/dash/hooks";
import type {
  CalendarEvent,
  CalendarRange,
  NeedsYouItem,
  PrioritisedTask,
  Task,
} from "@/types/dash";
import { DecisionsSection } from "./DecisionCards";
import { InboxSections } from "./InboxSections";
import { ExternalLink, NavLink, RepliesSection, useErrorToast, useGoTo } from "./shared";
import { WidgetState } from "./WidgetState";

const RANGES: { id: CalendarRange; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "3days", label: "3 days" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Where a meeting lives when it isn't the main Google calendar: an extra account's address (its
 * calendar is named after it), or Outlook.
 */
const calendarLabel = (e: CalendarEvent): string | null =>
  mailboxKeyOf(e.id) ? e.calendarName : e.source === "outlook_calendar" ? "Outlook" : null;

/** Events for the day grid: timed events only, ends clamped to the same day. */
function gridEvents(events: CalendarEvent[]) {
  return events
    .filter((e) => !e.allDay)
    .map((e) => ({
      title: [calendarLabel(e), e.title].filter(Boolean).join(" · "),
      start: hhmm(e.start),
      end: dayOf(e.end) === dayOf(e.start) ? hhmm(e.end) : "23:59",
      focus: e.focus ?? undefined,
      protected: e.protected,
    }));
}

function eventMeta(e: CalendarEvent): string[] {
  const meta: string[] = [];
  // the main Google calendar is the default; any other says where it lives
  const where = calendarLabel(e);
  if (where) meta.push(where);
  if (e.durationMin) meta.push(`${e.durationMin} min`);
  if (e.location) meta.push(e.location);
  else if (e.meetingUrl) {
    try {
      meta.push(new URL(e.meetingUrl).hostname.replace(/^www\./, ""));
    } catch {
      meta.push("Meeting link");
    }
  }
  return meta;
}

/** 3 days / week / month: events grouped by day, as the server sorted them. */
function Agenda({ events }: { events: CalendarEvent[] }) {
  if (events.length === 0) {
    return <EmptyState icon="today" title="No events" description="Nothing in this range." />;
  }
  const days: { day: string; items: CalendarEvent[] }[] = [];
  for (const e of events) {
    const day = dayOf(e.start);
    const last = days.at(-1);
    if (last?.day === day) last.items.push(e);
    else days.push({ day, items: [e] });
  }
  return (
    <div className="pd-agenda">
      {days.map(({ day, items }) => (
        <div key={day}>
          <div className="pd-agenda-day">{formatDayHeading(day)}</div>
          <div className="pd-list">
            {items.map((e) => (
              <EventRow
                key={e.id}
                time={e.allDay ? null : hhmm(e.start)}
                title={e.title}
                meta={eventMeta(e)}
                focus={e.focus ?? undefined}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The mutation lives in the parent: this row unmounts as soon as the optimistic removal happens. */
function NeedsYouRow({
  item,
  onDecide,
}: {
  item: NeedsYouItem;
  onDecide: (item: NeedsYouItem, decision: "approve" | "reject") => void;
}) {
  return (
    <TaskRow
      title={item.title}
      source={item.sourceLabel}
      focus={item.focus ?? undefined}
      done={false}
      onToggle={() => onDecide(item, "approve")}
      trailing={
        <IconButton
          icon="close"
          label={`Reject ${item.title}`}
          size="sm"
          onClick={() => onDecide(item, "reject")}
        />
      }
    />
  );
}

function TaskRows({ tasks }: { tasks: Task[] }) {
  const update = useUpdateTask();
  const errorToast = useErrorToast();
  return (
    <Card list>
      {tasks.map((t) => (
        <TaskRow
          key={t.id}
          title={t.title}
          source={sourceName(t.source)}
          due={t.dueLabel ?? undefined}
          overdue={t.overdue}
          focus={t.focus ?? undefined}
          done={t.status === "done"}
          onToggle={(done) =>
            update.mutate(
              { id: t.id, patch: { status: done ? "done" : "todo" } },
              { onError: (e) => errorToast(e) },
            )
          }
        />
      ))}
    </Card>
  );
}

/**
 * Priority 1 today: the tasks the agent ranked P1, in its order, each with its one-line reason. Ticking
 * one off completes it in Twenty and refreshes the list; when none are left the owner sees the cleared
 * state, the MVP's proof moment.
 */
function PriorityOneSection({ q }: { q: ReturnType<typeof usePriorities> }) {
  const gate = useIntegrationGate("twenty");
  const update = useUpdateTask();
  const errorToast = useErrorToast();
  // ticked rows read done at once; the refetch after the write then drops them from the list
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const mark = (id: string, on: boolean) =>
    setTicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const data = q.data?.data;
  const p1: PrioritisedTask[] = data?.p1Today ?? [];
  // ranAt is UTC ("Z"): formatWhen shows it in the viewer's own time, hhmm would print the UTC clock
  const planned = data?.ranAt ? `planned ${formatWhen(data.ranAt)}` : undefined;
  return (
    <Section
      title="Priority 1 today"
      count={q.isSuccess && data?.ranAt ? p1.length : undefined}
      hint={planned}
    >
      <WidgetState q={q} gate={gate} skeletonRows={3} meta={q.data?.meta}>
        {!data?.ranAt ? (
          <EmptyState
            dashed
            icon="today"
            title="Not planned yet"
            description="Your EA ranks your open tasks within minutes of anything changing."
          />
        ) : p1.length === 0 ? (
          <EmptyState
            icon="check"
            title="Your Priority 1 tasks are cleared"
            description={data.summary ?? "Nothing urgent and important is waiting on you."}
          />
        ) : (
          <Card list>
            {p1.map((t) => (
              <TaskRow
                key={t.id}
                title={t.title}
                source={t.reason ?? undefined}
                done={ticked.has(t.id)}
                onToggle={(done) => {
                  mark(t.id, done);
                  update.mutate(
                    { id: t.id, patch: { status: done ? "done" : "todo" } },
                    {
                      onError: (e) => {
                        mark(t.id, !done);
                        errorToast(e);
                      },
                    },
                  );
                }}
              />
            ))}
          </Card>
        )}
      </WidgetState>
    </Section>
  );
}

export function TodayView() {
  const brand = useBrand();
  const now = useNow();
  const go = useGoTo();
  const toast = useToast();
  const errorToast = useErrorToast();
  const focus = useFocusValue();
  const [range, setRange] = useState<CalendarRange>("today");

  const needsYou = useNeedsYou("pending");
  const needsYouItems = needsYou.data?.data.items ?? [];
  const act = useNeedsYouAct();
  function decide(item: NeedsYouItem, decision: "approve" | "reject") {
    act.mutate(
      { id: item.id, decision },
      {
        onSuccess: () => toast.show(decision === "approve" ? "Approved" : "Rejected"),
        onError: (e) => errorToast(e),
      },
    );
  }

  const tasksGate = useIntegrationGate("twenty");
  const tasks = useTasksList(
    { view: "list", preset: "all" },
    { limit: 5, enabled: tasksGate.enabled },
  );
  // the agent's Priority 1 list sits above "Your tasks"; a P1 task is listed there, not twice
  const priorities = usePriorities({ enabled: tasksGate.enabled });
  const p1Ids = new Set((priorities.data?.data.p1Today ?? []).map((t) => t.id));
  const taskItems = flatten(tasks.data, "tasks")
    .filter((t) => !p1Ids.has(t.id))
    .slice(0, 5);
  const openCount = tasks.data?.pages[0]?.data.counts.open;

  const calGate = useIntegrationGate(["google_calendar", "outlook_calendar"]);
  const portals = useIntegrations().data?.data.items ?? [];
  const outlookCal = portals.some((i) => i.key === "outlook_calendar" && i.connected);
  const googleCal = !outlookCal || portals.some((i) => i.key === "google_calendar" && i.connected);
  const calendar = useCalendarEvents({ range }, { enabled: calGate.enabled });
  const today = useCalendarEvents({ range: "today" }, { enabled: calGate.enabled });
  const todayEvents = today.data?.data.events ?? [];
  const calendarEvents = calendar.data?.data.events ?? [];

  // Next up: today's events that haven't ended, re-evaluated as the clock ticks. Frontend-only filter.
  const nextUp = now ? todayEvents.filter((e) => !e.allDay && new Date(e.end) > now) : [];

  const grid = gridEvents(todayEvents);
  const startHour = Math.min(7, ...grid.map((e) => Number(e.start.slice(0, 2))));
  const endHour = Math.max(
    19,
    ...grid.map((e) => Math.ceil(Number(e.end.slice(0, 2)) + Number(e.end.slice(3)) / 60)),
  );
  const nowInRange = now && now.getHours() >= startHour && now.getHours() < endHour;
  const allDay = todayEvents.filter((e) => e.allDay);

  const closeDay = useCloseDay();

  // Date and greeting depend on the viewer's clock, so they render after hydration.
  const title = now ? new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(now) : "Today";
  const meta = now
    ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" }).format(now)
    : undefined;
  const eyebrow = brand.hasOwner
    ? now
      ? `${greetingFor(now)}, ${brand.firstName}`
      : " "
    : undefined;

  return (
    <PageFrame
      hero
      eyebrow={eyebrow}
      title={title}
      meta={meta}
      trailing={
        <Button variant="ghost" size="sm" iconRight="arrow" onClick={() => go("/tasks")}>
          Review the week
        </Button>
      }
    >
      <div className="pd-grid3">
        <div className="pd-col">
          <Section
            title="Needs you"
            count={needsYou.isSuccess ? needsYou.data.data.count : undefined}
            actions={<NavLink href="/agents#decisions">History</NavLink>}
          >
            <WidgetState q={needsYou} meta={needsYou.data?.meta}>
              {needsYouItems.length === 0 ? (
                <EmptyState
                  dashed
                  icon="check"
                  title="Nothing needs you"
                  description="Approvals and proposals from your EA appear here."
                />
              ) : (
                <Card list scroll>
                  {needsYouItems.map((item) => (
                    <NeedsYouRow key={item.id} item={item} onDecide={decide} />
                  ))}
                </Card>
              )}
            </WidgetState>
          </Section>

          <DecisionsSection />

          <InboxSections />
        </div>

        <div className="pd-col">
          {/* there from the first paint (a late insert shifts the column under the cursor); hidden only
              when Twenty is not connected, which "Your tasks" below already says */}
          {tasksGate.blocked ? null : <PriorityOneSection q={priorities} />}

          <Section
            title="Your tasks"
            count={tasks.isSuccess ? (openCount ?? taskItems.length) : undefined}
            hint="from n8n"
            actions={<NavLink href="/tasks">View all</NavLink>}
          >
            <WidgetState q={tasks} gate={tasksGate} skeletonRows={3} meta={firstMeta(tasks.data)}>
              {taskItems.length === 0 ? (
                <EmptyState
                  dashed
                  icon="check"
                  title="No open tasks"
                  description="Tasks you or your EA add appear here."
                />
              ) : (
                <TaskRows tasks={taskItems} />
              )}
            </WidgetState>
          </Section>

          <Section title="Close the day">
            <Card padded>
              <div className="pd-stack">
                <h2 className="pd-display-card">How was today?</h2>
                <Composer
                  placeholder="A few lines is enough…"
                  hint="⌘/Ctrl Enter to save"
                  onSubmit={async (text) => {
                    try {
                      await closeDay.mutateAsync({ text });
                      toast.show("Saved");
                    } catch (e) {
                      errorToast(e);
                      throw e; // keeps the text in the box
                    }
                  }}
                />
              </div>
            </Card>
          </Section>

          <RepliesSection />
        </div>

        <div className="pd-col">
          <Section
            title="Calendar"
            hint={focus === "everything" ? "All calendars" : `${capitalise(focus)} only`}
            actions={
              <>
                {googleCal ? (
                  <ExternalLink href="https://calendar.google.com">Open Google</ExternalLink>
                ) : null}
                {outlookCal ? (
                  <ExternalLink href="https://outlook.office.com/calendar/">
                    Open Outlook
                  </ExternalLink>
                ) : null}
              </>
            }
          >
            <Card padded>
              <div className="pd-stack" style={{ gap: 16 }}>
                <SegmentedControl
                  block
                  label="Range"
                  options={RANGES}
                  value={range}
                  onChange={(id) => setRange(id as CalendarRange)}
                />
                <WidgetState
                  q={calendar}
                  gate={calGate}
                  skeletonRows={3}
                  meta={calendar.data?.meta}
                >
                  {range === "today" ? (
                    <>
                      {allDay.length > 0 ? (
                        <div className="pd-list" aria-label="All day">
                          {allDay.map((e) => (
                            <EventRow
                              key={e.id}
                              time={null}
                              title={e.title}
                              meta={calendarLabel(e) ?? undefined}
                              focus={e.focus ?? undefined}
                            />
                          ))}
                        </div>
                      ) : null}
                      <CalendarDay
                        startHour={startHour}
                        endHour={endHour}
                        now={nowInRange && now ? clockNow(now) : undefined}
                        events={gridEvents(calendarEvents)}
                      />
                    </>
                  ) : (
                    <Agenda events={calendarEvents} />
                  )}
                </WidgetState>
              </div>
            </Card>
          </Section>

          <Section title="Next up">
            <WidgetState q={today} gate={calGate} meta={today.data?.meta}>
              {nextUp.length === 0 ? (
                <EmptyState
                  dashed
                  icon="today"
                  title="Nothing coming up"
                  description="Your next events appear here."
                />
              ) : (
                <Card list>
                  {nextUp.map((e) => (
                    <EventRow
                      key={e.id}
                      time={hhmm(e.start)}
                      title={e.title}
                      meta={eventMeta(e)}
                      focus={e.focus ?? undefined}
                    />
                  ))}
                </Card>
              )}
            </WidgetState>
          </Section>
        </div>
      </div>
    </PageFrame>
  );
}
