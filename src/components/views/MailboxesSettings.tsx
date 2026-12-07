"use client";

import { useState } from "react";
import { useToast } from "@/components/shell/ToastProvider";
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Section,
  SegmentedControl,
  Tag,
} from "@/components/ui";
import { useMailboxChange, useMailboxes } from "@/lib/dash/hooks";
import type { Mailbox, MailboxProvider } from "@/types/dash";
import { useErrorToast } from "./shared";
import { WidgetState } from "./WidgetState";

const PROVIDERS: { id: MailboxProvider; label: string }[] = [
  { id: "google", label: "Google" },
  { id: "microsoft", label: "Microsoft" },
];
const NAME: Record<MailboxProvider, string> = { google: "Gmail", microsoft: "Outlook" };

function what(m: Mailbox) {
  const parts = [m.mail ? "mail" : null, m.calendar ? "calendar" : null].filter(Boolean);
  return `${NAME[m.provider]} · ${parts.join(" and ")}`;
}

function MailboxRow({ m, onRemove }: { m: Mailbox; onRemove: (m: Mailbox) => void }) {
  return (
    <div className="pd-setting">
      <div className="pd-rowtext">
        <div className="pd-rowtitle">{m.email}</div>
        <div className="pd-rowmeta">
          <Tag tone={m.connected ? "success" : "accent"}>
            {m.connected ? "Connected" : "Sign in needed"}
          </Tag>
          <span className="pd-hintline">{what(m)}</span>
        </div>
        {!m.connected && m.error ? <p className="pd-hintline">{m.error}</p> : null}
      </div>
      {m.connected ? null : (
        <a className="pd-link" href={m.signInUrl} target="_blank" rel="noreferrer">
          Sign in
        </a>
      )}
      <IconButton icon="close" label={`Remove ${m.email}`} size="sm" onClick={() => onRemove(m)} />
    </div>
  );
}

/**
 * More Google and Microsoft accounts next to the main Gmail and Outlook. Adding one makes its sign-in
 * in n8n (the owner signs in there once); from then on its mail and calendar are read with the rest:
 * the inbox, the priorities, the calendar, search. Replies to its mail are drafted in that account.
 */
export function MailboxesSettings() {
  const q = useMailboxes();
  const { add, remove } = useMailboxChange();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [provider, setProvider] = useState<MailboxProvider>("google");
  const [email, setEmail] = useState("");
  const d = q.data?.data;
  const items = d?.items ?? [];
  const full = !!d && items.length >= d.max;
  const canAdd = !d || d.providers[provider];

  function submit() {
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      toast.show("Enter the account's email address.");
      return;
    }
    add.mutate(
      { provider, email: address },
      {
        onSuccess: ({ data }) => {
          setEmail("");
          toast.show(`Added ${data.email}. Sign in to it in the tab that opened.`);
          window.open(data.signInUrl, "_blank", "noopener,noreferrer");
        },
        onError: (e) => errorToast(e),
      },
    );
  }

  function drop(m: Mailbox) {
    if (!window.confirm(`Stop reading ${m.email}? Its mail and events leave the dashboard.`))
      return;
    remove.mutate(m.key, {
      onSuccess: () => toast.show(`Removed ${m.email}`),
      onError: (e) => errorToast(e),
    });
  }

  return (
    <Section
      title="More email accounts"
      count={q.isSuccess ? items.length : undefined}
      hint="Gmail and Outlook, next to your main ones"
    >
      <WidgetState q={q} meta={q.data?.meta}>
        <Card list>
          {items.length === 0 ? (
            <EmptyState
              icon="plug"
              title="Only your main accounts"
              description="Add another Google or Microsoft account and its mail and calendar join your inbox, priorities and calendar."
            />
          ) : (
            items.map((m) => <MailboxRow key={m.key} m={m} onRemove={drop} />)
          )}
          {full ? (
            <p className="pd-hintline">
              You have the most accounts this dashboard reads ({d?.max}).
            </p>
          ) : (
            <form
              className="pd-setting"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <SegmentedControl
                size="sm"
                label="Account type"
                options={PROVIDERS}
                value={provider}
                onChange={(id) => setProvider(id as MailboxProvider)}
              />
              <input
                className="pd-text"
                type="email"
                aria-label="Email address of the account to add"
                placeholder={provider === "google" ? "name@gmail.com" : "name@outlook.com"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button
                type="submit"
                size="sm"
                aria-label="Add account"
                disabled={!email.trim() || add.isPending || !canAdd}
              >
                {add.isPending ? "Adding…" : "Add"}
              </Button>
            </form>
          )}
          {!canAdd ? (
            <p className="pd-hintline">
              {NAME[provider]} accounts can be added once your main {NAME[provider]} is connected in
              n8n.
            </p>
          ) : null}
        </Card>
      </WidgetState>
    </Section>
  );
}
