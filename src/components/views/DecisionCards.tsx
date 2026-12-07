"use client";

import { useState } from "react";
import { useToast } from "@/components/shell/ToastProvider";
import { Button, Card, Chip, EmptyState, Section, Tag } from "@/components/ui";
import { formatWhen } from "@/lib/dash/format";
import { useCardAct, useCards, useEngineStatus } from "@/lib/dash/hooks";
import type { CardActRequest, CardReason, EngineCard } from "@/types/dash";
import { CARD_KIND_LABEL, cardSourceLabel, priorityOneCleared, PRIORITY_LABEL } from "./engine";
import { useErrorToast } from "./shared";
import { WidgetState } from "./WidgetState";

const REASONS: { id: CardReason; label: string }[] = [
  { id: "too_urgent", label: "Too urgent" },
  { id: "not_urgent", label: "Not urgent" },
  { id: "not_important", label: "Not important" },
];
/** Cards where a reason helps the engine learn (it only acts on these three). */
const LEARNS = new Set(["confirm_priority", "delegate_or_keep", "ageing_review"]);

type Decision = Omit<CardActRequest, "id">;

function DecisionCard({
  card,
  onDecide,
}: {
  card: EngineCard;
  onDecide: (card: EngineCard, decision: Decision) => void;
}) {
  const p = card.payload;
  const has = (option: string) => p.options.includes(option);
  const [reason, setReason] = useState<CardReason | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.draft ?? "");
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState("");

  const decide = (decision: string, extra: Partial<Decision> = {}) =>
    onDecide(card, { decision, ...(reason ? { reason } : {}), ...extra });

  const source = cardSourceLabel(card);
  const scores =
    typeof p.urgency === "number" && typeof p.importance === "number"
      ? `Urgency ${p.urgency}, importance ${p.importance}`
      : null;

  return (
    <div className="pd-decision" data-kind={card.kind}>
      <div className="pd-decision-head">
        <Tag tone={card.kind === "security_flag" ? "danger" : "outline"}>
          {CARD_KIND_LABEL[card.kind] ?? card.kind}
        </Tag>
        <span className="pd-hint" data-testid="decision-source">
          {[source, formatWhen(card.createdAt)].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className="pd-decision-title">{card.title}</div>
      <div className="pd-decision-preview">{card.preview}</div>
      {scores || p.reason ? (
        <div className="pd-hint">{[scores, p.reason].filter(Boolean).join(" · ")}</div>
      ) : null}
      {p.why ? <div className="pd-hint">{p.why}</div> : null}

      {card.kind === "p1_path" ? (
        <div className="pd-decision-path">
          {p.to ? (
            <div className="pd-decision-to">
              <span className="pd-hint">Draft reply to</span> <strong>{p.to}</strong>
            </div>
          ) : null}
          {p.plan?.length ? (
            <ol className="pd-decision-plan">
              {p.plan.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          ) : null}
          {editing ? (
            <textarea
              className="pd-decision-draft"
              aria-label="Reply"
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          ) : p.draft ? (
            <blockquote className="pd-decision-quote">{p.draft}</blockquote>
          ) : null}
        </div>
      ) : null}

      {has("link") && p.candidates?.length ? (
        <div className="pd-stack" style={{ gap: 6 }}>
          {p.candidates.map((c) => (
            <Button
              key={c.taskId}
              size="sm"
              onClick={() => decide("link", { taskId: c.taskId })}
              title={`${Math.round(c.confidence * 100)}% match`}
            >
              Link to “{c.title}”
            </Button>
          ))}
        </div>
      ) : null}

      {LEARNS.has(card.kind) ? (
        <div className="pd-row pd-decision-reasons" role="group" aria-label="Why (optional)">
          <span className="pd-hint">Why? (optional)</span>
          {REASONS.map((r) => (
            <Chip
              key={r.id}
              selected={reason === r.id}
              onClick={() => setReason(reason === r.id ? null : r.id)}
            >
              {r.label}
            </Chip>
          ))}
        </div>
      ) : null}

      {picking ? (
        <div className="pd-row">
          <input
            type="date"
            className="pd-number"
            aria-label="New date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!date}
            onClick={() => decide("set_date", { date })}
          >
            Set date
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="pd-row">
          {has("confirm_p1") ? (
            <Button size="sm" variant="primary" onClick={() => decide("confirm_p1")}>
              Yes, Priority 1
            </Button>
          ) : null}
          {has("not_p1") ? (
            <Button size="sm" onClick={() => decide("not_p1")}>
              Hold as Priority 2
            </Button>
          ) : null}
          {has("delegate") ? (
            <Button size="sm" variant="primary" onClick={() => decide("delegate")}>
              {p.delegateName ? `Delegate to ${p.delegateName}` : "Delegate"}
            </Button>
          ) : null}
          {has("keep") ? (
            <Button size="sm" onClick={() => decide("keep")}>
              Keep it
              {p.priorityIfKept ? ` (${PRIORITY_LABEL[p.priorityIfKept]})` : ""}
            </Button>
          ) : null}
          {has("new") ? (
            <Button size="sm" onClick={() => decide("new")}>
              New task
            </Button>
          ) : null}
          {has("approve") && !editing ? (
            <Button
              size="sm"
              variant="primary"
              title={`Saves a draft in ${cardMailbox(card)}. You send it from there.`}
              onClick={() => decide("approve")}
            >
              Save as draft
            </Button>
          ) : null}
          {has("edit") && !editing ? (
            <Button size="sm" onClick={() => setEditing(true)}>
              Edit
            </Button>
          ) : null}
          {has("edit") && editing ? (
            <>
              <Button
                size="sm"
                variant="primary"
                disabled={!draft.trim()}
                onClick={() => decide("edit", { body: draft })}
              >
                Save edited draft
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </>
          ) : null}
          {has("reject") ? (
            <Button size="sm" variant="ghost" onClick={() => decide("reject")}>
              Don’t draft
            </Button>
          ) : null}
          {has("do") ? (
            <Button size="sm" variant="primary" onClick={() => decide("do")}>
              {card.kind === "urgent_reschedule" ? "Yes, make room" : "Do it"}
            </Button>
          ) : null}
          {has("drop") ? (
            <Button size="sm" onClick={() => decide("drop")}>
              Drop it
            </Button>
          ) : null}
          {has("set_date") ? (
            <Button size="sm" onClick={() => setPicking(true)}>
              Set a date
            </Button>
          ) : null}
          {has("verified") ? (
            <Button size="sm" variant="primary" onClick={() => decide("verified")}>
              Verified by phone
            </Button>
          ) : null}
          {has("dismiss") ? (
            <Button
              size="sm"
              variant={card.kind === "notice" ? "secondary" : "ghost"}
              onClick={() => decide("dismiss")}
            >
              Dismiss
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Where a card's reply draft is saved: the mailbox its email came from. */
function cardMailbox(card: Pick<EngineCard, "source" | "signalId">): "Gmail" | "Outlook" {
  return card.source === "outlook" || card.signalId?.startsWith("outlook:") ? "Outlook" : "Gmail";
}

/** What the engine needs from you. The mutation lives here: a decided card unmounts at once. */
export function DecisionsSection() {
  const status = useEngineStatus();
  const cards = useCards("pending");
  const act = useCardAct();
  const toast = useToast();
  const errorToast = useErrorToast();

  const items = cards.data?.data.items ?? [];
  const total = cards.data?.data.pending.total ?? items.length;
  const noRules = status.data?.data.surveyVersion === 0;

  function decide(card: EngineCard, decision: Decision) {
    act.mutate(
      { id: card.id, ...decision },
      {
        onSuccess: (r) => {
          const signal = r.data.signal;
          const where =
            decision.decision === "delegate" && signal?.delegatedTo
              ? `Delegated to ${signal.delegatedTo}`
              : decision.decision === "approve" || decision.decision === "edit"
                ? `Draft saved in ${cardMailbox(card)}`
                : signal
                  ? `Now ${PRIORITY_LABEL[signal.priority].toLowerCase()}`
                  : "Done";
          toast.show(where);
        },
        onError: (e) => errorToast(e),
      },
    );
  }

  return (
    <Section
      title="Decisions"
      count={cards.isSuccess ? total : undefined}
      hint="what the agent needs from you"
    >
      <WidgetState q={cards} meta={cards.data?.meta} skeletonRows={3}>
        {status.data && priorityOneCleared(status.data.data) ? (
          <p className="pd-decision-cleared" role="status">
            Your Priority 1 tasks are cleared.
          </p>
        ) : status.data && !noRules ? (
          <p className="pd-hint">
            Priority 1: {status.data.data.priority1.ownerHeld} yours
            {status.data.data.priority1.delegatedAwaitingAcknowledgement > 0
              ? `, ${status.data.data.priority1.delegatedAwaitingAcknowledgement} waiting on someone you delegated to`
              : ""}
            .
          </p>
        ) : null}

        {noRules ? (
          <EmptyState
            dashed
            icon="route"
            title="The agent has no rules yet"
            description="Once your survey is imported it starts sorting your email and asks you here when it needs a decision."
          />
        ) : items.length === 0 ? (
          <EmptyState
            dashed
            icon="check"
            title="Nothing needs a decision"
            description="When the agent isn't sure who should handle something, it asks you here."
          />
        ) : (
          <Card list scroll>
            {items.map((card) => (
              <DecisionCard key={card.id} card={card} onDecide={decide} />
            ))}
          </Card>
        )}
      </WidgetState>
    </Section>
  );
}
