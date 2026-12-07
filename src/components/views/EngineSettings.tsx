"use client";

import { useState, type KeyboardEvent } from "react";
import { useToast } from "@/components/shell/ToastProvider";
import { Button, Card, EmptyState, Section, SettingRow, Tag } from "@/components/ui";
import { capConflict, parseCap, type CapKey, type Caps } from "@/lib/dash/budget";
import { sourceName } from "@/lib/dash/format";
import { useEngineRun, useEngineStatus, useSetEngineBudget } from "@/lib/dash/hooks";
import { ago } from "./engine";
import { useErrorToast } from "./shared";
import { WidgetState } from "./WidgetState";

const money = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(2));

const CAPS: { key: CapKey; title: string; description: string }[] = [
  {
    key: "daily",
    title: "Daily cap",
    description:
      "Most the agent spends on model calls in a day. Past it, it falls back to fixed rules for the rest of the day.",
  },
  {
    key: "surge",
    title: "Urgent-work cap",
    description: "Extra allowed each day for important senders once the daily cap is reached.",
  },
  {
    key: "monthly",
    title: "Monthly cap",
    description: "Ceiling for the month. At 80% you're warned; at 100% model calls stop.",
  },
];

/** A money field that saves on blur or Enter, and puts the old figure back if it's not valid. */
function CapField({
  value,
  label,
  conflict,
  onCommit,
}: {
  value: number | null;
  label: string;
  conflict: (n: number) => string | null;
  onCommit: (n: number) => void;
}) {
  const toast = useToast();
  const show = (v: number | null) => (v == null ? "" : String(v));
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  // Follow the server/cache when the value changes underneath (rollback, refetch).
  if (seen !== value) {
    setSeen(value);
    setText(show(value));
  }

  function commit() {
    if (text.trim() === show(value)) return;
    const parsed = parseCap(text);
    const problem = "error" in parsed ? parsed.error : conflict(parsed.value);
    if (problem) {
      setText(show(value));
      toast.show(problem);
      return;
    }
    if ("value" in parsed) onCommit(parsed.value);
  }

  return (
    <input
      className="pd-number"
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) =>
        e.key === "Enter" && e.currentTarget.blur()
      }
    />
  );
}

/**
 * Where the agent reads from and what it has spent, from engine/status. "Run now" does one pass
 * over the inbox at once; it can take most of a minute.
 */
export function EngineSettings() {
  const status = useEngineStatus();
  const run = useEngineRun();
  const setBudget = useSetEngineBudget();
  const toast = useToast();
  const errorToast = useErrorToast();
  const d = status.data?.data;
  const noRules = d?.surveyVersion === 0;
  const caps: Caps = {
    daily: d?.budget.daily ?? null,
    surge: d?.budget.surge ?? null,
    monthly: d?.budget.monthly ?? null,
  };

  function saveCap(key: CapKey, title: string, value: number) {
    setBudget.mutate(
      { [key]: value },
      {
        onSuccess: () => toast.show(`${title} set to ${money(value)}`),
        onError: (e) =>
          errorToast(e, `Couldn't save the ${title.toLowerCase()}. It's back to what it was.`),
      },
    );
  }

  function runNow() {
    run.mutate(undefined, {
      onSuccess: ({ data }) => {
        toast.show(
          data.error
            ? `The run stopped: ${data.error}`
            : data.processed === 0
              ? "Nothing new to sort"
              : `Sorted ${data.processed} emails, ${data.tasksCreated} tasks created`,
        );
      },
      onError: (e) =>
        errorToast(e, "The run didn't finish. It may still be working; check again in a minute."),
    });
  }

  return (
    <>
      <Section
        title="Sources"
        hint="where the agent reads from"
        actions={
          <Button
            size="sm"
            onClick={runNow}
            disabled={run.isPending || d?.inProgress || noRules}
            aria-label="Run the agent now"
          >
            {run.isPending ? "Running…" : "Run now"}
          </Button>
        }
      >
        <WidgetState q={status} meta={status.data?.meta}>
          {noRules ? (
            <EmptyState
              dashed
              icon="route"
              title="The agent has no rules yet"
              description="Import the survey first. Until then nothing is read or sorted."
            />
          ) : d ? (
            <Card list>
              {d.sources.map((src) => (
                <SettingRow
                  key={src.source}
                  title={sourceName(src.source) ?? src.source}
                  description={
                    src.lastError
                      ? `Last problem: ${src.lastError}`
                      : `Last successful read ${ago(src.lastPullOkAt)}`
                  }
                  control={
                    src.stale ? (
                      <Tag tone="danger">Not updating</Tag>
                    ) : src.enabled ? (
                      <Tag tone="success">Working</Tag>
                    ) : (
                      <Tag tone="neutral">Off</Tag>
                    )
                  }
                />
              ))}
              <SettingRow
                title="Last run"
                description={`${ago(d.lastRunAt)}${d.lastError ? `. It reported: ${d.lastError}` : ""}`}
                control={
                  d.inProgress ? (
                    <Tag tone="accent">Running</Tag>
                  ) : d.backlog ? (
                    <Tag tone="accent">Catching up</Tag>
                  ) : (
                    <Tag tone="neutral">Idle</Tag>
                  )
                }
              />
            </Card>
          ) : null}
        </WidgetState>
      </Section>

      <Section title="AI budget" hint="what the agent may spend">
        <WidgetState q={status} meta={status.data?.meta}>
          {noRules ? (
            <EmptyState
              dashed
              icon="route"
              title="No budget set"
              description="The caps come from your survey."
            />
          ) : d ? (
            <>
              <Card list>
                <SettingRow
                  title="Today"
                  description={`${money(d.budget.spentToday)} of ${money(d.budget.daily)}`}
                  control={
                    d.mode === "rules_only" ? (
                      <Tag tone="danger">Rules only until midnight</Tag>
                    ) : (
                      <Tag tone="success">Within budget</Tag>
                    )
                  }
                />
                <SettingRow
                  title="Urgent work"
                  description={`${money(d.budget.surgeSpentToday)} of ${money(d.budget.surge)} extra for important senders`}
                  control={<span />}
                />
                <SettingRow
                  title="This month"
                  description={`${money(d.budget.spentMonth)} of ${money(d.budget.monthly)}`}
                  control={
                    d.budget.monthlyAlert ? (
                      <Tag tone="danger">80% used</Tag>
                    ) : (
                      <Tag tone="neutral">On track</Tag>
                    )
                  }
                />
              </Card>
              <Card list>
                {CAPS.map((c) => (
                  <SettingRow
                    key={c.key}
                    title={c.title}
                    description={c.description}
                    control={
                      <CapField
                        value={caps[c.key]}
                        label={c.title}
                        conflict={(n) => capConflict(c.key, n, caps)}
                        onCommit={(n) => saveCap(c.key, c.title, n)}
                      />
                    }
                  />
                ))}
              </Card>
              <p className="pd-hint">Spend and caps: {d.budget.unit}.</p>
            </>
          ) : null}
        </WidgetState>
      </Section>
    </>
  );
}
