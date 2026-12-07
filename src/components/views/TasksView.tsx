"use client";

import { useMemo, useState, type DragEvent, type FormEvent } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { useToast } from "@/components/shell/ToastProvider";
import {
  Button,
  CaptureItem,
  Card,
  Chip,
  EmptyState,
  IconButton,
  Section,
  SegmentedControl,
  TaskRow,
} from "@/components/ui";
import { addDays, formatWhen, sourceName, toDateString } from "@/lib/dash/format";
import {
  firstMeta,
  flatten,
  useCreateTask,
  useIntegrationGate,
  usePriorities,
  useSettingsQuery,
  useTasksGantt,
  useTasksList,
  useUpdateTask,
  useWaitingOn,
} from "@/lib/dash/hooks";
import type { Task, TaskPreset, TaskStatus } from "@/types/dash";
import { Gantt } from "./Gantt";
import { useErrorToast } from "./shared";
import { LoadMore, WidgetState } from "./WidgetState";

const VIEWS = ["List", "Board", "Gantt", "Done"] as const;
type ViewName = (typeof VIEWS)[number];

const PRESETS: { preset: Exclude<TaskPreset, "all">; label: (days: number) => string }[] = [
  { preset: "next_days", label: (d) => `Next ${d} days` },
  { preset: "this_week", label: () => "This week" },
  { preset: "waiting", label: () => "Waiting" },
  { preset: "delegated", label: () => "Delegated" },
  { preset: "agent", label: () => "Agent" },
  { preset: "recurring", label: () => "Recurring" },
];

const DEFAULT_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "To do" },
  { status: "in_progress", label: "In progress" },
  { status: "waiting", label: "Waiting" },
];
const DONE_COLUMN: { status: TaskStatus; label: string } = { status: "done", label: "Done" };

/** Public link to the Twenty workspace, if configured. */
const TWENTY_URL = process.env.NEXT_PUBLIC_TWENTY_URL;

function AddTask() {
  const create = useCreateTask();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [title, setTitle] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || create.isPending) return;
    create.mutate(
      { title: t },
      {
        onSuccess: () => {
          setTitle("");
          toast.show("Task added");
        },
        onError: (err) => errorToast(err),
      },
    );
  }

  return (
    <form className="pd-addtask" onSubmit={submit}>
      <input
        className="pd-text"
        aria-label="Add a task"
        placeholder="Add a task"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Button type="submit" size="sm" disabled={!title.trim() || create.isPending}>
        Add
      </Button>
    </form>
  );
}

export function TasksView() {
  const errorToast = useErrorToast();
  const update = useUpdateTask();
  const [view, setView] = useState<ViewName>("List");
  const [preset, setPreset] = useState<Exclude<TaskPreset, "all"> | null>(null);
  const [showPresets, setShowPresets] = useState(true);
  const [dragOver, setDragOver] = useState<TaskStatus | null>(null);

  const days = useSettingsQuery().data?.data.taskWindowDays ?? 90;
  const gate = useIntegrationGate("twenty");

  // The list query always runs (it carries the header counts); board/done change its `view`.
  const apiView = view === "Board" ? "board" : view === "Done" ? "done" : "list";
  const listQ = useTasksList(
    { view: apiView, preset: preset ?? "all", ...(preset === "next_days" ? { days } : {}) },
    { enabled: gate.enabled },
  );
  const tasks = flatten(listQ.data, "tasks");
  const counts = listQ.data?.pages[0]?.data.counts;

  // The board query carries open tasks only, so its Done column is filled from the done view. On the
  // Done tab this is the same query as `listQ`, so nothing is fetched twice.
  const doneQ = useTasksList(
    { view: "done", preset: preset ?? "all" },
    { enabled: gate.enabled && view === "Board" },
  );
  const doneTasks = flatten(doneQ.data, "tasks");

  const today = useMemo(() => toDateString(new Date()), []);
  const ganttQ = useTasksGantt(
    { start: addDays(today, -7), end: addDays(today, 30) },
    { enabled: gate.enabled && view === "Gantt" },
  );
  const previewQ = useTasksGantt(
    { start: addDays(today, -7), end: addDays(today, 21) },
    { enabled: gate.enabled },
  );
  const waitingQ = useWaitingOn({ enabled: gate.enabled });

  // the agent's P1–P4 on each row, e.g. "P1 · Twenty"; nothing until it has scored the task
  const priorities = usePriorities({ enabled: gate.enabled });
  const priorityOf = useMemo(
    () => new Map((priorities.data?.data.tasks ?? []).map((p) => [p.id, p.priority])),
    [priorities.data],
  );
  const withPriority = (t: Task, source: string | undefined) => {
    const p = priorityOf.get(t.id);
    return p ? (source ? `${p} · ${source}` : p) : source;
  };

  const toggle = (t: Task, done: boolean) =>
    update.mutate(
      { id: t.id, patch: { status: done ? "done" : "todo" } },
      { onError: (e) => errorToast(e) },
    );

  const row = (t: Task) => (
    <TaskRow
      key={t.id}
      title={t.title}
      source={withPriority(t, sourceName(t.source))}
      due={t.dueLabel ?? undefined}
      overdue={t.overdue}
      focus={t.focus ?? undefined}
      done={t.status === "done"}
      onToggle={(d) => toggle(t, d)}
    />
  );

  const more = (
    <LoadMore
      hasNextPage={listQ.hasNextPage}
      isFetchingNextPage={listQ.isFetchingNextPage}
      fetchNextPage={listQ.fetchNextPage}
    />
  );

  // Board: columns come from the server (order and labels); membership follows each task's status
  // so a drag shows up immediately.
  const serverColumns = (listQ.data?.pages[0]?.data.board?.columns ?? DEFAULT_COLUMNS).map((c) => ({
    status: c.status,
    label: c.label,
  }));
  const columns = serverColumns.some((c) => c.status === "done")
    ? serverColumns
    : [...serverColumns, DONE_COLUMN];
  const boardTasks =
    view === "Board"
      ? [...tasks, ...doneTasks.filter((d) => !tasks.some((t) => t.id === d.id))]
      : tasks;

  function onDrop(e: DragEvent, status: TaskStatus) {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData("text/plain");
    const task = boardTasks.find((t) => t.id === id);
    if (task && task.status !== status) {
      update.mutate({ id, patch: { status } }, { onError: (err) => errorToast(err) });
    }
  }

  const none = (
    <EmptyState
      dashed
      icon="tasks"
      title="No tasks match"
      description="Change the life area or clear the preset to see more."
      action={preset ? "Clear preset" : undefined}
      onAction={() => setPreset(null)}
    />
  );

  return (
    <PageFrame
      title="Tasks"
      meta={counts ? `${counts.open} open · ${counts.waiting} waiting` : undefined}
      onSlicers={null}
    >
      <div className="pd-grid21">
        <div className="pd-col">
          <SegmentedControl
            block
            label="Task view"
            options={[...VIEWS]}
            value={view}
            onChange={(id) => setView(id as ViewName)}
          />

          <div className="pd-between">
            {showPresets ? (
              <div className="pd-chips" role="group" aria-label="Presets">
                {PRESETS.map((p) => (
                  <Chip
                    key={p.preset}
                    selected={preset === p.preset}
                    onClick={() => setPreset(preset === p.preset ? null : p.preset)}
                  >
                    {p.label(days)}
                  </Chip>
                ))}
              </div>
            ) : (
              <span className="pd-hint">Presets hidden</span>
            )}
            <IconButton
              icon="sliders"
              label={showPresets ? "Hide slicers" : "Show slicers"}
              size="sm"
              onClick={() => setShowPresets((s) => !s)}
            />
          </div>

          {view === "Gantt" ? (
            <WidgetState q={ganttQ} gate={gate} skeletonRows={4} meta={ganttQ.data?.meta}>
              {(ganttQ.data?.data.items.length ?? 0) === 0 ? (
                <EmptyState
                  dashed
                  icon="today"
                  title="Nothing to chart"
                  description="The Gantt shows tasks that have dates."
                />
              ) : (
                <Gantt items={ganttQ.data?.data.items ?? []} />
              )}
            </WidgetState>
          ) : (
            <WidgetState q={listQ} gate={gate} skeletonRows={4} meta={firstMeta(listQ.data)}>
              {view === "List" && (
                <>
                  <AddTask />
                  {tasks.length === 0 ? (
                    none
                  ) : (
                    <Card list scroll>
                      {tasks.map(row)}
                    </Card>
                  )}
                  {more}
                </>
              )}

              {view === "Board" && (
                <>
                  <div className="pd-board">
                    {columns.map((col) => {
                      const items = boardTasks.filter((t) => t.status === col.status);
                      const doneColumn = col.status === "done";
                      return (
                        <div
                          key={col.status}
                          className="pd-board-col"
                          data-over={dragOver === col.status ? "true" : "false"}
                          data-status={col.status}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOver(col.status);
                          }}
                          onDragLeave={() => setDragOver((s) => (s === col.status ? null : s))}
                          onDrop={(e) => onDrop(e, col.status)}
                        >
                          <Section title={col.label} count={items.length}>
                            {items.length === 0 && doneColumn && doneQ.isError ? (
                              <EmptyState
                                dashed
                                icon="tasks"
                                title="Couldn't load done tasks"
                                action="Retry"
                                onAction={() => void doneQ.refetch()}
                              />
                            ) : items.length === 0 ? (
                              <EmptyState
                                dashed
                                icon="tasks"
                                title="Nothing here"
                                description="Drag a task here."
                              />
                            ) : (
                              <Card list scroll>
                                {items.map((t) => (
                                  <div
                                    key={t.id}
                                    draggable
                                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                                    className="pd-draggable"
                                  >
                                    {row(t)}
                                  </div>
                                ))}
                              </Card>
                            )}
                            {doneColumn ? (
                              <LoadMore
                                hasNextPage={doneQ.hasNextPage}
                                isFetchingNextPage={doneQ.isFetchingNextPage}
                                fetchNextPage={doneQ.fetchNextPage}
                              />
                            ) : null}
                          </Section>
                        </div>
                      );
                    })}
                  </div>
                  {more}
                </>
              )}

              {view === "Done" && (
                <>
                  {tasks.length === 0 ? (
                    <EmptyState
                      dashed
                      icon="check"
                      title="Nothing done yet"
                      description="Completed tasks appear here."
                    />
                  ) : (
                    <Card list scroll>
                      {tasks.map(row)}
                    </Card>
                  )}
                  {more}
                </>
              )}
            </WidgetState>
          )}

          <div className="pd-footnote">
            <span>Tasks live in Twenty</span>
            {TWENTY_URL ? (
              <>
                <span aria-hidden="true">·</span>
                <a className="pd-link pd-link-a" href={TWENTY_URL} target="_blank" rel="noreferrer">
                  Open in Twenty
                </a>
              </>
            ) : null}
          </div>
        </div>

        <div className="pd-col">
          <Section
            title="Waiting on"
            count={waitingQ.isSuccess ? waitingQ.data.data.items.length : undefined}
          >
            <WidgetState q={waitingQ} gate={gate} meta={waitingQ.data?.meta}>
              {(waitingQ.data?.data.items.length ?? 0) === 0 ? (
                <EmptyState
                  dashed
                  icon="check"
                  title="Nothing waiting"
                  description="Tasks you're waiting on others for appear here."
                />
              ) : (
                <Card list scroll>
                  {waitingQ.data?.data.items.map((w) => (
                    <CaptureItem
                      key={w.id}
                      text={w.title}
                      via={`Waiting on ${w.who}`}
                      when={formatWhen(w.since)}
                      href={w.url ?? undefined}
                    />
                  ))}
                </Card>
              )}
            </WidgetState>
          </Section>
          <Section title="Gantt preview" hint="Next 3 weeks">
            <WidgetState q={previewQ} gate={gate} meta={previewQ.data?.meta}>
              {(previewQ.data?.data.items.length ?? 0) === 0 ? (
                <EmptyState dashed icon="today" title="Nothing due soon" />
              ) : (
                <Gantt items={(previewQ.data?.data.items ?? []).slice(0, 5)} from={-7} to={21} />
              )}
            </WidgetState>
          </Section>
        </div>
      </div>
    </PageFrame>
  );
}
