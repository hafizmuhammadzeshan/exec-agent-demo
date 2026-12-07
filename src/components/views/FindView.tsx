"use client";

import { useEffect, useRef, useState } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { CaptureItem, Card, EmptyState, LoadingVeil, SearchField } from "@/components/ui";
import { formatWhen, realSource, sourceName } from "@/lib/dash/format";
import { useAccountOf, useFind, useSettingsQuery } from "@/lib/dash/hooks";
import { isDashError } from "@/lib/dash/errors";
import type { FindResult } from "@/types/dash";
import { NotConnected } from "./WidgetState";

const KIND: Record<FindResult["type"], string> = {
  email: "Email",
  event: "Event",
  task: "Task",
  capture: "Note",
  memory: "Memory",
  file: "File",
};
const DEBOUNCE_MS = 400;
const MIN_CHARS = 2;

export function FindView({ initialQuery }: { initialQuery: string }) {
  const [input, setInput] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const resultLimit = useSettingsQuery().data?.data.searchResults;
  const search = useFind(q, undefined, resultLimit);
  const accountOf = useAccountOf();

  /** Debounced: only search 400ms after typing stops, and only with 2+ characters. */
  function onChange(value: string) {
    setInput(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setQ(value), DEBOUNCE_MS);
  }

  const term = q.trim();
  const tooShort = term.length < MIN_CHARS;
  const data = search.data?.data;
  const skipped = search.data?.meta.skippedSources ?? [];
  const answerIds = new Set(data?.answerSources ?? []);

  let body;
  if (tooShort) {
    body = (
      <EmptyState
        dashed
        icon="search"
        title="Search everything you've connected"
        description="Type at least two characters. Press / from any page."
      />
    );
  } else if (search.isError) {
    const e = search.error;
    body =
      isDashError(e) && e.code === "NOT_CONNECTED" ? (
        <NotConnected name={sourceName(e.source)} />
      ) : (
        <EmptyState
          dashed
          icon="plug"
          title="Search isn't responding"
          description={isDashError(e) ? e.message : "Try again in a moment."}
          action="Retry"
          onAction={() => void search.refetch()}
        />
      );
  } else if (search.isPending) {
    body = (
      <div className="pd-card pd-list pd-loading" role="status" aria-label="Searching">
        <span className="pd-skel pd-skel-row" />
        <LoadingVeil />
      </div>
    );
  } else if (!data || (data.results.length === 0 && !data.answer)) {
    body = (
      <EmptyState
        dashed
        icon="search"
        title={`No matches for “${term}”`}
        description="Try fewer words, or connect more apps in Agents."
      />
    );
  } else {
    body = (
      <>
        {data.answer ? (
          <Card padded>
            <p className="pd-answer" data-testid="find-answer">
              {data.answer}
            </p>
          </Card>
        ) : null}
        {data.results.length > 0 ? (
          <Card list scroll aria-live="polite">
            {data.results.map((r) => (
              <div
                key={r.id}
                className="pd-result"
                data-answer={answerIds.has(r.id) ? "true" : "false"}
              >
                <CaptureItem
                  text={r.title}
                  via={[
                    KIND[r.type],
                    sourceName(realSource(r.source, r.url)) ?? r.source,
                    accountOf?.(null, r.sourceId, r.id),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  when={formatWhen(r.date)}
                  tags={[
                    ...(r.focus ? [r.focus] : []),
                    ...(answerIds.has(r.id)
                      ? [{ label: "Answer source", tone: "accent" as const }]
                      : []),
                  ]}
                  href={r.url ?? undefined}
                />
                {r.snippet ? <p className="pd-snippet">{r.snippet}</p> : null}
              </div>
            ))}
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <PageFrame title="Find" onSlicers={null}>
      <div className="pd-stack" style={{ maxWidth: 720 }}>
        <SearchField
          autoFocus
          placeholder="Find anything"
          shortcut="/"
          defaultValue={initialQuery}
          onChange={(e) => onChange(e.target.value)}
        />
        {body}
        {skipped.length > 0 ? (
          <p className="pd-hint" data-testid="skipped-sources">
            Not searched, not connected yet: {skipped.map((s) => sourceName(s) ?? s).join(", ")}.
          </p>
        ) : null}
        {input !== q && input.trim().length >= MIN_CHARS ? (
          <p className="pd-hint">Searching…</p>
        ) : null}
      </div>
    </PageFrame>
  );
}
