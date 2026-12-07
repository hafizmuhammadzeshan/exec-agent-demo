"use client";

import { useState, type FormEvent } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { useToast } from "@/components/shell/ToastProvider";
import {
  Button,
  CaptureItem,
  Card,
  Composer,
  EmptyState,
  Section,
  SearchField,
  type TagTone,
} from "@/components/ui";
import { formatWhen } from "@/lib/dash/format";
import {
  firstMeta,
  flatten,
  useBrainLatest,
  useCapture,
  useMemoryList,
  useUpdateCapture,
} from "@/lib/dash/hooks";
import type { Capture, CaptureRoute } from "@/types/dash";
import { RepliesSection, useErrorToast, useGoTo } from "./shared";
import { LoadMore, WidgetState } from "./WidgetState";

const ROUTES: CaptureRoute[] = ["Tasks", "Calendar", "Memory", "Journal", "Files", "Librarian"];

type Tag = string | { label: string; tone: TagTone };

function captureTags(c: Capture): Tag[] {
  const tags: Tag[] = [...c.tags];
  if (c.focus && !c.tags.includes(c.focus)) tags.push(c.focus);
  if (c.status === "needs_you") tags.push({ label: "Needs you", tone: "accent" });
  if (c.status === "unlabelled") tags.push("unlabelled");
  if (c.status === "pending") tags.push({ label: "Saving…", tone: "neutral" });
  return tags;
}

/** Edit tags and where a capture is filed. Changing the route re-files it. */
function CaptureEditor({ item, onClose }: { item: Capture; onClose: () => void }) {
  const update = useUpdateCapture();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [text, setText] = useState(item.text);
  const [route, setRoute] = useState<string>(item.routedTo ?? "");
  const [tags, setTags] = useState(item.tags.join(", "));

  function save(e: FormEvent) {
    e.preventDefault();
    const patch: { text?: string; routedTo?: CaptureRoute; tags?: string[] } = {};
    const nextTags = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (text.trim() && text !== item.text) patch.text = text.trim();
    if (route && route !== item.routedTo) patch.routedTo = route as CaptureRoute;
    if (nextTags.join("\n") !== item.tags.join("\n")) patch.tags = nextTags;
    if (Object.keys(patch).length === 0) return onClose();
    update.mutate(
      { id: item.id, patch },
      {
        onSuccess: () => {
          toast.show(patch.routedTo ? `Re-filed to ${patch.routedTo}` : "Saved");
          onClose();
        },
        onError: (err) => errorToast(err),
      },
    );
  }

  return (
    <form className="pd-capture pd-capture-edit" onSubmit={save} aria-label="Edit capture">
      <input
        className="pd-text"
        aria-label="Capture text"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="pd-row">
        <select
          className="pd-select"
          aria-label="Filed to"
          value={route}
          onChange={(e) => setRoute(e.target.value)}
        >
          {!item.routedTo ? <option value="">Not filed</option> : null}
          {ROUTES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <input
          className="pd-text"
          aria-label="Tags, comma separated"
          placeholder="Tags, comma separated"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <div className="pd-row">
        <Button type="submit" size="sm" disabled={update.isPending}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function LatestIn() {
  const q = useBrainLatest();
  const items = flatten(q.data, "items");
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Section title="Latest in" count={q.isSuccess ? items.length : undefined}>
      <WidgetState q={q} skeletonRows={3} meta={firstMeta(q.data)}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="brain"
            title="Nothing captured yet"
            description="Write or say something and it's routed for you."
          />
        ) : (
          <>
            <Card list scroll>
              {items.map((c) =>
                editing === c.id ? (
                  <CaptureEditor key={c.id} item={c} onClose={() => setEditing(null)} />
                ) : (
                  <CaptureItem
                    key={c.id}
                    text={c.text}
                    routedTo={c.routedTo ?? undefined}
                    via={c.via}
                    when={c.when}
                    tags={captureTags(c)}
                    onEdit={c.status === "pending" ? undefined : () => setEditing(c.id)}
                  />
                ),
              )}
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

function MemorySection() {
  const q = useMemoryList();
  const items = flatten(q.data, "items");
  const count = q.data?.pages[0]?.data.count;
  return (
    <Section title="Memory" count={q.isSuccess ? (count ?? items.length) : undefined}>
      <WidgetState q={q} meta={firstMeta(q.data)}>
        {items.length === 0 ? (
          <EmptyState
            dashed
            icon="brain"
            title="Nothing remembered yet"
            description="Preferences and facts your EA learns show up here."
          />
        ) : (
          <>
            <Card list scroll>
              {items.map((m) => (
                <CaptureItem
                  key={m.id}
                  text={m.text}
                  when={formatWhen(m.createdAt)}
                  tags={m.focus ? [m.focus] : undefined}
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

/** Dropbox isn't connected yet, so Files is shown dimmed and inert, like WhatsApp in Settings. */
function FilesSection() {
  return (
    <div className="pd-coming-soon" inert>
      <Section title="Files" hint="Coming soon">
        <EmptyState
          dashed
          icon="attach"
          title="Files are coming soon"
          description="Recent files from Dropbox will appear here once it is connected."
        />
      </Section>
    </div>
  );
}

export function BrainView() {
  const go = useGoTo();
  const capture = useCapture();
  const errorToast = useErrorToast();
  const [query, setQuery] = useState("");

  function find(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    go(q ? `/find?q=${encodeURIComponent(q)}` : "/find");
  }

  return (
    <PageFrame title="Brain">
      <div className="pd-grid3">
        <div className="pd-col">
          <Section title="Mind dump">
            <div className="pd-stack" style={{ gap: 8 }}>
              <Composer
                placeholder="Write anything…"
                hint="⌘/Ctrl Enter to capture"
                rows={3}
                onSubmit={async (text) => {
                  try {
                    await capture.mutateAsync({ text, via: "typed" });
                  } catch (e) {
                    errorToast(e);
                    throw e; // keeps the text in the box
                  }
                }}
              />
            </div>
          </Section>
          <Section title="Find">
            <form onSubmit={find}>
              <SearchField
                placeholder="Find anything"
                shortcut="/"
                onChange={(e) => setQuery(e.target.value)}
              />
            </form>
          </Section>
        </div>

        <div className="pd-col">
          <LatestIn />
          <RepliesSection />
        </div>

        <div className="pd-col">
          <MemorySection />
          <FilesSection />
        </div>
      </div>
    </PageFrame>
  );
}
