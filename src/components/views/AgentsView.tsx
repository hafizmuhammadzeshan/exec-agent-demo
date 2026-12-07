"use client";

import { useState } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { useToast } from "@/components/shell/ToastProvider";
import {
  CaptureItem,
  Card,
  EmptyState,
  HoldToConfirm,
  PortalTile,
  Section,
  SegmentedControl,
  SettingRow,
  StatGrid,
  Tag,
  type TagTone,
} from "@/components/ui";
import { usageToCsv } from "@/lib/dash/csv";
import { isDashError } from "@/lib/dash/errors";
import { currentMonth, formatUsd, formatWhen, sourceName } from "@/lib/dash/format";
import {
  firstMeta,
  flatten,
  useAgentActivity,
  useAgentIssues,
  useAgentsRuns,
  useAgentsUsage,
  useDecisions,
  useEmergencyLock,
  useIntegrations,
  useRecheckIntegrations,
  useSecurityChecks,
} from "@/lib/dash/hooks";
import { usageByModel } from "@/lib/dash/usage";
import type { AgentsPeriod, DashMeta, SecurityCheck } from "@/types/dash";
import { useErrorToast } from "./shared";
import { LoadMore, WidgetState } from "./WidgetState";

const PERIODS: { id: AgentsPeriod; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
];

const CHECK_TAG: Record<SecurityCheck["status"], { tone: TagTone; word: string }> = {
  ok: { tone: "success", word: "OK" },
  warn: { tone: "accent", word: "Check" },
  fail: { tone: "danger", word: "Failed" },
};

const number = new Intl.NumberFormat();
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const decisionTone = (d: string): TagTone =>
  /approv|accept|yes/i.test(d) ? "success" : /reject|declin|no/i.test(d) ? "danger" : "neutral";

/** Where the spend and token figures were read from (meta.source), so a zero can be explained. */
function SourceNote({ meta }: { meta?: DashMeta }) {
  const name = sourceName(meta?.source);
  if (!name) return null;
  return (
    <p className="pd-hint" data-testid="source-note">
      Source: {name}
    </p>
  );
}

function RunsAndSpend() {
  const [period, setPeriod] = useState<AgentsPeriod>("today");
  const q = useAgentsRuns(period);
  const d = q.data?.data;
  return (
    <Section
      title="Runs and spend"
      actions={
        <SegmentedControl
          size="sm"
          label="Period"
          options={PERIODS}
          value={period}
          onChange={(id) => setPeriod(id as AgentsPeriod)}
        />
      }
    >
      <WidgetState q={q} meta={q.data?.meta}>
        {d ? (
          <>
            <Card>
              <StatGrid
                items={[
                  {
                    label: "Runs",
                    value: number.format(d.totals.runs),
                    note: `${d.totals.failed} failed`,
                  },
                  { label: "Spend", value: formatUsd(d.totals.spendUsd) },
                ]}
              />
            </Card>
            {d.byAgent.length > 0 ? (
              <Card list scroll>
                {d.byAgent.map((a) => (
                  <SettingRow
                    key={a.agent}
                    title={a.agent}
                    description={`${a.runs} runs · ${a.failed} failed${a.lastRunAt ? ` · last ${formatWhen(a.lastRunAt)}` : ""}`}
                    control={<span className="pd-figure">{formatUsd(a.spendUsd)}</span>}
                  />
                ))}
              </Card>
            ) : (
              <EmptyState
                dashed
                icon="agents"
                title="No runs"
                description="Agent runs in this period appear here."
              />
            )}
            <SourceNote meta={q.data?.meta} />
          </>
        ) : null}
      </WidgetState>
    </Section>
  );
}

function Portals() {
  const q = useIntegrations();
  const recheck = useRecheckIntegrations();
  const toast = useToast();
  const errorToast = useErrorToast();
  const items = q.data?.data.items ?? [];
  return (
    <Section
      id="portals"
      title="Portals"
      count={q.isSuccess ? items.filter((p) => p.connected).length : undefined}
      hint="connected"
      actions={
        <button
          type="button"
          className="pd-link"
          disabled={recheck.isPending}
          onClick={() => recheck.mutate(undefined, { onError: (e) => errorToast(e) })}
        >
          {recheck.isPending ? "Checking…" : "Re-check"}
        </button>
      }
    >
      <WidgetState q={q} meta={q.data?.meta}>
        <div className="pd-portals">
          {items.map((p) => (
            <PortalTile
              key={p.key}
              name={p.name}
              mark={p.name.slice(0, 2)}
              detail={p.detail ?? (p.lastSyncAt ? `Synced ${formatWhen(p.lastSyncAt)}` : undefined)}
              connected={p.connected}
              onClick={() => {
                if (p.url) window.open(p.url, "_blank", "noopener,noreferrer");
                else
                  toast.show(
                    p.connected
                      ? `${p.name} is connected.`
                      : `Connect ${p.name} in your n8n workflows, then re-check.`,
                  );
              }}
            />
          ))}
        </div>
      </WidgetState>
    </Section>
  );
}

function DecisionHistory() {
  const q = useDecisions();
  const items = flatten(q.data, "items");
  return (
    <Section id="decisions" title="Decision history">
      <WidgetState q={q} meta={firstMeta(q.data)}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="agents"
            title="No decisions yet"
            description="What your EA approved or declined is logged here."
          />
        ) : (
          <>
            <Card list scroll>
              {items.map((d) => (
                <CaptureItem
                  key={d.id}
                  text={d.title}
                  via={d.via}
                  when={formatWhen(d.decidedAt)}
                  tags={[{ label: capitalise(d.decision), tone: decisionTone(d.decision) }]}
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
  );
}

function Usage() {
  const [month] = useState(() => currentMonth());
  const q = useAgentsUsage(month);
  const toast = useToast();
  const d = q.data?.data;
  const models = d ? usageByModel(d.rows) : [];

  async function copyCsv() {
    if (!d) return;
    try {
      await navigator.clipboard.writeText(usageToCsv(d.rows));
      toast.show("Copied as CSV");
    } catch {
      toast.show("Couldn't copy. Allow clipboard access and try again.");
    }
  }

  return (
    <Section
      title="Usage"
      hint={month}
      actions={
        <button
          type="button"
          className="pd-link"
          disabled={!d || d.rows.length === 0}
          onClick={copyCsv}
        >
          Copy as CSV
        </button>
      }
    >
      <WidgetState q={q} meta={q.data?.meta}>
        {d && d.rows.length === 0 && d.totals.inputTokens + d.totals.outputTokens === 0 ? (
          <>
            <EmptyState
              dashed
              icon="agents"
              title="No model usage logged"
              description={`No model calls are recorded for ${month}. Token counts and cost appear here as your agents run.`}
            />
            <SourceNote meta={q.data?.meta} />
          </>
        ) : d ? (
          <>
            <Card>
              <StatGrid
                items={[
                  { label: "Input tokens", value: number.format(d.totals.inputTokens) },
                  { label: "Output tokens", value: number.format(d.totals.outputTokens) },
                  { label: "Cost", value: formatUsd(d.totals.costUsd), note: "this month" },
                ]}
              />
            </Card>
            {models.length > 0 ? (
              <Card list scroll>
                {models.map((m) => (
                  <SettingRow
                    key={m.model}
                    title={m.model}
                    description={`${number.format(m.inputTokens)} in · ${number.format(m.outputTokens)} out`}
                    control={<span className="pd-figure">{formatUsd(m.costUsd)}</span>}
                  />
                ))}
              </Card>
            ) : null}
            <SourceNote meta={q.data?.meta} />
          </>
        ) : null}
      </WidgetState>
    </Section>
  );
}

function Issues() {
  const q = useAgentIssues("open");
  const items = q.data?.data.items ?? [];
  // n8n itself is connected (the rest of the dashboard works); what's missing is the n8n API
  // credential that lists failed runs. Portals has no tile for it, so don't send them there.
  const runHistory =
    q.isError &&
    isDashError(q.error) &&
    q.error.code === "NOT_CONNECTED" &&
    q.error.source === "n8n"
      ? q.error
      : null;
  return (
    <Section
      title="Agent issues"
      count={q.isSuccess ? (q.data.data.count ?? items.length) : undefined}
    >
      {runHistory ? (
        <EmptyState
          dashed
          icon="plug"
          title="Failed runs aren't available yet"
          description={`${runHistory.message}. Add an n8n API key to the dashboard's n8n credential and failed runs will appear here.`}
          action="Retry"
          onAction={() => void q.refetch()}
        />
      ) : (
        <WidgetState q={q} meta={q.data?.meta}>
          {items.length === 0 ? (
            <EmptyState
              dashed
              icon="check"
              title="No issues"
              description="Failed runs and expiring tokens appear here."
            />
          ) : (
            <Card list scroll>
              {items.map((i) => (
                <CaptureItem
                  key={i.id}
                  text={i.title}
                  via={i.detail ? `${i.agent} · ${i.detail}` : i.agent}
                  when={formatWhen(i.lastSeen)}
                  tags={[
                    {
                      label: capitalise(i.severity),
                      tone: i.severity === "error" ? "danger" : "accent",
                    },
                  ]}
                  href={i.executionUrl ?? undefined}
                />
              ))}
            </Card>
          )}
        </WidgetState>
      )}
    </Section>
  );
}

function Activity() {
  const q = useAgentActivity(24);
  const items = q.data?.data.items ?? [];
  return (
    <Section title="Last 24 hours">
      <WidgetState q={q} meta={q.data?.meta}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="agents"
            title="Quiet day"
            description="Actions your EA takes appear here."
          />
        ) : (
          <Card list scroll>
            {items.map((a) => (
              <CaptureItem
                key={a.id}
                text={a.summary}
                via={`${a.agent} · ${a.action}`}
                when={formatWhen(a.at)}
                tags={a.status && a.status !== "ok" ? [a.status] : undefined}
              />
            ))}
          </Card>
        )}
      </WidgetState>
    </Section>
  );
}

function SecurityChecks() {
  const q = useSecurityChecks();
  return (
    <Section title="Security checks">
      <WidgetState q={q} meta={q.data?.meta}>
        <Card list>
          {(q.data?.data.items ?? []).map((c) => (
            <SettingRow
              key={c.key}
              title={c.label}
              description={c.detail ?? undefined}
              control={<Tag tone={CHECK_TAG[c.status].tone}>{CHECK_TAG[c.status].word}</Tag>}
            />
          ))}
        </Card>
      </WidgetState>
    </Section>
  );
}

function Emergency() {
  const lock = useEmergencyLock();
  const errorToast = useErrorToast();
  return (
    <Section title="Emergency">
      <Card tone="danger" padded>
        <p className="pd-danger-text">
          Signs the dashboard out and pauses every agent. Your connections stay as they are. To open
          it again you&apos;ll need the unlock password, then resume the agents.
        </p>
        <HoldToConfirm onConfirm={() => lock.mutate(undefined, { onError: (e) => errorToast(e) })}>
          Hold to lock everything
        </HoldToConfirm>
      </Card>
    </Section>
  );
}

export function AgentsView() {
  return (
    <PageFrame title="Agents" onSlicers={null}>
      <div className="pd-grid3">
        <div className="pd-col">
          <RunsAndSpend />
          <Portals />
          <DecisionHistory />
          <Usage />
        </div>
        <div className="pd-col">
          <Issues />
          <Activity />
        </div>
        <div className="pd-col">
          <SecurityChecks />
          <Emergency />
        </div>
      </div>
    </PageFrame>
  );
}
