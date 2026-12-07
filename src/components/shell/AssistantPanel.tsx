"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Button, Composer, IconButton } from "@/components/ui";
import { dashApi } from "@/lib/dash/client";
import { invalidateDash } from "@/lib/dash/keys";
import type {
  AssistantAction,
  AssistantAskData,
  ChangeRequest,
  ChangeRequestsData,
} from "@/types/dash";

/**
 * The EA chat: a small panel, open from any page, for talking to the owner's EA (an OpenClaw agent).
 * It answers from the live priorities and can do a few safe things, which it lists under its reply:
 * save a standing preference, re-plan within 5 minutes, or queue a change to the dashboard for the EA's
 * coder, which makes it on a branch and opens a GitHub pull request for a person to review and merge.
 * Where the owner turned it on, a small looks-only change merges itself once every check passes, and
 * shows an Undo button here. The chat agent itself has no tools. Queued requests are listed under the
 * conversation with their status, the coder's question if it has one, and the pull request link.
 *
 * There is no chat password (the owner asked for none, 14 Oct 2026): the server rate-limits the chat
 * instead (src/lib/dash/proxy.ts), and the coder only ever opens pull requests a person must merge.
 */
const SESSION_KEY = "pd-ea-chat-session";

type Turn = { from: "you" | "ea"; text: string; actions?: AssistantAction[]; error?: boolean };

function sessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

const ACTION_WORDS: Record<AssistantAction["type"], (a: AssistantAction) => string> = {
  preference: (a) => `Saved as a standing preference: “${a.text}”`,
  replan: () => "Re-planning your priorities within 5 minutes",
  change_request: (a) => `Queued for the coder: “${a.text}” — follow its progress below`,
  answer: () => "Sent your answer to the coder",
};

const REQUEST_WORDS: Record<ChangeRequest["status"], string> = {
  noted: "Noted for the team",
  queued: "Queued for the coder",
  working: "The coder is working on it",
  needs_info: "The coder has a question — answer it here",
  pushed: "Pull request opened, GitHub checks running",
  ci_passed: "Ready to review: checks passed",
  ci_failed: "Pull request opened, some GitHub checks failed",
  merged: "Live: it went live by itself after the checks passed",
  undo_requested: "Undoing it",
  undone: "Undone",
  failed: "Couldn't do it",
  done: "Done",
  cancelled: "Cancelled",
};
const REQUESTS_POLL_MS = 20_000;
/** while the coder is on something, its steps show almost live */
const REQUESTS_LIVE_MS = 5_000;
const ACTIVE: ReadonlySet<ChangeRequest["status"]> = new Set([
  "queued",
  "working",
  "undo_requested",
]);

const clock = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function AssistantPanel() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [undoing, setUndoing] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // the coder's progress on change requests, while the chat is open
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const load = () =>
      dashApi<ChangeRequestsData>("assistant/ask", { op: "requests" })
        .then((r) => {
          if (!stop) setRequests(r.data.items.filter((x) => x.id).slice(0, 4));
        })
        .catch(() => {});
    load();
    const live = requests.some((r) => ACTIVE.has(r.status));
    const timer = setInterval(load, live ? REQUESTS_LIVE_MS : REQUESTS_POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-arm only when "anything active" flips
  }, [open, turns.length, requests.some((r) => ACTIVE.has(r.status))]);
  // braces matter: newer browsers return a Promise from scrollIntoView, and an effect must return
  // nothing or a cleanup function
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy]);

  async function send(text: string) {
    setBusy(true);
    setTurns((t) => [...t, { from: "you", text }]);
    try {
      const res = await dashApi<AssistantAskData>("assistant/ask", {
        message: text,
        sessionId: sessionId(),
      });
      setTurns((t) => [...t, { from: "ea", text: res.data.reply, actions: res.data.actions }]);
      if (res.data.actions.length > 0) invalidateDash(qc, "priorities/", "ea/rules/");
    } catch (e) {
      setTurns((t) => [
        ...t,
        { from: "ea", text: e instanceof Error ? e.message : "Something went wrong", error: true },
      ]);
    } finally {
      setBusy(false);
    }
  }

  // a change that went live by itself: the coder reverts it within a minute
  async function undo(id: string) {
    setUndoing(id);
    try {
      await dashApi<ChangeRequest>("assistant/ask", { op: "undo", id });
      setRequests((rs) =>
        rs.map((r) =>
          r.id === id ? { ...r, status: "undo_requested", note: "You asked to undo it" } : r,
        ),
      );
    } catch (e) {
      setTurns((t) => [
        ...t,
        { from: "ea", text: e instanceof Error ? e.message : "Couldn't undo it", error: true },
      ]);
    } finally {
      setUndoing(null);
    }
  }

  return (
    <>
      {open ? (
        <section className="pd-ea-chat" aria-label="Chat with your EA">
          <header className="pd-ea-chat-head">
            <span className="pd-ea-chat-title">Your EA</span>
            <IconButton
              icon="close"
              label="Close the chat"
              size="sm"
              onClick={() => setOpen(false)}
            />
          </header>
          <>
            <div className="pd-ea-chat-log" aria-live="polite">
              {turns.length === 0 ? (
                <p className="pd-ea-chat-hint">
                  Ask what to do first, tell it how you work (“I don’t take calls after 3 pm”), ask
                  it to re-plan, or ask for a change to this dashboard (“make the task cards
                  bigger”) and follow it below. It can’t complete, move, delete or send anything.
                </p>
              ) : null}
              {turns.map((t, i) => (
                <div
                  key={i}
                  className="pd-ea-turn"
                  data-from={t.from}
                  data-error={t.error || undefined}
                >
                  <div className="pd-ea-bubble">{t.text}</div>
                  {t.actions?.map((a, j) => (
                    <div key={j} className="pd-ea-action">
                      {ACTION_WORDS[a.type](a)}
                    </div>
                  ))}
                </div>
              ))}
              {busy ? <div className="pd-ea-chat-hint">Your EA is thinking…</div> : null}
              {requests.length > 0 ? (
                <div className="pd-ea-requests" aria-label="Your change requests">
                  <div className="pd-ea-chat-hint">Your change requests</div>
                  {requests.map((r) => (
                    <div key={r.id} className="pd-ea-request" data-status={r.status}>
                      <div className="pd-ea-request-text">{r.text}</div>
                      <div className="pd-ea-request-status">
                        {REQUEST_WORDS[r.status] ?? r.status}
                        {r.status === "needs_info" && r.question ? `: “${r.question}”` : ""}
                        {r.url ? (
                          <>
                            {" · "}
                            <a href={r.url} target="_blank" rel="noreferrer">
                              Pull request
                            </a>
                          </>
                        ) : null}
                      </div>
                      {r.status === "merged" && r.id ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={undoing === r.id}
                          onClick={() => void undo(r.id!)}
                        >
                          Undo
                        </Button>
                      ) : null}
                      {r.note && r.status !== "needs_info" ? (
                        <div className="pd-ea-request-now" aria-live="polite">
                          {ACTIVE.has(r.status) ? "Now: " : ""}
                          {r.note}
                        </div>
                      ) : null}
                      {ACTIVE.has(r.status) && (r.history?.length ?? 0) > 1 ? (
                        <ol className="pd-ea-request-steps" aria-label="What the coder did so far">
                          {r.history!.slice(-5, -1).map((h, i) => (
                            <li key={i}>
                              <span className="pd-hint">{clock(h.at)}</span> {h.note || h.status}
                            </li>
                          ))}
                        </ol>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
              <div ref={end} />
            </div>
            <Composer
              placeholder="Message your EA…"
              label="Message your EA"
              rows={2}
              submitOnEnter
              onAttach={false}
              disabled={busy}
              // not returning the promise: like any chat, the box clears as soon as you send, and
              // the message moves into the conversation while the EA thinks
              onSubmit={(text) => {
                void send(text);
              }}
            />
          </>
        </section>
      ) : null}
      <Button className="pd-ea-chat-fab" size="sm" icon="talk" onClick={() => setOpen((o) => !o)}>
        Ask your EA
      </Button>
    </>
  );
}
