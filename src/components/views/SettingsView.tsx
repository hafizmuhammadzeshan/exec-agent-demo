"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { PageFrame } from "@/components/shell/PageFrame";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/shell/ToastProvider";
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  SegmentedControl,
  Section,
  SettingRow,
  Switch,
  useBrand,
  type SegmentOption,
} from "@/components/ui";
import {
  useDeviceAction,
  useDevices,
  useEaRules,
  useFocusMap,
  useSetEaRules,
  useSetFocusMap,
  useSettingsQuery,
  useTelegramSetup,
  useTelegramStatus,
} from "@/lib/dash/hooks";
import { useSettingsPatch } from "@/lib/dash/settings";
import type { ThemePreference } from "@/lib/theme";
import type {
  Autonomy,
  AutonomySettings,
  FocusMapRule,
  FocusMatchType,
  Focus,
  Settings,
  SettingsPatch,
  TelegramSetupRequest,
} from "@/types/dash";
import { EngineSettings } from "./EngineSettings";
import { MailboxesSettings } from "./MailboxesSettings";
import { useErrorToast } from "./shared";
import { NavLink } from "./navigation";
import { WidgetState } from "./WidgetState";

const THEMES: SegmentOption[] = [
  { id: "auto", label: "Auto" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];
const AUTONOMY: SegmentOption[] = [
  { id: "ask", label: "Ask me" },
  { id: "propose", label: "Propose" },
];
/** Bills are never actioned, so "Ask me" is the only choice. */
const ALWAYS_ASK: SegmentOption[] = [{ id: "ask", label: "Ask me" }];
const LOCK_AFTER = [5, 10, 15, 30, 60] as const;

const AUTONOMY_ROWS: {
  key: keyof AutonomySettings;
  title: string;
  description: string;
  alwaysAsk?: true;
}[] = [
  {
    key: "emailDrafts",
    title: "Email drafts",
    description: "Drafting replies in Gmail or Outlook. Nothing is ever sent for you",
  },
  {
    key: "calendarProposals",
    title: "Calendar proposals",
    description: "Moving, accepting and declining events",
  },
  { key: "filingCaptures", title: "Filing captures", description: "Where notes and files are put" },
  { key: "taskChanges", title: "Task changes", description: "Creating and closing tasks" },
  {
    key: "bills",
    title: "Bills",
    description:
      "Anything that costs money. Always asks you; bank and payroll changes are never actioned",
    alwaysAsk: true,
  },
  { key: "memoryWrites", title: "Memory writes", description: "What your EA remembers" },
];

const NUMBER_FIELDS: {
  key: "taskWindowDays" | "keepRecentFilesDays" | "searchResults";
  title: string;
  description: string;
  unit: string;
  min: number;
  max?: number;
}[] = [
  {
    key: "taskWindowDays",
    title: "Task window",
    description: "How many days ahead “Next days” looks",
    unit: "days",
    min: 1,
    max: 365,
  },
  {
    key: "keepRecentFilesDays",
    title: "Recent files",
    description: "How long files stay in Recent",
    unit: "days",
    min: 1,
  },
  {
    key: "searchResults",
    title: "Search results",
    description: "How many results Find shows",
    unit: "max",
    min: 10,
    max: 200,
  },
];

const MATCH_TYPES: { id: FocusMatchType; label: string }[] = [
  { id: "calendar_id", label: "Calendar" },
  { id: "label", label: "Label" },
  { id: "email_domain", label: "Email domain" },
  { id: "list_id", label: "List" },
];
const FOCUS_SOURCES = [
  "google_calendar",
  "gmail",
  "outlook_calendar",
  "outlook",
  "twenty",
  "dropbox",
];
const FOCI: Focus[] = ["personal", "family", "work"];

/** "Auto" is no longer offered: anything the server still holds as auto shows as Propose. */
const shownAutonomy = (a: Autonomy): Autonomy => (a === "auto" ? "propose" : a);

/** A SettingRow with the server's error for that field shown beneath it. */
function Row({
  error,
  ...props
}: {
  error?: string;
  title: string;
  description?: string;
  control: ReactNode;
}) {
  return (
    <div>
      <SettingRow {...props} />
      {error ? (
        <p className="pd-field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function NumberInput({
  value,
  label,
  min,
  max,
  onCommit,
}: {
  value: number;
  label: string;
  min: number;
  max?: number;
  onCommit: (n: number) => void;
}) {
  const toast = useToast();
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  // Follow the server/cache when the value changes underneath (rollback, refetch).
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }

  function commit() {
    const n = Number(text);
    if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
      setText(String(value));
      toast.show(`Enter a whole number${max ? ` from ${min} to ${max}` : ` of at least ${min}`}.`);
      return;
    }
    if (n !== value) onCommit(n);
  }

  return (
    <input
      className="pd-number"
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) =>
        e.key === "Enter" && e.currentTarget.blur()
      }
    />
  );
}

function EaRules() {
  const q = useEaRules();
  const set = useSetEaRules();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [draft, setDraft] = useState("");
  const items = q.data?.data.items ?? [];

  /** ea/rules/set replaces every rule, so always send the whole list. */
  function save(next: { id?: string; text: string }[], onDone?: () => void) {
    set.mutate(
      { items: next.filter((i) => i.text.trim()) },
      {
        onSuccess: () => {
          toast.show("Saved");
          onDone?.();
        },
        onError: (e) => errorToast(e),
      },
    );
  }
  const all = items.map((r) => ({ id: r.id, text: r.text }));

  return (
    <Section title="EA rules" count={q.isSuccess ? items.length : undefined}>
      <WidgetState q={q} meta={q.data?.meta}>
        <Card list>
          {items.length === 0 ? (
            <EmptyState
              icon="agents"
              title="No rules yet"
              description="Standing instructions for your EA go here."
            />
          ) : (
            items.map((r) => (
              <div key={r.id} className="pd-setting">
                <input
                  className="pd-text"
                  aria-label="Rule"
                  defaultValue={r.text}
                  onBlur={(e) => {
                    const text = e.target.value.trim();
                    if (text === r.text) return;
                    if (!text) {
                      e.target.value = r.text;
                      return;
                    }
                    save(all.map((x) => (x.id === r.id ? { ...x, text } : x)));
                  }}
                />
                <IconButton
                  icon="close"
                  label={`Remove rule: ${r.text}`}
                  size="sm"
                  onClick={() => save(all.filter((x) => x.id !== r.id))}
                />
              </div>
            ))
          )}
          <form
            className="pd-setting"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) save([...all, { text: draft.trim() }], () => setDraft(""));
            }}
          >
            <input
              className="pd-text"
              aria-label="New rule"
              placeholder="Add a rule"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button type="submit" size="sm" disabled={!draft.trim() || set.isPending}>
              Add
            </Button>
          </form>
        </Card>
      </WidgetState>
    </Section>
  );
}

function Devices() {
  const q = useDevices();
  const act = useDeviceAction();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const devices = q.data?.data.devices ?? [];

  return (
    <Card list>
      <WidgetState q={q} meta={q.data?.meta}>
        {devices.length === 0 ? (
          <EmptyState
            icon="plug"
            title="No devices"
            description="Devices that get alerts show up here."
          />
        ) : (
          devices.map((d) =>
            editing === d.id ? (
              <form
                key={d.id}
                className="pd-setting"
                onSubmit={(e) => {
                  e.preventDefault();
                  act.mutate(
                    { action: "rename", id: d.id, name: name.trim() },
                    {
                      onSuccess: () => {
                        toast.show("Saved");
                        setEditing(null);
                      },
                      onError: (err) => errorToast(err),
                    },
                  );
                }}
              >
                <input
                  className="pd-text"
                  aria-label="Device name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
                <Button type="submit" size="sm" disabled={!name.trim()}>
                  Save
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <SettingRow
                key={d.id}
                title={d.name}
                control={
                  <div className="pd-row" style={{ flexWrap: "nowrap" }}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(d.id);
                        setName(d.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        act.mutate(
                          { action: "remove", id: d.id },
                          {
                            onSuccess: () => toast.show("Removed"),
                            onError: (err) => errorToast(err),
                          },
                        )
                      }
                    >
                      Remove
                    </Button>
                  </div>
                }
              />
            ),
          )
        )}
      </WidgetState>
    </Card>
  );
}

const hhmmOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * The owner's EA on Telegram: which bot it answers on (a new token from @BotFather swaps it), which chat
 * it answers (linked by sending a 6-digit code to the bot) and whether alerts go there.
 */
function TelegramSettings({
  alerts,
  onAlerts,
}: {
  alerts: boolean;
  onAlerts: (on: boolean) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const q = useTelegramStatus(waiting);
  const setup = useTelegramSetup();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [changing, setChanging] = useState(false);
  const [token, setToken] = useState("");
  const t = q.data?.data;
  const code = t && !t.linked ? t.code : null;
  if (waiting && !code) setWaiting(false);

  function run(vars: TelegramSetupRequest, done: string, after?: () => void) {
    setup.mutate(vars, {
      onSuccess: (r) => {
        toast.show(done);
        setWaiting(!!r.data.code);
        after?.();
      },
      onError: (e) => errorToast(e),
    });
  }

  return (
    <Section title="Telegram">
      <WidgetState q={q} meta={q.data?.meta}>
        {t ? (
          <Card list>
            <SettingRow
              title="Bot"
              description={
                t.bot
                  ? `@${t.bot.username} (${t.bot.name}). Your EA answers here, by text or voice note.`
                  : "No bot yet. Make one with @BotFather on Telegram and paste its token."
              }
              control={
                <Button size="sm" onClick={() => setChanging((v) => !v)}>
                  {changing ? "Cancel" : t.bot ? "Change bot" : "Connect a bot"}
                </Button>
              }
            />
            {changing ? (
              <form
                className="pd-setting"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    { op: "connect", token: token.trim() },
                    "Bot connected. Now link your chat.",
                    () => {
                      setToken("");
                      setChanging(false);
                    },
                  );
                }}
              >
                <input
                  className="pd-text"
                  type="password"
                  autoComplete="off"
                  aria-label="Bot token from @BotFather"
                  placeholder="Bot token from @BotFather"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={!token.trim() || setup.isPending}>
                  {setup.isPending ? "Checking…" : "Connect"}
                </Button>
              </form>
            ) : null}
            <SettingRow
              title="Chat"
              description={
                t.linked
                  ? `Linked to ${t.linkedName ?? "your Telegram"}. Only this chat gets answers and alerts.`
                  : code
                    ? `Send ${code.code} to @${t.bot?.username ?? "the bot"} on Telegram before ${hhmmOf(code.expiresAt)}.`
                    : "Not linked. Link makes a code; send it to the bot from the phone that should use it."
              }
              control={
                t.linked ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={setup.isPending}
                    onClick={() => run({ op: "unlink" }, "Unlinked")}
                  >
                    Unlink
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={!t.bot || setup.isPending}
                    onClick={() => run({ op: "link" }, "Send the code to the bot")}
                  >
                    {code ? "New code" : "Link"}
                  </Button>
                )
              }
            />
            <SettingRow
              title="Alerts"
              description="Priority 1 email and the morning and evening summaries, never in quiet hours"
              control={<Switch label="Telegram alerts" checked={alerts} onChange={onAlerts} />}
            />
            <div className="pd-setting pd-steps">
              <div className="pd-rowtitle">How to set it up</div>
              <ol>
                <li>
                  On Telegram, open <b>@BotFather</b>, send <code>/newbot</code> and pick a name. It
                  replies with a token (numbers, a colon, letters).
                </li>
                <li>
                  Here, press <b>{t.bot ? "Change bot" : "Connect a bot"}</b>, paste the token and
                  press <b>Connect</b>. Skip this if the bot above is yours.
                </li>
                <li>
                  Press <b>Link</b>. Open your bot on Telegram, press <b>Start</b> and send the
                  6-digit code shown here. It works for 15 minutes.
                </li>
                <li>
                  You get &ldquo;Linked&rdquo;. Now ask anything by text or voice note: &ldquo;What
                  should I do first?&rdquo;, &ldquo;What&rsquo;s on tomorrow?&rdquo;, or tell it how
                  you like to work.
                </li>
              </ol>
              <div className="pd-setting-desc">
                Only the linked chat gets answers. Nothing is ever sent for you: emails stay drafts.
              </div>
            </div>
          </Card>
        ) : null}
      </WidgetState>
    </Section>
  );
}

function FocusMapEditor({ initial }: { initial: FocusMapRule[] }) {
  const set = useSetFocusMap();
  const toast = useToast();
  const errorToast = useErrorToast();
  const [rules, setRules] = useState<FocusMapRule[]>(initial);

  const clean = (list: FocusMapRule[]) =>
    list
      .filter((r) => r.matchValue.trim())
      .map(({ source, matchType, matchValue, focus }) => ({
        source,
        matchType,
        matchValue: matchValue.trim(),
        focus,
      }));

  /** focus/map/set replaces all rules; incomplete rows stay local until they have a value. */
  function save(next: FocusMapRule[]) {
    setRules(next);
    const complete = clean(next);
    if (JSON.stringify(complete) === JSON.stringify(clean(initial))) return; // nothing changed
    set.mutate(
      { rules: complete },
      {
        onSuccess: () => toast.show("Saved. Refreshing your views."),
        onError: (e) => errorToast(e),
      },
    );
  }
  const patchRow = (i: number, p: Partial<FocusMapRule>) =>
    rules.map((r, j) => (j === i ? { ...r, ...p } : r));

  return (
    <Card list>
      {rules.length === 0 ? (
        <EmptyState
          icon="sliders"
          title="No focus rules"
          description="Rules decide which life area a calendar, label or sender belongs to."
        />
      ) : null}
      {rules.map((r, i) => (
        <div key={r.id ?? `new-${i}`} className="pd-setting pd-focusrule">
          <select
            className="pd-select"
            aria-label="Source"
            value={r.source}
            onChange={(e) => save(patchRow(i, { source: e.target.value }))}
          >
            {FOCUS_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s.replace("_", " ")}
              </option>
            ))}
          </select>
          <select
            className="pd-select"
            aria-label="Match by"
            value={r.matchType}
            onChange={(e) => save(patchRow(i, { matchType: e.target.value as FocusMatchType }))}
          >
            {MATCH_TYPES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <input
            className="pd-text"
            aria-label="Matches"
            placeholder="Value"
            value={r.matchValue}
            onChange={(e) => setRules(patchRow(i, { matchValue: e.target.value }))}
            onBlur={() => save(rules)}
          />
          <select
            className="pd-select"
            aria-label="Life area"
            value={r.focus}
            onChange={(e) => save(patchRow(i, { focus: e.target.value as Focus }))}
          >
            {FOCI.map((f) => (
              <option key={f} value={f}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </option>
            ))}
          </select>
          <IconButton
            icon="close"
            label="Remove rule"
            size="sm"
            onClick={() => save(rules.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <div className="pd-setting">
        <Button
          size="sm"
          variant="secondary"
          icon="plus"
          onClick={() =>
            setRules([
              ...rules,
              {
                source: "google_calendar",
                matchType: "calendar_id",
                matchValue: "",
                focus: "work",
              },
            ])
          }
        >
          Add a rule
        </Button>
      </div>
    </Card>
  );
}

function FocusMap() {
  const q = useFocusMap();
  const rules = q.data?.data.rules ?? [];
  return (
    <Section title="Life areas" hint="Which calendar, label or sender belongs where">
      <WidgetState q={q} meta={q.data?.meta}>
        {/* Remounts when the server's rules change, so the editor never shows stale rows. */}
        <FocusMapEditor key={JSON.stringify(rules)} initial={rules} />
      </WidgetState>
    </Section>
  );
}

function SettingsBody({ s }: { s: Settings }) {
  const { productName } = useBrand();
  const { preference, setPreference } = useTheme();
  const toast = useToast();
  const { update, errors } = useSettingsPatch();
  const patch = (p: SettingsPatch) => update(p);

  return (
    <div className="pd-grid2">
      <div className="pd-col">
        <Section title="Appearance">
          <Card list>
            <SettingRow
              title="Theme"
              description="Auto follows your device."
              control={
                <SegmentedControl
                  size="sm"
                  label="Theme"
                  options={THEMES}
                  value={preference}
                  onChange={(id) => {
                    setPreference(id as ThemePreference);
                    toast.show("Saved");
                  }}
                />
              }
            />
            <Row
              title="Hide sensitive values"
              description="Masks money and similar figures"
              error={errors.hideSensitive}
              control={
                <Switch
                  label="Hide sensitive values"
                  checked={s.hideSensitive}
                  onChange={(on) => patch({ hideSensitive: on })}
                />
              }
            />
          </Card>
        </Section>

        <Section title="Autonomy">
          <Card list>
            {AUTONOMY_ROWS.map((row) => (
              <Row
                key={row.key}
                title={row.title}
                description={row.description}
                error={errors[`autonomy.${row.key}`]}
                control={
                  <SegmentedControl
                    size="sm"
                    label={`${row.title} autonomy`}
                    options={row.alwaysAsk ? ALWAYS_ASK : AUTONOMY}
                    value={row.alwaysAsk ? "ask" : shownAutonomy(s.autonomy[row.key])}
                    onChange={(id) => {
                      if (!row.alwaysAsk) patch({ autonomy: { [row.key]: id as Autonomy } });
                    }}
                  />
                }
              />
            ))}
          </Card>
        </Section>

        <EngineSettings />

        <MailboxesSettings />

        <Section title="WhatsApp">
          <Card list>
            <SettingRow
              title="WhatsApp"
              description="Link your phone and read your chats. Read-only: nothing is ever sent from WhatsApp."
              control={<NavLink href="/whatsapp">Open</NavLink>}
            />
          </Card>
        </Section>

        <TelegramSettings
          alerts={s.notifications.telegram !== false}
          onAlerts={(on) => patch({ notifications: { telegram: on } })}
        />

        <EaRules />
      </div>

      <div className="pd-col">
        <Section title="Security">
          <Card list>
            <Row
              title="Lock after"
              description={`How long ${productName} waits before locking`}
              error={errors["security.lockAfterMin"]}
              control={
                <SegmentedControl
                  size="sm"
                  label="Lock after, in minutes"
                  options={LOCK_AFTER.map((m) => ({ id: String(m), label: `${m} min` }))}
                  value={String(s.security.lockAfterMin)}
                  onChange={(id) => patch({ security: { lockAfterMin: Number(id) } })}
                />
              }
            />
            <Row
              title="Lock when set down"
              description="Lock as soon as the device is put down"
              error={errors["security.lockOnPutDown"]}
              control={
                <Switch
                  label="Lock when set down"
                  checked={s.security.lockOnPutDown}
                  onChange={(on) => patch({ security: { lockOnPutDown: on } })}
                />
              }
            />
          </Card>
        </Section>

        <Section title="Notifications">
          <Card list>
            <Row
              title="Quiet hours"
              description="No alerts between these times"
              error={errors["quietHours.start"] ?? errors["quietHours.end"]}
              control={
                <div className="pd-row" style={{ flexWrap: "nowrap" }}>
                  <input
                    className="pd-text pd-time"
                    type="time"
                    aria-label="Quiet hours start"
                    value={s.quietHours.start}
                    onChange={(e) => patch({ quietHours: { start: e.target.value } })}
                  />
                  <span className="pd-hint">to</span>
                  <input
                    className="pd-text pd-time"
                    type="time"
                    aria-label="Quiet hours end"
                    value={s.quietHours.end}
                    onChange={(e) => patch({ quietHours: { end: e.target.value } })}
                  />
                </div>
              }
            />
            <Row
              title="Respect quiet hours"
              description="Hold “Needs you” alerts until quiet hours end"
              error={errors["schedules.needsYou.respectQuietHours"]}
              control={
                <Switch
                  label="Respect quiet hours"
                  checked={s.schedules.needsYou.respectQuietHours}
                  onChange={(on) => patch({ schedules: { needsYou: { respectQuietHours: on } } })}
                />
              }
            />
          </Card>
        </Section>

        <Section title="Devices">
          <Devices />
        </Section>

        <Section title="Limits">
          <Card list>
            {NUMBER_FIELDS.map((f) => (
              <Row
                key={f.key}
                title={f.title}
                description={f.description}
                error={errors[f.key]}
                control={
                  <div className="pd-row" style={{ flexWrap: "nowrap" }}>
                    <NumberInput
                      label={f.title}
                      value={s[f.key]}
                      min={f.min}
                      max={f.max}
                      onCommit={(n) => patch({ [f.key]: n })}
                    />
                    <span className="pd-hint">{f.unit}</span>
                  </div>
                }
              />
            ))}
          </Card>
        </Section>

        <FocusMap />
      </div>
    </div>
  );
}

export function SettingsView() {
  const q = useSettingsQuery();
  return (
    <PageFrame title="Settings" onSlicers={null}>
      <WidgetState q={q} skeletonRows={4} meta={q.data?.meta}>
        {q.data ? <SettingsBody s={q.data.data} /> : null}
      </WidgetState>
    </PageFrame>
  );
}
