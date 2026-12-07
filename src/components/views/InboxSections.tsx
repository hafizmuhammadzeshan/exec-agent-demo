"use client";

import { useState } from "react";
import { useToast } from "@/components/shell/ToastProvider";
import {
  Button,
  CaptureItem,
  Card,
  EmptyState,
  IconButton,
  Meta,
  Section,
  SegmentedControl,
  Tag,
} from "@/components/ui";
import { formatWhen, mailboxOf } from "@/lib/dash/format";
import {
  useAccountOf,
  useInboxAct,
  useInboxDigest,
  useInboxReplyAct,
  useInboxScan,
  useIntegrationGate,
  useIntegrations,
} from "@/lib/dash/hooks";
import type { InboxRange, InboxReply, InboxReplyDecision, InboxSuggestion } from "@/types/dash";
import { ExternalLink, useErrorToast } from "./shared";
import { WidgetState } from "./WidgetState";

const RANGES: { id: InboxRange; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "3days", label: "Last 3 days" },
];
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The mutation lives in the parent: this row unmounts as soon as the optimistic removal happens. */
function SuggestionRow({
  item,
  onDecide,
}: {
  item: InboxSuggestion;
  onDecide: (item: InboxSuggestion, decision: "approve" | "reject") => void;
}) {
  const from = item.email.url ? (
    <a
      className="pd-rowlink"
      href={item.email.url}
      target="_blank"
      rel="noreferrer"
      title={item.email.subject}
    >
      {item.email.from}
    </a>
  ) : (
    item.email.from
  );
  return (
    <div className="pd-taskrow pd-suggestion">
      <div className="pd-rowtext">
        <div className="pd-rowtitle">{item.title}</div>
        <div className="pd-rowmeta">
          {item.focus ? (
            <Tag tone={item.focus} dot>
              {capitalise(item.focus)}
            </Tag>
          ) : null}
          <Meta parts={[from, item.dueLabel]} />
        </div>
        {item.notes ? <p className="pd-suggestion-notes">{item.notes}</p> : null}
      </div>
      <div className="pd-row pd-suggestion-actions">
        <Button
          size="sm"
          aria-label={`Approve ${item.title}`}
          onClick={() => onDecide(item, "approve")}
        >
          Approve
        </Button>
        <IconButton
          icon="close"
          label={`Deny ${item.title}`}
          size="sm"
          onClick={() => onDecide(item, "reject")}
        />
      </div>
    </div>
  );
}

/**
 * A drafted reply the owner can edit in place. The text and the mutation live in the parent: this row
 * unmounts on the optimistic removal, and an edit must survive a refused save.
 */
function ReplyRow({
  item,
  body,
  onEdit,
  onDecide,
  account,
}: {
  item: InboxReply;
  body: string;
  /** The extra account it came to; the draft is saved there. */
  account?: string;
  onEdit: (id: string, body: string) => void;
  onDecide: (item: InboxReply, decision: InboxReplyDecision) => void;
}) {
  return (
    <div className="pd-reply">
      <div className="pd-rowtitle">
        {item.url ? (
          <a className="pd-rowlink" href={item.url} target="_blank" rel="noreferrer">
            {item.subject}
          </a>
        ) : (
          item.subject
        )}
      </div>
      <div className="pd-rowmeta">
        {item.focus ? (
          <Tag tone={item.focus} dot>
            {capitalise(item.focus)}
          </Tag>
        ) : null}
        <Meta parts={[item.from, account ? `to ${account}` : null, formatWhen(item.receivedAt)]} />
      </div>
      <p className="pd-suggestion-notes">{item.ask}</p>
      <div className="pd-composer">
        <textarea
          rows={5}
          aria-label={`Reply to ${item.from}`}
          value={body}
          onChange={(e) => onEdit(item.id, e.target.value)}
        />
        <div className="pd-composer-bar">
          <span className="pd-hintline">{body === item.draft ? "EA draft" : "Edited"}</span>
          <IconButton
            icon="close"
            label={`Deny reply to ${item.from}`}
            size="sm"
            onClick={() => onDecide(item, "reject")}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Reply later to ${item.from}`}
            title="Adds a task to Twenty"
            onClick={() => onDecide(item, "log")}
          >
            Reply later
          </Button>
          <Button
            size="sm"
            aria-label={`Save reply to ${item.from} as ${mailboxOf(item.url) === "Outlook" ? "an Outlook" : "a Gmail"} draft`}
            title={`Saves a draft in ${account ?? mailboxOf(item.url)}. You send it from there.`}
            disabled={!body.trim()}
            onClick={() => onDecide(item, "draft")}
          >
            Save draft
          </Button>
        </div>
      </div>
    </div>
  );
}

const REPLY_DONE: Record<Exclude<InboxReplyDecision, "draft">, string> = {
  log: "Task added to Twenty",
  reject: "Dismissed",
};

/**
 * Today's "Inbox" (n8n's summary of recent Gmail and Outlook mail, plus the important emails),
 * "Draft replies" (emails someone is waiting on, with a reply n8n drafted) and "Suggested tasks"
 * (tasks n8n found in that email). Saving a reply puts a draft in the email's own thread, in Gmail or
 * Outlook (nothing is ever sent from here); approving a task creates it in Twenty.
 */
export function InboxSections() {
  const toast = useToast();
  const errorToast = useErrorToast();
  const [range, setRange] = useState<InboxRange>("today");
  const gate = useIntegrationGate(["gmail", "outlook"]);
  const digest = useInboxDigest(range, { enabled: gate.enabled });
  const d = digest.data?.data;
  const integrations = useIntegrations().data?.data.items ?? [];
  const outlookOn = integrations.some((i) => i.key === "outlook" && i.connected);
  const gmailOn = !outlookOn || integrations.some((i) => i.key === "gmail" && i.connected);
  const mailboxes = [gmailOn ? "Gmail" : null, outlookOn ? "Outlook" : null].filter(Boolean);
  const accountOf = useAccountOf();

  const scan = useInboxScan();
  function scanNow() {
    scan.mutate(undefined, {
      onSuccess: ({ data }) =>
        toast.show(
          data.newEmails === 0
            ? "No new email"
            : [
                plural(data.newEmails, "new email"),
                plural(data.newSuggestions, "suggested task"),
                data.newReplies ? plural(data.newReplies, "draft reply", "draft replies") : null,
              ]
                .filter(Boolean)
                .join(", "),
        ),
      onError: (e) => errorToast(e),
    });
  }

  const act = useInboxAct();
  function decide(item: InboxSuggestion, decision: "approve" | "reject") {
    act.mutate(
      { id: item.id, decision },
      {
        onSuccess: () => toast.show(decision === "approve" ? "Task added to Twenty" : "Dismissed"),
        onError: (e) => errorToast(e),
      },
    );
  }

  const suggestions = d?.suggestions ?? [];

  const replies = d?.replies ?? [];
  const [edits, setEdits] = useState<Record<string, string>>({});
  const replyAct = useInboxReplyAct();
  function decideReply(item: InboxReply, decision: InboxReplyDecision) {
    const body = edits[item.id] ?? item.draft;
    replyAct.mutate(
      // "Reply later" keeps the edited text in the task, so the body goes along for log too.
      { id: item.id, decision, ...(decision === "reject" ? {} : { body }) },
      {
        onSuccess: () =>
          toast.show(
            decision === "draft" ? `Draft saved in ${mailboxOf(item.url)}` : REPLY_DONE[decision],
          ),
        onError: (e) => errorToast(e),
      },
    );
  }

  return (
    <>
      <Section
        title="Inbox"
        hint={`from ${mailboxes.join(" and ")}`}
        actions={
          <>
            <Button size="sm" variant="ghost" disabled={scan.isPending} onClick={scanNow}>
              {scan.isPending ? "Scanning…" : "Scan now"}
            </Button>
            {gmailOn ? (
              <ExternalLink href="https://mail.google.com">Open Gmail</ExternalLink>
            ) : null}
            {outlookOn ? (
              <ExternalLink href="https://outlook.office.com/mail/">Open Outlook</ExternalLink>
            ) : null}
          </>
        }
      >
        <WidgetState q={digest} gate={gate} skeletonRows={3} meta={digest.data?.meta}>
          {d ? (
            <div className="pd-stack">
              <Card padded>
                <div className="pd-stack">
                  <SegmentedControl
                    block
                    size="sm"
                    label="Inbox range"
                    options={RANGES}
                    value={range}
                    onChange={(id) => setRange(id as InboxRange)}
                  />
                  {d.summary ? (
                    <p className="pd-answer" data-testid="inbox-summary">
                      {d.summary}
                    </p>
                  ) : (
                    <p className="pd-hint">
                      {d.scannedAt
                        ? "No email in this window."
                        : "Your inbox hasn't been scanned yet. Scan now, or wait for the next scheduled scan."}
                    </p>
                  )}
                  {d.highlights.length > 0 ? (
                    <ul className="pd-inbox-highlights">
                      {d.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="pd-footnote">
                    <Meta
                      parts={[
                        plural(d.counts.total, "email"),
                        `${d.counts.important} important`,
                        d.scannedAt ? `Scanned ${formatWhen(d.scannedAt)}` : "Not scanned yet",
                      ]}
                    />
                  </div>
                </div>
              </Card>
              {d.important.length > 0 ? (
                <Card list scroll aria-label="Important email">
                  {d.important.map((e) => (
                    <div key={e.id}>
                      <CaptureItem
                        text={e.subject}
                        via={[e.from, accountOf?.(null, e.id, e.threadId)]
                          .filter(Boolean)
                          .join(" · to ")}
                        when={formatWhen(e.receivedAt)}
                        tags={e.focus ? [e.focus] : undefined}
                        href={e.url ?? undefined}
                      />
                      <p className="pd-snippet">{e.reason ?? e.summary}</p>
                    </div>
                  ))}
                </Card>
              ) : null}
            </div>
          ) : null}
        </WidgetState>
      </Section>

      <Section
        title="Draft replies"
        count={digest.isSuccess ? replies.length : undefined}
        hint="waiting on you"
      >
        <WidgetState q={digest} gate={gate}>
          {replies.length === 0 ? (
            <EmptyState
              dashed
              icon="talk"
              title="No replies to review"
              description="When someone is waiting on your answer, your EA drafts the reply here. Saving it puts the draft in Gmail or Outlook; you send it from there."
            />
          ) : (
            <Card list scroll>
              {replies.map((item) => (
                <ReplyRow
                  key={item.id}
                  item={item}
                  body={edits[item.id] ?? item.draft}
                  onEdit={(id, body) => setEdits((old) => ({ ...old, [id]: body }))}
                  onDecide={decideReply}
                  account={accountOf?.(null, item.id, item.threadId)}
                />
              ))}
            </Card>
          )}
        </WidgetState>
      </Section>

      <Section
        title="Suggested tasks"
        count={digest.isSuccess ? suggestions.length : undefined}
        hint="from email"
      >
        <WidgetState q={digest} gate={gate}>
          {suggestions.length === 0 ? (
            <EmptyState
              dashed
              icon="check"
              title="No suggested tasks"
              description="Tasks your EA finds in your email appear here for you to approve."
            />
          ) : (
            <Card list scroll>
              {suggestions.map((item) => (
                <SuggestionRow key={item.id} item={item} onDecide={decide} />
              ))}
            </Card>
          )}
        </WidgetState>
      </Section>
    </>
  );
}
