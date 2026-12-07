"use client";

import { useState } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { Card, Chip, EmptyState, Section, SegmentedControl, Tag } from "@/components/ui";
import { formatWhen } from "@/lib/dash/format";
import {
  firstMeta,
  flatten,
  useAccountOf,
  usePriorities,
  useSignal,
  useSignals,
} from "@/lib/dash/hooks";
import type {
  AgentPriority,
  PrioritisedTask,
  Signal,
  SignalPriority,
  SignalsRange,
} from "@/types/dash";
import { departmentLabel, PRIORITY_LABEL, PRIORITY_ORDER, PRIORITY_TONE } from "./engine";
import { ExternalLink } from "./navigation";
import { LoadMore, WidgetState } from "./WidgetState";

const RANGES = [
  { id: "today", label: "Today" },
  { id: "3days", label: "3 days" },
  { id: "week", label: "Week" },
];

/** Why it was decided: the factors, then the engine's working log, fetched when opened. */
function SignalDetails({ id }: { id: string }) {
  const q = useSignal(id);
  const d = q.data?.data;
  return (
    <WidgetState q={q} skeletonRows={1}>
      {d ? (
        <div className="pd-signal-detail">
          {d.factors.length > 0 ? (
            <div>
              <div className="pd-rowtitle">What counted</div>
              <ul className="pd-signal-factors">
                {d.factors.map((f) => (
                  <li key={f.name}>
                    {f.name} <span className="pd-hint">+{f.points}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {d.pregate ? (
            <p className="pd-hint">Settled by a rule, without the model: {d.pregate}.</p>
          ) : null}
          <div>
            <div className="pd-rowtitle">What the agent did</div>
            <ol className="pd-signal-log">
              {d.log.map((l, i) => (
                <li key={i}>
                  <span className="pd-hint">{l.step}</span> {l.note}
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}
    </WidgetState>
  );
}

/** The OpenClaw agent's final call on the task this email became, beside the engine's own score. */
const AGENT_LABEL: Record<AgentPriority, string> = {
  P1: "P1 · Do now",
  P2: "P2 · Plan",
  P3: "P3 · Delegate",
  P4: "P4 · Drop",
};
const AGENT_TONE: Record<AgentPriority, "danger" | "accent" | "neutral" | "outline"> = {
  P1: "danger",
  P2: "accent",
  P3: "neutral",
  P4: "outline",
};

function SignalRow({
  s,
  agent,
  account,
}: {
  s: Signal;
  agent?: PrioritisedTask;
  /** The extra account it came to, once the owner has more than one. */
  account?: string;
}) {
  const [open, setOpen] = useState(false);
  const outcome = s.delegatedTo
    ? `Delegated to ${s.delegatedTo}`
    : s.taskId
      ? "Task created"
      : s.cardId
        ? "Waiting for your decision"
        : s.pregate
          ? "Handled by a rule"
          : null;
  return (
    <div className="pd-signal" data-priority={s.priority}>
      <button
        type="button"
        className="pd-signal-main"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="pd-signal-top">
          <Tag tone={PRIORITY_TONE[s.priority]}>{PRIORITY_LABEL[s.priority]}</Tag>
          {agent?.priority ? (
            <Tag tone={AGENT_TONE[agent.priority]}>{`Agent: ${AGENT_LABEL[agent.priority]}`}</Tag>
          ) : null}
          {s.done ? <Tag tone="success">Done</Tag> : null}
          {s.interrupt ? <Tag tone="danger">Interrupt</Tag> : null}
          <span className="pd-hint">{formatWhen(s.receivedAt)}</span>
        </span>
        <span className="pd-signal-subject">{s.subject}</span>
        <span className="pd-hint">
          {s.from.name || s.from.email}
          {account ? ` · to ${account}` : ""}
          {s.department ? ` · ${departmentLabel(s.department)}` : ""}
          {outcome ? ` · ${outcome}` : ""}
        </span>
        {s.reason ? <span className="pd-signal-reason">{s.reason}</span> : null}
        {agent?.reason ? (
          <span className="pd-signal-reason">{`Agent: ${agent.reason}`}</span>
        ) : null}
      </button>
      <div className="pd-signal-side">
        <span className="pd-signal-scores" title="Urgency and importance, 0 to 100">
          <span className="pd-hint">Urgency</span> {s.urgency}
          <span className="pd-hint"> · Importance</span> {s.importance}
        </span>
        <span className="pd-row">
          <ExternalLink href={s.url}>Email</ExternalLink>
          {s.taskUrl ? <ExternalLink href={s.taskUrl}>Task</ExternalLink> : null}
        </span>
      </div>
      {open ? <SignalDetails id={s.id} /> : null}
    </div>
  );
}

/** Every email the agent has sorted, with its scores and what it did, newest first. */
export function SignalsView() {
  const [range, setRange] = useState<SignalsRange>("today");
  const [priority, setPriority] = useState<SignalPriority | null>(null);
  const q = useSignals({ range, ...(priority ? { priority } : {}) });
  const items = flatten(q.data, "items");
  const counts = q.data?.pages[0]?.data.counts ?? {};
  // the agent ranks tasks, not emails: an email that became a task shows that task's final priority
  const priorities = usePriorities();
  const accountOf = useAccountOf();
  const byTask = new Map((priorities.data?.data.tasks ?? []).map((t) => [t.id, t]));

  return (
    <PageFrame title="Signals">
      <div className="pd-col pd-signals">
        <div className="pd-row">
          <SegmentedControl
            size="sm"
            label="Range"
            options={RANGES}
            value={range}
            onChange={(id) => {
              setRange(id as SignalsRange);
              setPriority(null);
            }}
          />
        </div>
        <div className="pd-row" role="group" aria-label="Filter by outcome">
          <Chip selected={priority === null} count={counts.total} onClick={() => setPriority(null)}>
            All
          </Chip>
          {PRIORITY_ORDER.filter((p) => (counts[p] ?? 0) > 0).map((p) => (
            <Chip
              key={p}
              selected={priority === p}
              count={counts[p]}
              onClick={() => setPriority(priority === p ? null : p)}
            >
              {PRIORITY_LABEL[p]}
            </Chip>
          ))}
        </div>

        <Section title="Emails sorted" count={q.isSuccess ? counts.total : undefined}>
          <WidgetState q={q} meta={firstMeta(q.data)} skeletonRows={4}>
            {items.length === 0 ? (
              <EmptyState
                dashed
                icon="route"
                title="Nothing sorted yet"
                description={
                  priority
                    ? "Nothing in this range has that outcome. Pick All to see everything."
                    : "The agent sorts new email as it arrives. Run it from Settings to do it now."
                }
              />
            ) : (
              <>
                <Card list scroll>
                  {items.map((s) => (
                    <SignalRow
                      key={s.id}
                      s={s}
                      agent={s.taskId ? byTask.get(s.taskId) : undefined}
                      account={accountOf?.(null, s.id)}
                    />
                  ))}
                </Card>
                <LoadMore
                  hasNextPage={q.hasNextPage}
                  isFetchingNextPage={q.isFetchingNextPage}
                  fetchNextPage={q.fetchNextPage}
                />
              </>
            )}
          </WidgetState>
        </Section>
      </div>
    </PageFrame>
  );
}
