"use client";

import { useEffect, useState } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { Button, Card, EmptyState, LoadingWord, Section, SettingRow, Tag } from "@/components/ui";
import { isDashError } from "@/lib/dash/errors";
import {
  useConnectWhatsApp,
  useLogoutWhatsApp,
  useWhatsAppChats,
  useWhatsAppMessages,
  useWhatsAppQr,
  useWhatsAppSession,
} from "@/lib/dash/hooks";
import type { WhatsAppChat, WhatsAppMessage, WhatsAppSession } from "@/types/dash";
import { useErrorToast } from "./shared";
import { Skeleton, WidgetState } from "./WidgetState";

/**
 * WhatsApp, read-only, on its own page. Link the phone with a QR code, then read your own chats:
 * the chat list on the left, the open conversation on the right. The EA reads incoming messages
 * (server side, through the webhook) to suggest tasks; nothing on this page, or anywhere in the
 * app, can send a WhatsApp message, so there is no composer.
 */

const when = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(
    undefined,
    sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" },
  ).format(d);
};

const preview = (m: Pick<WhatsAppMessage, "text" | "hasMedia">) =>
  m.text || (m.hasMedia ? "Media (not shown)" : "");

function QrCode() {
  const q = useWhatsAppQr(true);
  return (
    <div className="pd-qr" aria-live="polite">
      {q.data ? (
        // A data: URL from WAHA, so next/image adds nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.data.data.image} alt="WhatsApp QR code" width={264} height={264} />
      ) : q.isError ? (
        <button type="button" className="pd-link" onClick={() => void q.refetch()}>
          Couldn&apos;t load the code. Try again
        </button>
      ) : (
        <span
          className="pd-skel pd-qr-skel pd-skel-word"
          role="status"
          aria-label="Loading the QR code"
        >
          <LoadingWord />
        </span>
      )}
    </div>
  );
}

/** Not linked yet: a button to start, then the QR code. */
function LinkWhatsApp({ session }: { session: WhatsAppSession }) {
  const connect = useConnectWhatsApp();
  const errorToast = useErrorToast();
  const { status } = session;
  const idle = status === "MISSING" || status === "STOPPED";
  const start = () => connect.mutate(undefined, { onError: (e) => errorToast(e) });

  let body;
  if (status === "SCAN_QR_CODE") {
    body = (
      <Card padded>
        <div className="pd-connect">
          <QrCode />
          <div className="pd-stack">
            <p className="pd-display-card">Scan to link WhatsApp</p>
            <ol className="pd-steps">
              <li>Open WhatsApp on your phone.</li>
              <li>Go to Settings, then Linked devices.</li>
              <li>Tap Link a device and point your phone at this code.</li>
            </ol>
            <p className="pd-hint">
              The code refreshes on its own. Your EA only reads: nothing is ever sent from WhatsApp.
            </p>
          </div>
        </div>
      </Card>
    );
  } else if (status === "FAILED") {
    body = (
      <EmptyState
        dashed
        icon="close"
        title="WhatsApp couldn't start"
        description="The WhatsApp session stopped with an error. Start it again to get a new code."
        action={connect.isPending ? "Starting…" : "Try again"}
        onAction={start}
      />
    );
  } else if (idle && !connect.isPending) {
    body = (
      <EmptyState
        dashed
        icon="talk"
        title="Link WhatsApp"
        description="Scan a QR code to let your EA read your WhatsApp messages and suggest tasks from them. It is read-only: nothing is ever sent from WhatsApp."
        action="Link WhatsApp"
        onAction={start}
      />
    );
  } else {
    body = (
      <EmptyState
        dashed
        icon="talk"
        title="Starting WhatsApp…"
        description={
          idle || status === "STARTING"
            ? "Getting a QR code to link your phone. This takes a few seconds."
            : `Waiting for WhatsApp (${status.toLowerCase().replace(/_/g, " ")}). Finish any step your phone asks for.`
        }
      />
    );
  }
  return <Section title="Your phone">{body}</Section>;
}

function Messages({ chat }: { chat: WhatsAppChat }) {
  const q = useWhatsAppMessages(chat.id);
  const items = q.data?.data.items ?? [];
  return (
    <Section title={chat.name} remember={false} actions={<Tag>Read-only</Tag>}>
      <WidgetState q={q} skeletonRows={3}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="talk"
            title="No messages yet"
            description="Messages in this chat show up here as they arrive."
          />
        ) : (
          <Card padded>
            <div className="pd-wa-log" role="log" aria-label={`Messages with ${chat.name}`}>
              {items.map((m) => (
                <div key={m.id} className={m.fromMe ? "pd-msg pd-msg-mine" : "pd-msg"}>
                  <div className="pd-bubble">
                    {chat.isGroup && m.author ? (
                      <span className="pd-msg-meta">{m.author}</span>
                    ) : null}
                    {preview(m)}
                  </div>
                  <span className="pd-msg-meta">{when(m.at)}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </WidgetState>
    </Section>
  );
}

function Chats({
  selectedId,
  onOpen,
  onSync,
  syncing,
}: {
  selectedId: string | null;
  onOpen: (chat: WhatsAppChat) => void;
  onSync: () => void;
  syncing: boolean;
}) {
  const q = useWhatsAppChats(true);
  const items = q.data?.data.items ?? [];
  return (
    <Section title="Chats" count={q.isSuccess ? items.length : undefined}>
      <WidgetState q={q} skeletonRows={3}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="talk"
            title="No chats yet"
            description="Chats appear here once WhatsApp has synced or a new message arrives. If it stays empty, switch chat syncing on."
            action={syncing ? "Turning on…" : "Turn on chat syncing"}
            onAction={onSync}
          />
        ) : (
          <Card list scroll>
            {items.map((c) => (
              <button
                key={c.id}
                type="button"
                className="pd-wa-chat"
                aria-current={c.id === selectedId ? "true" : undefined}
                onClick={() => onOpen(c)}
              >
                <span className="pd-wa-chat-top">
                  <span className="pd-wa-chat-name">{c.name}</span>
                  <span className="pd-msg-meta">{when(c.lastMessage?.at ?? null)}</span>
                </span>
                <span className="pd-wa-chat-last">
                  {c.lastMessage
                    ? `${c.lastMessage.fromMe ? "You: " : ""}${preview(c.lastMessage)}`
                    : "No messages"}
                </span>
              </button>
            ))}
          </Card>
        )}
      </WidgetState>
    </Section>
  );
}

function LinkedWhatsApp({ session }: { session: WhatsAppSession }) {
  const connect = useConnectWhatsApp();
  const logout = useLogoutWhatsApp();
  const errorToast = useErrorToast();
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState<WhatsAppChat | null>(null);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  const { account, replies } = session;
  const turnOn = () => connect.mutate(undefined, { onError: (e) => errorToast(e) });
  return (
    <div className="pd-grid2">
      <div className="pd-col">
        <Section title="Account">
          <Card list>
            <SettingRow
              title={account?.name ?? "WhatsApp"}
              description={account?.phone ? `Linked · ${account.phone}` : "Linked"}
              control={
                <Button
                  size="sm"
                  variant={confirming ? "danger" : "secondary"}
                  disabled={logout.isPending}
                  onClick={() => {
                    if (!confirming) return setConfirming(true);
                    setConfirming(false);
                    setOpen(null);
                    logout.mutate(undefined, { onError: (e) => errorToast(e) });
                  }}
                >
                  {logout.isPending ? "Unlinking…" : confirming ? "Confirm unlink" : "Unlink"}
                </Button>
              }
            />
            <SettingRow
              title="Task suggestions"
              description={
                replies.enabled
                  ? "Your EA reads new messages and suggests tasks from them. It never replies."
                  : (replies.reason ?? undefined)
              }
              control={
                replies.enabled ? (
                  <Tag tone="success">On</Tag>
                ) : replies.canEnable ? (
                  <Button size="sm" disabled={connect.isPending} onClick={turnOn}>
                    {connect.isPending ? "Turning on…" : "Turn on"}
                  </Button>
                ) : (
                  <Tag>Off</Tag>
                )
              }
            />
          </Card>
        </Section>
        <Chats
          selectedId={open?.id ?? null}
          onOpen={setOpen}
          syncing={connect.isPending}
          onSync={turnOn}
        />
      </div>
      <div className="pd-col">
        {open ? (
          <Messages chat={open} />
        ) : (
          <Section title="Messages">
            <EmptyState
              dashed
              icon="talk"
              title="Pick a chat"
              description="Choose a chat on the left to read it. This is read-only: nothing you see here can be answered from the dashboard."
            />
          </Section>
        )}
      </div>
    </div>
  );
}

function WhatsAppBody() {
  const q = useWhatsAppSession();
  const session = q.data?.data;
  if (isDashError(q.error) && q.error.code === "NOT_CONNECTED") {
    return (
      <EmptyState
        dashed
        icon="plug"
        title="WhatsApp isn't set up"
        description="Add WAHA_BASE_URL and WAHA_API_KEY to the server's environment and restart it. Then link your phone here."
      />
    );
  }
  if (!session) {
    return (
      <WidgetState q={q}>
        <Skeleton />
      </WidgetState>
    );
  }
  return session.status === "WORKING" ? (
    <LinkedWhatsApp session={session} />
  ) : (
    <LinkWhatsApp session={session} />
  );
}

export function WhatsAppView() {
  return (
    <PageFrame title="WhatsApp" meta="In development" onSlicers={null}>
      <div data-testid="whatsapp">
        <WhatsAppBody />
      </div>
    </PageFrame>
  );
}
