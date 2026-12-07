"use client";

import { useState, type ReactNode } from "react";
import { Button, EmptyState, LoadingVeil } from "@/components/ui";
import { isDashError } from "@/lib/dash/errors";
import { sourceName } from "@/lib/dash/format";
import type { DashMeta } from "@/types/dash";
import { useGoTo } from "./navigation";

/** What a widget needs from a TanStack query (works for plain and infinite queries). */
export interface QueryLike {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

export interface Gate {
  /** True once integrations/status says this widget's integration isn't connected. */
  blocked: boolean;
  name?: string;
}

/**
 * Skeleton rows in panel-2 at the real row height, blurred behind the loading word.
 * Never spinners inside cards.
 */
export function Skeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="pd-card pd-list pd-loading" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ padding: "var(--space-1) 0" }} aria-hidden="true">
          <span className="pd-skel pd-skel-row" />
        </div>
      ))}
      <LoadingVeil />
    </div>
  );
}

export function NotConnected({ name }: { name?: string }) {
  const go = useGoTo();
  return (
    <EmptyState
      dashed
      icon="plug"
      title="Not connected yet"
      description={`${name ?? "This source"} isn't connected. Connect it in Portals to see this here.`}
      action="Open Portals"
      onAction={() => go("/agents#portals")}
    />
  );
}

/** A subtle, never-fatal note from meta.warning / meta.warnings. */
export function MetaNote({ meta }: { meta?: DashMeta }) {
  const notes = [meta?.warning, ...(meta?.warnings ?? [])].filter(Boolean) as string[];
  if (notes.length === 0) return null;
  return (
    <p className="pd-hint" data-testid="meta-note">
      {notes.join(" · ")}
    </p>
  );
}

function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  if (isDashError(error) && error.code === "AUTH" && process.env.NODE_ENV !== "production") {
    return (
      <EmptyState
        dashed
        icon="lock"
        title="Dashboard key is wrong"
        description="n8n rejected it. Make DASHBOARD_API_KEY in .env.local match the Header Auth credential (X-Dashboard-Key) in n8n, then restart the dev server."
        action="Retry"
        onAction={retry}
      />
    );
  }
  return (
    <EmptyState
      dashed
      icon="close"
      title="Couldn't load this"
      description={
        isDashError(error) && error.code !== "AUTH" ? error.message : "Try again in a moment."
      }
      action="Retry"
      onAction={retry}
    />
  );
}

interface WidgetStateProps {
  q: QueryLike;
  /** Integration gate: skips the wait and shows Not connected straight away. */
  gate?: Gate;
  skeletonRows?: number;
  meta?: DashMeta;
  children: ReactNode;
}

/**
 * Every widget's body: loading → skeleton, NOT_CONNECTED → "Not connected yet" naming the source,
 * AUTH → dev hint, other errors → inline message with Retry, otherwise the content, eased in
 * when it replaces the skeleton.
 * LOCKED renders nothing: the lock gate takes over the whole screen.
 */
export function WidgetState({ q, gate, skeletonRows = 2, meta, children }: WidgetStateProps) {
  // Content that had to be waited for eases in; content that was already there just shows.
  const [waited, setWaited] = useState(q.isPending);
  if (q.isPending && !waited) setWaited(true);
  // The status says "not connected": show that while waiting, but let the widget's own answer win.
  if (gate?.blocked && q.isPending) return <NotConnected name={gate.name} />;
  if (q.isError) {
    const error = q.error;
    if (isDashError(error)) {
      if (error.code === "LOCKED") return null;
      if (error.code === "NOT_CONNECTED") return <NotConnected name={sourceName(error.source)} />;
    }
    return <ErrorState error={error} retry={() => void q.refetch()} />;
  }
  if (q.isPending) return <Skeleton rows={skeletonRows} />;
  return (
    <div className={waited ? "pd-reveal pd-reveal-in" : "pd-reveal"}>
      {children}
      <MetaNote meta={meta} />
    </div>
  );
}

/** "Load more" for cursor-paginated lists. Hidden once nextCursor is null. */
export function LoadMore({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}) {
  if (!hasNextPage) return null;
  return (
    <Button
      size="sm"
      variant="secondary"
      block
      disabled={isFetchingNextPage}
      onClick={() => void fetchNextPage()}
    >
      {isFetchingNextPage ? "Loading…" : "Load more"}
    </Button>
  );
}
