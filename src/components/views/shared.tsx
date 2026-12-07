"use client";

import { useCallback } from "react";
import { useToast } from "@/components/shell/ToastProvider";
import { CaptureItem, Card, EmptyState, Section } from "@/components/ui";
import { isDashError } from "@/lib/dash/errors";
import { formatWhen } from "@/lib/dash/format";
import { firstMeta, flatten, useAccountOf, useIntegrationGate, useReplies } from "@/lib/dash/hooks";
import { NavLink } from "./navigation";
import { LoadMore, WidgetState } from "./WidgetState";

/** A toast for a failed write, using the server's own message when there is one. */
export function useErrorToast() {
  const toast = useToast();
  return useCallback(
    (error: unknown, fallback = "Something went wrong. Try again.") => {
      toast.show(isDashError(error) && error.code !== "AUTH" ? error.message : fallback);
    },
    [toast],
  );
}

/** Replies from Gmail and Outlook, shared by Today and Brain. Polls every 2 minutes. */
export function RepliesSection() {
  const gate = useIntegrationGate(["gmail", "outlook"]);
  const q = useReplies({ enabled: gate.enabled });
  const items = flatten(q.data, "items");
  const accountOf = useAccountOf();
  const count = q.data?.pages[0]?.data.count;
  return (
    <Section
      title="Replies"
      count={q.isSuccess ? (count ?? items.length) : undefined}
      actions={<NavLink href="/settings">Configure</NavLink>}
    >
      <WidgetState q={q} gate={gate} meta={firstMeta(q.data)}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="talk"
            title="Nothing waiting"
            description="Replies from Gmail and Outlook land here."
          />
        ) : (
          <>
            <Card list>
              {items.map((r) => (
                <CaptureItem
                  key={r.id}
                  text={r.subject}
                  via={[r.from, accountOf?.(null, r.id, r.threadId)].filter(Boolean).join(" · to ")}
                  when={formatWhen(r.receivedAt)}
                  href={r.url ?? undefined}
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

export { ExternalLink, NavLink, useGoTo } from "./navigation";
