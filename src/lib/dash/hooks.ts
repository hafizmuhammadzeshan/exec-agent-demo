"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type {
  AgentActivityData,
  AgentIssuesData,
  AgentsPeriod,
  AgentsRunsData,
  AgentsUsageData,
  BrainLatestData,
  CardActData,
  CardActRequest,
  CardsListData,
  CardsStatus,
  DelegationsListData,
  EngineBudgetData,
  EngineBudgetRequest,
  EngineRunData,
  EngineStatusData,
  SignalDetail,
  SignalsListData,
  SignalsListRequest,
  CalendarEventsData,
  CalendarEventsRequest,
  Capture,
  CaptureRequest,
  CaptureUpdateRequest,
  CloseDayData,
  CloseDayRequest,
  DashResult,
  DecisionsData,
  DevicesData,
  DevicesRequest,
  EaRulesData,
  EaRulesSetRequest,
  EmergencyLockData,
  FilesData,
  FindData,
  FindSource,
  FocusMapData,
  FocusMapSetRequest,
  GlanceData,
  InboxActData,
  InboxActRequest,
  InboxDigestData,
  InboxRange,
  InboxReplyActData,
  InboxReplyActRequest,
  InboxScanData,
  IntegrationKey,
  MailboxAddData,
  MailboxAddRequest,
  MailboxesData,
  IntegrationsData,
  MemoryData,
  NeedsYouActData,
  NeedsYouActRequest,
  NeedsYouData,
  NeedsYouStatus,
  PrioritiesData,
  RepliesData,
  SecurityChecksData,
  SecurityResumeData,
  SecurityStatusData,
  SecurityUnlockData,
  Settings,
  Task,
  TasksCreateRequest,
  TasksGanttData,
  TasksListData,
  TasksListRequest,
  TasksUpdateRequest,
  TelegramSetupRequest,
  TelegramStatus,
  WaitingOnData,
  WhatsAppChatsData,
  WhatsAppMessagesData,
  WhatsAppQr,
  WhatsAppSession,
} from "@/types/dash";
import { accountResolver, type AccountOf } from "./accounts";
import { dashApi, viewerTimeZone, whatsappApi } from "./client";
import { useFocusValue } from "./focus";
import { dashKey, invalidateAllDash, invalidateDash } from "./keys";
import { setSecurityState } from "./lock";
import { IDLE_REFRESH, SECOND, STALE } from "./refresh";

// ── Plumbing ───────────────────────────────────────────────────────────────

interface QueryOptions {
  enabled?: boolean;
}

function useTz() {
  return useState(viewerTimeZone)[0];
}

function useDashQuery<T>(
  path: string,
  params: Record<string, unknown>,
  options: QueryOptions & {
    staleTime?: number;
    refetchInterval?: number;
    noRetry?: boolean;
    /** Called with each answer inside the fetch, before the data reaches any component. */
    onResult?: (data: T) => void;
  } = {},
) {
  const focus = useFocusValue();
  const tz = useTz();
  return useQuery({
    queryKey: dashKey(path, params, focus, tz),
    queryFn: async ({ signal }) => {
      const result = await dashApi<T>(path, { ...params, focus, tz }, { signal });
      options.onResult?.(result.data);
      return result;
    },
    staleTime: options.staleTime ?? STALE.default,
    refetchInterval: options.refetchInterval ?? false,
    enabled: options.enabled ?? true,
    ...(options.noRetry ? { retry: false } : {}),
  });
}

const PAGE_SIZE = 25;

function useDashInfinite<T>(
  path: string,
  params: Record<string, unknown>,
  options: QueryOptions & { staleTime?: number; refetchInterval?: number; limit?: number } = {},
) {
  const focus = useFocusValue();
  const tz = useTz();
  const limit = options.limit ?? PAGE_SIZE;
  return useInfiniteQuery({
    queryKey: [...dashKey(path, { ...params, limit }, focus, tz), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      dashApi<T>(path, { ...params, limit, cursor: pageParam, focus, tz }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
    staleTime: options.staleTime ?? STALE.default,
    refetchInterval: options.refetchInterval ?? false,
    enabled: options.enabled ?? true,
  });
}

type Pages<T> = InfiniteData<DashResult<T>, unknown>;

/** All items of every loaded page, in order. */
export function flatten<T, K extends keyof T>(
  data: Pages<T> | undefined,
  key: K,
): T[K] extends (infer I)[] ? I[] : never {
  const out = (data?.pages ?? []).flatMap((p) => (p.data[key] as unknown[]) ?? []);
  return out as never;
}

/** Metadata of the first page (warnings, etc.). */
export const firstMeta = <T>(data: Pages<T> | undefined) => data?.pages[0]?.meta;

const isPath = (key: QueryKey, prefix: string) =>
  key[0] === "dash" && typeof key[1] === "string" && key[1].startsWith(prefix);
const isInfiniteKey = (key: QueryKey) => key[key.length - 1] === "infinite";

/**
 * Applies `update` to every cached entry matching `match`, and returns a function that restores
 * the previous values. This is the rollback for optimistic updates.
 */
function optimistic<T>(
  qc: QueryClient,
  match: (key: QueryKey) => boolean,
  update: (old: T) => T,
): () => void {
  const snapshots = qc.getQueriesData<T>({ predicate: (q) => match(q.queryKey) });
  for (const [key, old] of snapshots) if (old !== undefined) qc.setQueryData<T>(key, update(old));
  return () => {
    for (const [key, old] of snapshots) qc.setQueryData<T>(key, old);
  };
}

function mapInfinite<T>(old: Pages<T>, fn: (data: T) => T): Pages<T> {
  return { ...old, pages: old.pages.map((p) => ({ ...p, data: fn(p.data) })) };
}

// ── Reads ──────────────────────────────────────────────────────────────────

export function useCalendarEvents(params: CalendarEventsRequest, options?: QueryOptions) {
  return useDashQuery<CalendarEventsData>(
    "calendar/events",
    { ...params },
    {
      ...options,
      staleTime: STALE.calendar,
    },
  );
}

export function useTasksList(
  params: Omit<TasksListRequest, "limit" | "cursor">,
  options?: QueryOptions & { limit?: number },
) {
  return useDashInfinite<TasksListData>(
    "tasks/list",
    { ...params },
    { ...options, staleTime: STALE.live },
  );
}

export function useTasksGantt(params: { start: string; end: string }, options?: QueryOptions) {
  return useDashQuery<TasksGanttData>(
    "tasks/gantt",
    { ...params },
    { ...options, staleTime: STALE.live },
  );
}

export function useWaitingOn(options?: QueryOptions) {
  return useDashQuery<WaitingOnData>("tasks/waiting-on", {}, { ...options, staleTime: STALE.live });
}

/** Polls every 2 minutes while the page is visible; an approve or reject refetches it at once. */
export function useNeedsYou(status: NeedsYouStatus) {
  return useDashQuery<NeedsYouData>(
    "needs-you/list",
    { status },
    {
      staleTime: STALE.live,
      refetchInterval: status === "pending" ? IDLE_REFRESH : undefined,
    },
  );
}

export function useGlance(hideSensitive: boolean | undefined, enabled = true) {
  return useDashQuery<GlanceData>(
    "glance/stats",
    hideSensitive === undefined ? {} : { hideSensitive },
    { enabled },
  );
}

/** Polls every 2 minutes. */
export function useReplies(options?: QueryOptions) {
  return useDashInfinite<RepliesData>(
    "replies/list",
    {},
    { ...options, refetchInterval: IDLE_REFRESH },
  );
}

/**
 * The inbox digest: summary, important email and suggested tasks. n8n rebuilds it every 30 minutes,
 * so this polls every 5.
 */
export function useInboxDigest(range: InboxRange, options?: QueryOptions) {
  return useDashQuery<InboxDigestData>(
    "inbox/digest",
    { range },
    { ...options, refetchInterval: 5 * 60 * SECOND },
  );
}

export function useBrainLatest(label?: string) {
  return useDashInfinite<BrainLatestData>("brain/latest", label ? { label } : {}, {
    staleTime: STALE.live,
  });
}

export function useMemoryList(q?: string) {
  return useDashInfinite<MemoryData>("memory/list", q ? { q } : {});
}

export function useFilesList(q: string | undefined, options?: QueryOptions) {
  return useDashInfinite<FilesData>("files/list", q ? { q } : {}, options);
}

export function useFind(q: string, sources?: FindSource[], resultLimit?: number) {
  const trimmed = q.trim();
  return useDashQuery<FindData>(
    "find/search",
    { q: trimmed, ...(sources ? { sources } : {}), ...(resultLimit ? { limit: resultLimit } : {}) },
    { enabled: trimmed.length >= 2 },
  );
}

/**
 * Reads LiteLLM's spend logs, which can be slow on a busy day. It waits up to 45 s (see
 * timeoutFor) and is not retried on its own: a retry would just wait that long again.
 */
export function useAgentsRuns(period: AgentsPeriod) {
  return useDashQuery<AgentsRunsData>("agents/runs", { period }, { noRetry: true });
}
export function useAgentsUsage(month: string) {
  return useDashQuery<AgentsUsageData>("agents/usage", { month }, { staleTime: STALE.usage });
}
export function useAgentIssues(status: "open" | "all") {
  return useDashQuery<AgentIssuesData>("agents/issues", { status });
}
export function useAgentActivity(hours = 24) {
  return useDashQuery<AgentActivityData>("agents/activity", { hours });
}
export function useDecisions(q?: string) {
  return useDashInfinite<DecisionsData>("decisions/list", q ? { q } : {});
}
export function useSecurityChecks() {
  return useDashQuery<SecurityChecksData>("security/checks", {});
}

/** Loaded once on app load and kept; widgets read it to show "Not connected yet" early. */
export function useIntegrations() {
  return useDashQuery<IntegrationsData>(
    "integrations/status",
    {},
    { staleTime: STALE.integrations },
  );
}

export function useSettingsQuery() {
  return useDashQuery<Settings>("settings/get", {});
}

/** The extra Google and Microsoft accounts, each asked whether it still answers. */
export function useMailboxes() {
  return useDashQuery<MailboxesData>("mailboxes/list", {}, { staleTime: STALE.integrations });
}

/** Which extra account a mail or calendar item is in; undefined while there are none. */
export function useAccountOf(): AccountOf | undefined {
  const items = useMailboxes().data?.data.items;
  return useMemo(() => accountResolver(items), [items]);
}

/**
 * Add or remove an extra account. Adding answers a sign-in link; the account joins the inbox and
 * calendar once the owner has signed in there. Everything that reads mail or calendar refetches.
 */
export function useMailboxChange() {
  const qc = useQueryClient();
  const settle = () =>
    invalidateDash(qc, "mailboxes/", "calendar/", "inbox/", "replies/", "integrations/");
  return {
    add: useMutation({
      mutationFn: (vars: MailboxAddRequest) =>
        dashApi<MailboxAddData>("mailboxes/add", { ...vars }),
      onSettled: settle,
    }),
    remove: useMutation({
      mutationFn: (key: string) =>
        dashApi<{ key: string; removed: boolean }>("mailboxes/remove", { key }),
      onSettled: settle,
    }),
  };
}
export function useEaRules() {
  return useDashQuery<EaRulesData>("ea/rules/list", {});
}
export function useDevices() {
  return useDashQuery<DevicesData>("notifications/devices", { action: "list" });
}
export function useFocusMap() {
  return useDashQuery<FocusMapData>("focus/map/get", {});
}
export function useLifeOverview() {
  return useDashQuery<unknown>("life/overview", {});
}

// ── Integration gate ───────────────────────────────────────────────────────

/**
 * Lets a widget show "Not connected yet" before its own call returns, using integrations/status.
 * `blocked` is only true once that has loaded and says so; `enabled` is what to pass to the
 * widget's query. With several keys (Gmail or Outlook) the widget is blocked only when none of
 * them is connected.
 */
export function useIntegrationGate(key: IntegrationKey | IntegrationKey[]) {
  const keys = Array.isArray(key) ? key : [key];
  const { data, isPending } = useIntegrations();
  const items = (data?.data.items ?? []).filter((i) => keys.includes(i.key));
  const blocked = items.length > 0 && items.every((i) => !i.connected);
  return {
    blocked,
    name: items[0]?.name,
    source: keys[0],
    /**
     * Whether the widget may fetch yet. It waits for integrations/status (so it can show "Not
     * connected yet" at once), then asks anyway: the status is a hint, not a veto. If n8n's status
     * check is stale or wrong, real data still shows. It goes ahead if the status call fails too.
     */
    enabled: !isPending,
  };
}

// ── Writes ─────────────────────────────────────────────────────────────────

/** Task checkbox and board drag: optimistic, rolled back on error. */
export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TasksUpdateRequest) => dashApi<Task>("tasks/update", { ...vars }),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "tasks/") });
      const rollback = optimistic<Pages<TasksListData>>(
        qc,
        (k) => isPath(k, "tasks/list") && isInfiniteKey(k),
        (old) =>
          mapInfinite(old, (d) => ({
            ...d,
            tasks: d.tasks.map((t) =>
              t.id === id ? ({ ...t, ...(patch as Partial<Task>) } as Task) : t,
            ),
          })),
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    // priorities/list too: ticking off a P1 task takes it out of "Priority 1 today" straight away
    onSettled: () => invalidateDash(qc, "tasks/", "priorities/"),
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TasksCreateRequest) => dashApi<Task>("tasks/create", { ...vars }),
    onSuccess: () => invalidateDash(qc, "tasks/"),
  });
}

/** Approve / reject: the item leaves the list immediately; restored on error. */
export function useNeedsYouAct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: NeedsYouActRequest) =>
      dashApi<NeedsYouActData>("needs-you/act", { ...vars }),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "needs-you/") });
      const rollback = optimistic<DashResult<NeedsYouData>>(
        qc,
        (k) => isPath(k, "needs-you/list") && (k[2] as { status?: string })?.status === "pending",
        (old) => ({
          ...old,
          data: {
            ...old.data,
            count: Math.max(0, old.data.count - (old.data.items.some((i) => i.id === id) ? 1 : 0)),
            items: old.data.items.filter((i) => i.id !== id),
          },
        }),
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () =>
      invalidateDash(
        qc,
        "needs-you/list",
        "decisions/list",
        "brain/latest",
        "tasks/",
        "calendar/events",
      ),
  });
}

/** "Scan now": runs the Gmail triage at once (up to a minute), then reloads the digest. */
export function useInboxScan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => dashApi<InboxScanData>("inbox/scan", {}),
    onSuccess: () => invalidateDash(qc, "inbox/"),
  });
}

/**
 * Approve (creates the task in Twenty) or deny a suggested task. It leaves every cached digest at
 * once and comes back if n8n refuses.
 */
export function useInboxAct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: InboxActRequest) => dashApi<InboxActData>("inbox/act", { ...vars }),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "inbox/digest") });
      const rollback = optimistic<DashResult<InboxDigestData>>(
        qc,
        (k) => isPath(k, "inbox/digest"),
        (old) => {
          const suggestions = old.data.suggestions.filter((x) => x.id !== id);
          return {
            ...old,
            data: {
              ...old.data,
              suggestions,
              counts: { ...old.data.counts, suggested: suggestions.length },
            },
          };
        },
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () => invalidateDash(qc, "inbox/digest", "tasks/", "decisions/list"),
  });
}

/**
 * Save a drafted reply (as edited) as a Gmail draft, log a "reply later" task in Twenty, or drop the
 * draft. Nothing is ever sent: Gmail is draft-only, and the proxy refuses `send`. It leaves
 * every cached digest at once and comes back if n8n refuses.
 */
export function useInboxReplyAct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: InboxReplyActRequest) =>
      dashApi<InboxReplyActData>("inbox/reply/act", { ...vars }),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "inbox/digest") });
      const rollback = optimistic<DashResult<InboxDigestData>>(
        qc,
        (k) => isPath(k, "inbox/digest"),
        (old) => {
          const replies = (old.data.replies ?? []).filter((x) => x.id !== id);
          return {
            ...old,
            data: { ...old.data, replies, counts: { ...old.data.counts, replies: replies.length } },
          };
        },
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () => invalidateDash(qc, "inbox/digest", "tasks/", "decisions/list"),
  });
}

export function useCloseDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: CloseDayRequest) => dashApi<CloseDayData>("journal/close-day", { ...vars }),
    onSuccess: () => invalidateDash(qc, "brain/latest"),
  });
}

/**
 * Mind dump: the new capture appears at the top of "Latest in" at once (status `pending`), then is
 * swapped for the server's item.
 */
export function useCapture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: CaptureRequest) => dashApi<Capture>("brain/capture", { ...vars }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "brain/latest") });
      const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const temp: Capture = {
        id: tempId,
        text: vars.text,
        routedTo: null,
        via: vars.via === "typed" ? "Typed" : vars.via === "voice" ? "Voice" : "Close the day",
        when: "Just now",
        createdAt: new Date().toISOString(),
        tags: [],
        status: "pending",
        focus: null,
      };
      const rollback = optimistic<Pages<BrainLatestData>>(
        qc,
        (k) => isPath(k, "brain/latest") && isInfiniteKey(k),
        (old) => ({
          ...old,
          pages: old.pages.map((p, i) =>
            i === 0 ? { ...p, data: { ...p.data, items: [temp, ...p.data.items] } } : p,
          ),
        }),
      );
      return { tempId, rollback };
    },
    onSuccess: (result, _vars, ctx) => {
      qc.setQueriesData<Pages<BrainLatestData>>(
        { predicate: (q) => isPath(q.queryKey, "brain/latest") && isInfiniteKey(q.queryKey) },
        (old) =>
          old &&
          mapInfinite(old, (d) => ({
            ...d,
            items: d.items.map((i) => (i.id === ctx?.tempId ? result.data : i)),
          })),
      );
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () => invalidateDash(qc, "brain/latest", "needs-you/list"),
  });
}

export function useUpdateCapture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: CaptureUpdateRequest) =>
      dashApi<Capture>("brain/capture/update", { ...vars }),
    onSuccess: () => invalidateDash(qc, "brain/latest"),
  });
}

export function useSetEaRules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: EaRulesSetRequest) => dashApi<EaRulesData>("ea/rules/set", { ...vars }),
    onSuccess: () => invalidateDash(qc, "ea/rules/"),
  });
}

/** Telegram's bot and linked chat. Polls every 5 s while a link code is waiting to be sent. */
export function useTelegramStatus(waiting = false) {
  return useDashQuery<TelegramStatus>(
    "telegram/setup",
    { op: "status" },
    waiting ? { refetchInterval: 5 * SECOND } : {},
  );
}

export function useTelegramSetup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: TelegramSetupRequest) =>
      dashApi<TelegramStatus>("telegram/setup", { ...vars }),
    onSuccess: () => invalidateDash(qc, "telegram/", "settings/get"),
  });
}

export function useDeviceAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: DevicesRequest) =>
      dashApi<DevicesData>("notifications/devices", { ...vars }),
    onSuccess: () => invalidateDash(qc, "notifications/", "settings/get"),
  });
}

/** Replaces all focus rules, so everything focus-aware is refetched. */
export function useSetFocusMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: FocusMapSetRequest) => dashApi<FocusMapData>("focus/map/set", { ...vars }),
    onSuccess: () => invalidateAllDash(qc),
  });
}

/** Hold-to-lock. On success the app switches straight to the locked screen. */
export function useEmergencyLock() {
  return useMutation({
    mutationFn: (reason?: string) =>
      dashApi<EmergencyLockData>("security/emergency-lock", {
        confirm: "LOCK",
        ...(reason ? { reason } : {}),
      }),
    // The lock unpublishes the agents' workflows too; the unlock response says what is still paused.
    onSuccess: () => setSecurityState({ locked: true, paused: true }),
  });
}

/**
 * Asked once on load, before the dashboard renders, so a locked or paused dashboard never calls its
 * workflows. Each answer is applied to the shared lock state as it arrives (inside the fetch, so the
 * screen is right the moment the data is). It never retries: if it fails the dashboard renders as
 * usual.
 */
export function useSecurityStatus() {
  return useDashQuery<SecurityStatusData>(
    "security/status",
    {},
    {
      noRetry: true,
      onResult: (status) =>
        setSecurityState({ locked: status.locked, paused: status.agentsPaused }),
    },
  );
}

/** The password is sent to our own server only; n8n is asked to unlock once it checks out. */
export function useUnlock() {
  return useMutation({
    mutationFn: (password: string) => dashApi<SecurityUnlockData>("security/unlock", { password }),
  });
}

/** Publishes every workflow the lock unpublished. Safe to repeat: it retries the ones that failed. */
export function useResume() {
  return useMutation({
    mutationFn: () => dashApi<SecurityResumeData>("security/resume", { confirm: "RESUME" }),
  });
}

// ── Routing engine ─────────────────────────────────────────────────────────

/** Source health, budget, run state and the Priority 1 count. Refreshes on its own. */
/** The agent's priorities for every open task, and today's Priority 1 list. */
export function usePriorities(options?: QueryOptions) {
  return useDashQuery<PrioritiesData>(
    "priorities/list",
    {},
    { ...options, staleTime: STALE.live, refetchInterval: IDLE_REFRESH },
  );
}

export function useEngineStatus(options?: QueryOptions) {
  return useDashQuery<EngineStatusData>(
    "engine/status",
    {},
    { ...options, staleTime: STALE.live, refetchInterval: IDLE_REFRESH },
  );
}

/** Every email the engine has processed, with its score and what was done. */
export function useSignals(
  params: Omit<SignalsListRequest, "limit" | "cursor">,
  options?: QueryOptions & { limit?: number },
) {
  return useDashInfinite<SignalsListData>(
    "signals/list",
    { ...params },
    { ...options, staleTime: STALE.live },
  );
}

/** One signal with the model's extracted facts and the engine's working log. */
export function useSignal(id: string | null) {
  return useDashQuery<SignalDetail>(
    "signals/get",
    { id },
    { enabled: id !== null, staleTime: STALE.live },
  );
}

/** Decisions the engine is asking for (pending), or the ones already made (decided). */
export function useCards(status: CardsStatus = "pending", options?: QueryOptions) {
  return useDashQuery<CardsListData>(
    "cards/list",
    { status, limit: 50 },
    {
      ...options,
      staleTime: STALE.live,
      refetchInterval: status === "pending" ? IDLE_REFRESH : undefined,
    },
  );
}

export function useDelegations(options?: QueryOptions) {
  return useDashQuery<DelegationsListData>(
    "delegations/list",
    { status: "open" },
    { ...options, staleTime: STALE.live },
  );
}

/**
 * Decide a card. It leaves the pending list at once and comes back if the engine refuses. The
 * decision can create a Twenty task or send an email, so everything that could change is refetched.
 */
export function useCardAct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: CardActRequest) => dashApi<CardActData>("cards/act", { ...vars }),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "cards/") });
      const rollback = optimistic<DashResult<CardsListData>>(
        qc,
        (k) => isPath(k, "cards/list") && (k[2] as { status?: string })?.status === "pending",
        (old) => {
          const card = old.data.items.find((c) => c.id === id);
          if (!card) return old;
          const byKind = { ...old.data.pending.byKind };
          const left = (byKind[card.kind] ?? 0) - 1;
          if (left > 0) byKind[card.kind] = left;
          else delete byKind[card.kind];
          return {
            ...old,
            data: {
              items: old.data.items.filter((c) => c.id !== id),
              pending: { total: Math.max(0, old.data.pending.total - 1), byKind },
            },
          };
        },
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () =>
      invalidateDash(qc, "cards/", "signals/", "engine/", "delegations/", "tasks/", "needs-you/"),
  });
}

/**
 * Set the daily, urgent-work or monthly cap. The new figure shows at once and is put back if n8n
 * refuses; the engine reads the cap on its next run.
 */
export function useSetEngineBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: EngineBudgetRequest) =>
      dashApi<EngineBudgetData>("engine/budget", { ...vars }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ predicate: (q) => isPath(q.queryKey, "engine/status") });
      const rollback = optimistic<DashResult<EngineStatusData>>(
        qc,
        (k) => isPath(k, "engine/status"),
        (old) => ({ ...old, data: { ...old.data, budget: { ...old.data.budget, ...vars } } }),
      );
      return { rollback };
    },
    onError: (_e, _v, ctx) => ctx?.rollback(),
    onSettled: () => invalidateDash(qc, "engine/"),
  });
}

/** "Run now": one pass over the inbox. It can take most of a minute. */
export function useEngineRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => dashApi<EngineRunData>("engine/run", {}),
    onSettled: () => invalidateDash(qc, "engine/", "signals/", "cards/", "delegations/", "tasks/"),
  });
}

/** Manual "Re-check" on the portals: the only caller that sends refresh:true. */
export function useRecheckIntegrations() {
  const qc = useQueryClient();
  const focus = useFocusValue();
  const tz = useTz();
  return useMutation({
    mutationFn: () => dashApi<IntegrationsData>("integrations/status", { refresh: true }),
    onSuccess: (result) => qc.setQueryData(dashKey("integrations/status", {}, focus, tz), result),
  });
}

// ── WhatsApp (WAHA, read-only) ─────────────────────────────────────────────

const WHATSAPP_SESSION_KEY = ["whatsapp", "session"] as const;

/**
 * The WhatsApp session. Polls every 3 s while it's starting or waiting for the QR scan (so the chats
 * appear as soon as the phone links), every 30 s otherwise, and not at all if WAHA isn't set up.
 */
export function useWhatsAppSession() {
  return useQuery({
    queryKey: WHATSAPP_SESSION_KEY,
    queryFn: ({ signal }) => whatsappApi<WhatsAppSession>("session", {}, { signal }),
    staleTime: STALE.live,
    refetchInterval: (q) => {
      if (q.state.status === "error") return false;
      const status = q.state.data?.data.status;
      return status === "WORKING" || status === "MISSING" || status === "STOPPED"
        ? 30 * SECOND
        : 3 * SECOND;
    },
  });
}

/** The QR code to scan. WAHA rotates it about every 20 s, so this refetches every 15 s. */
export function useWhatsAppQr(enabled: boolean) {
  return useQuery({
    queryKey: ["whatsapp", "qr"],
    queryFn: ({ signal }) => whatsappApi<WhatsAppQr>("qr", {}, { signal }),
    enabled,
    staleTime: STALE.live,
    gcTime: 0,
    refetchInterval: enabled ? 15 * SECOND : false,
  });
}

function useWhatsAppAction(action: "connect" | "logout") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => whatsappApi<WhatsAppSession>(action),
    onSuccess: (result) => {
      qc.setQueryData(WHATSAPP_SESSION_KEY, result);
      void qc.invalidateQueries({ queryKey: ["whatsapp", "qr"] });
      if (action === "logout") qc.removeQueries({ queryKey: ["whatsapp", "chats"] });
    },
  });
}

/** Creates or starts the session (and points its webhook here); the QR code follows. */
export const useConnectWhatsApp = () => useWhatsAppAction("connect");
/** Unlinks the phone. */
export const useLogoutWhatsApp = () => useWhatsAppAction("logout");

/** The owner's most recent WhatsApp chats, text only. Only asked once the phone is linked. */
export function useWhatsAppChats(enabled: boolean) {
  return useQuery({
    queryKey: ["whatsapp", "chats"],
    queryFn: ({ signal }) => whatsappApi<WhatsAppChatsData>("chats", {}, { signal }),
    enabled,
    staleTime: STALE.live,
    refetchInterval: enabled ? 30 * SECOND : false,
  });
}

/** One chat's latest messages, oldest first. They also grow from the phone, so it refetches. */
export function useWhatsAppMessages(chatId: string | null) {
  return useQuery({
    queryKey: ["whatsapp", "messages", chatId],
    queryFn: ({ signal }) => whatsappApi<WhatsAppMessagesData>("messages", { chatId }, { signal }),
    enabled: chatId !== null,
    staleTime: 10 * SECOND,
    refetchInterval: chatId !== null ? 15 * SECOND : false,
  });
}
