import { z } from "zod";

/**
 * The pre-work survey (Google Form) as settings.
 *
 * One schema, shared by the web app and the import script (scripts/import-survey.mjs). Keys mirror
 * the "Loads into" column of the Client Pre-work Pack (tenant.profile, scoring.tags.order, ...).
 *
 * This file imports only `zod` on purpose, so Node can run it directly (type stripping) from the
 * script without a build step. Keep it that way: no `@/` aliases, no enums, no other local imports.
 */

// ── Schema ─────────────────────────────────────────────────────────────────

export const TAGS = [
  "client_relationships",
  "money_revenue",
  "strategic_goals",
  "people_hr",
  "sales_pipeline",
  "legal_compliance",
  "internal_operations",
  "suppliers_partners",
  "reputation_brand",
  "admin",
] as const;
export type Tag = (typeof TAGS)[number];

const TAG_LABELS: Record<Tag, string> = {
  client_relationships: "client relationships",
  money_revenue: "money and revenue",
  strategic_goals: "strategic goals",
  people_hr: "people and hr",
  sales_pipeline: "sales pipeline",
  legal_compliance: "legal and compliance",
  internal_operations: "internal operations",
  suppliers_partners: "suppliers and partners",
  reputation_brand: "reputation and brand",
  admin: "admin",
};

export const STANDARD_DEPARTMENTS = [
  "sales",
  "accounts",
  "hr",
  "operations",
  "suppliers",
  "admin",
] as const;

const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be HH:MM");
const Day = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
const Setting = z.enum(["always_delegate", "prompt_me", "always_mine"]);
const Sla = z.enum(["same_hour", "same_day", "next_day", "this_week"]);
const Interrupt = z.enum([
  "urgent_tier_a_client",
  "vip",
  "family_school_emergency",
  "payment_legal_deadline_today",
  "never",
]);
const Provider = <T extends [string, ...string[]]>(values: T) =>
  z.object({ provider: z.enum(values), other: z.string().optional() });
const Scale = z.number().int().min(1).max(7);

export const SurveySettingsSchema = z.object({
  tenant: z.object({
    profile: z.object({ business: z.string(), owner: z.string(), role: z.string() }),
    timezone: z.string(),
  }),
  sources: z.object({
    email: Provider(["google_workspace", "microsoft_365", "other"]),
    calendar: Provider(["google", "microsoft", "other"]),
    chat: z.object({ provider: z.enum(["slack", "microsoft_teams", "google_chat", "none"]) }),
    whatsapp: z.object({ enabled: z.boolean() }),
    mirror: Provider([
      "notion",
      "asana",
      "clickup",
      "trello",
      "monday",
      "none",
      "other",
    ]).optional(),
    lookback_days: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(60)]),
  }),
  context: z.object({
    crm: z.string().optional(),
    accounting: z.string().optional(),
    files: Provider(["google_drive", "onedrive_sharepoint", "dropbox", "other"]).optional(),
    other_tools: z.string().optional(),
  }),
  budget: z.object({
    estimate: z.number().nonnegative(),
    daily: z.number().nonnegative(),
    surge: z.number().nonnegative(),
    monthly: z.number().nonnegative(),
  }),
  team: z.object({
    size: z.object({
      total: z.number().int().nonnegative(),
      delegates: z.number().int().nonnegative(),
    }),
  }),
  admin: z.object({
    contact: z.object({ name: z.string().optional(), email: z.string().optional() }),
  }),
  send: z.object({
    agent_mailbox: z.enum(["yes", "no", "not_sure"]),
    identity: z.enum(["agent", "owner"]),
  }),
  scoring: z.object({
    currency: z.string().regex(/^[A-Z]{3}$/),
    tags: z.object({
      order: z.array(z.enum(TAGS)).length(10),
      custom: z.array(z.string()),
      check: z.object({
        team_or_client: z.object({
          choice: z.enum(["team", "client", "mixed"]).optional(),
          agrees: z.boolean().optional(),
        }),
        money_or_client: z.object({
          choice: z.enum(["money", "client", "mixed"]).optional(),
          agrees: z.boolean().optional(),
        }),
      }),
    }),
    goals: z.array(z.string()).min(1).max(5),
    tiers: z.object({ A: z.array(z.string()), B: z.array(z.string()) }),
    vip: z.array(z.string()),
    money_threshold: z.number().nonnegative(),
    profile: z.enum(["responsive", "strategist"]).optional(),
  }),
  personal: z.object({ senders: z.array(z.string()) }),
  urgency: z.object({
    sender_sla: z.object({ tier_a: Sla, clients: Sla, team: Sla, everyone: Sla }).optional(),
    unknown_cap: z.enum(["raised", "kept"]).optional(),
  }),
  departments: z.object({
    setting: z.record(z.string(), Setting),
    delegate: z.record(z.string(), z.string()),
    backup: z.record(z.string(), z.string()),
    default: z.enum(["always_delegate", "prompt_me"]).optional(),
  }),
  delegation: z.object({
    chase_before_due_hours: z.number().positive(),
    chase_after_handoff_hours: z.number().positive(),
  }),
  calendar: z.object({
    working_hours: z.object({ days: z.array(Day).min(1), start: Hhmm, end: Hhmm }),
    focus: z.object({ start: Hhmm, end: Hhmm }).optional(),
    effective_minutes: z.number().int().positive(),
    max_p1_blocks: z.number().int().positive().optional(),
    p2_protected: z.enum(["none", "60_min_3_days_a_week", "60_min_daily"]).optional(),
  }),
  preferences: z.object({ raw: z.string() }),
  digests: z.object({ times: z.array(Hhmm).min(1).max(3) }),
  interrupts: z.object({
    conditions: z.array(Interrupt),
    after_hours: z.array(Interrupt),
    profile: z.enum(["widened", "limited"]).optional(),
  }),
  metrics: z.object({
    baseline: z.object({ overwhelmed: Scale, in_control: Scale, effective: Scale }).optional(),
    pss_day0: z.array(z.number().int().min(0).max(4)).length(10).optional(),
  }),
});
export type SurveySettings = z.infer<typeof SurveySettingsSchema>;

/** The same schema as JSON Schema, for tools that are not TypeScript (n8n, the form importer). */
export function surveyJsonSchema() {
  return z.toJSONSchema(SurveySettingsSchema);
}

// ── CSV ────────────────────────────────────────────────────────────────────

/** A small RFC 4180 reader: quoted cells, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

/** CSV text → one object per response, keyed by the column header. */
export function csvToRecords(text: string): Record<string, string>[] {
  const [header, ...rest] = parseCsv(text);
  if (!header) return [];
  return rest.map((cells) => {
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h.trim()] = (cells[i] ?? "").trim();
    });
    return rec;
  });
}

// ── Import ─────────────────────────────────────────────────────────────────

export interface SurveyIssue {
  question: string;
  message: string;
}
export interface SurveyReport {
  /** Question ids that were read. */
  mapped: string[];
  /** Columns or values the import could not place. Never silently dropped. */
  unmapped: { column: string; value: string; reason: string }[];
  errors: SurveyIssue[];
  warnings: SurveyIssue[];
  /** Things to talk through at the workshop (ties, ranking vs choices, defaults applied). */
  review: string[];
}
export interface TeamMember {
  name: string;
  email: string;
  role: string;
  department: string;
  chatHandle: string;
}
export interface SurveyImport {
  settings: SurveySettings | null;
  /** Everyone the agent may delegate to (T16), for the engine's team/set. */
  team: TeamMember[];
  report: SurveyReport;
}

/**
 * The team list (T16): one person per line, "Name, email, role, department, chat handle". The cells
 * may be separated by commas, semicolons, pipes or tabs. The email can be in any position.
 */
export function parseTeam(block: string): { members: TeamMember[]; problems: string[] } {
  const members: TeamMember[] = [];
  const problems: string[] = [];
  for (const raw of block.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells = line
      .split(/\s*[|\t;,]\s*/)
      .map((c) => c.trim())
      .filter(Boolean);
    const email = cells.find((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c));
    const [name, role, department, chatHandle] = cells.filter((c) => c !== email);
    if (!name) {
      problems.push(`could not read a name in "${line}"`);
      continue;
    }
    if (!email) problems.push(`${name} has no email address`);
    members.push({
      name,
      email: email ?? "",
      role: role ?? "",
      department: department ? slug(department) : "",
      chatHandle: chatHandle ?? "",
    });
  }
  return { members, problems };
}

/** Lines like "Support: Always delegate" or "Support - Sam Support, backup Ray Fox". */
function nameValueLines(block: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const raw of block.split(/\r?\n/)) {
    const m = raw.trim().match(/^(.+?)\s*(?::|\s-\s|–|—)\s*(.+)$/);
    if (m) out.push({ name: m[1]!.trim(), value: m[2]!.trim() });
  }
  return out;
}

interface Answer {
  main: string;
  subs: { label: string; value: string }[];
  columns: string[];
}

const ID = /^\s*(?:question\s*)?([TPDCNAQ]\d{1,2})\b\s*[.:)\-–]?\s*(.*)$/is;
const IGNORED_COLUMNS = /^(timestamp|email address|email|name|score)$/i;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9@.]+/g, " ")
    .trim();
const slug = (s: string) =>
  norm(s)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

function pick<T extends string>(value: string, table: Record<T, readonly string[]>): T | undefined {
  const v = ` ${norm(value)} `;
  for (const [key, words] of Object.entries(table) as [T, readonly string[]][]) {
    if (words.some((w) => v.includes(` ${w} `))) return key;
  }
  return undefined;
}

function parseNumber(value: string): number | undefined {
  const m = value.replace(/,/g, "").match(/(-?\d+(?:\.\d+)?)\s*([km])?\b/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  const mult = m[2]?.toLowerCase() === "k" ? 1_000 : m[2]?.toLowerCase() === "m" ? 1_000_000 : 1;
  return n * mult;
}

function parseNumbers(value: string): number[] {
  return [...value.replace(/,(?=\d{3}\b)/g, "").matchAll(/-?\d+(?:\.\d+)?/g)].map((m) =>
    Number(m[0]),
  );
}

function list(value: string): string[] {
  const out = value
    .split(/\r?\n|;|,|•|•/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(out)];
}

function parseTime(text: string): { h: number; m: number; mer?: "am" | "pm" } | undefined {
  const m = text
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 24 || min > 59) return undefined;
  return { h, m: min, mer: m[3] as "am" | "pm" | undefined };
}

const fmt = (h: number, m: number) =>
  `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

function to24(t: { h: number; m: number; mer?: "am" | "pm" }, mer = t.mer): string {
  let h = t.h;
  if (mer === "pm" && h < 12) h += 12;
  if (mer === "am" && h === 12) h = 0;
  return fmt(h, t.m);
}

export function parseClock(text: string): string | undefined {
  const t = parseTime(text);
  return t ? to24(t) : undefined;
}

/** "9 to 11 am", "09:00-11:00", "9am – 5:30pm" → { start, end } in HH:MM. */
export function parseRange(text: string): { start: string; end: string } | undefined {
  const parts = text.split(/\s*(?:-|–|—|\bto\b|\buntil\b)\s*/i);
  if (parts.length !== 2) return undefined;
  const a = parseTime(parts[0]!);
  const b = parseTime(parts[1]!);
  if (!a || !b) return undefined;
  let aMer = a.mer;
  // "9 to 11 am" → 9 am; "11 to 1 pm" → 11 am; "1 to 5 pm" → 1 pm.
  if (!aMer && b.mer) aMer = b.mer === "pm" && a.h > b.h && a.h !== 12 ? "am" : b.mer;
  return { start: to24(a, aMer), end: to24(b) };
}

const DAY_NAMES: Record<string, (typeof Day.options)[number]> = {
  mon: "mon",
  tue: "tue",
  wed: "wed",
  thu: "thu",
  fri: "fri",
  sat: "sat",
  sun: "sun",
};
const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function parseDays(text: string): (typeof DAY_ORDER)[number][] {
  const t = text.toLowerCase();
  const found = new Set<(typeof DAY_ORDER)[number]>();
  const range = t.match(
    /\b(mon|tue|wed|thu|fri|sat|sun)\w*\s*(?:-|–|—|to)\s*(mon|tue|wed|thu|fri|sat|sun)\w*/,
  );
  if (range) {
    let i = DAY_ORDER.indexOf(DAY_NAMES[range[1]!]!);
    const end = DAY_ORDER.indexOf(DAY_NAMES[range[2]!]!);
    for (let n = 0; n < 7; n++, i = (i + 1) % 7) {
      found.add(DAY_ORDER[i]!);
      if (i === end) break;
    }
  }
  for (const m of t.matchAll(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*/g)) {
    found.add(DAY_NAMES[m[1]!]!);
  }
  return DAY_ORDER.filter((d) => found.has(d));
}

function parseHours(text: string): number | undefined {
  const n = parseNumber(text);
  if (n === undefined) return undefined;
  const t = text.toLowerCase();
  if (/\bday/.test(t)) return n * 24;
  if (/\bmin/.test(t)) return n / 60;
  if (/\bweek/.test(t)) return n * 24 * 7;
  return n;
}

function parseYesNo(text: string): "yes" | "no" | "not_sure" | undefined {
  const v = norm(text);
  if (/^(yes|y|true)\b/.test(v)) return "yes";
  if (/^(no|n|false)\b/.test(v)) return "no";
  if (/not sure|unsure|maybe|don t know/.test(v)) return "not_sure";
  return undefined;
}

const abOf = (text: string): "A" | "B" | undefined => {
  const m = text.trim().match(/^(?:option\s*)?([AB])\b/i);
  return m ? (m[1]!.toUpperCase() as "A" | "B") : undefined;
};

/** "Jo Smith, backup Sam Lee" · "Jo / Sam" · "Jo (backup: Sam)" → { delegate, backup }. */
export function parseDelegateBackup(text: string): { delegate: string; backup?: string } {
  const t = text.trim();
  const m = t.match(
    /^(.*?)\s*(?:[,;/|]|\(|\s-\s|\bbackup\b:?|\bthen\b)\s*(?:backup:?\s*)?(.+?)\)?$/i,
  );
  const delegate = (m?.[1] ?? t).replace(/\bbackup\b:?/i, "").trim();
  const backup = m?.[2]?.replace(/^backup:?\s*/i, "").trim();
  return backup ? { delegate, backup } : { delegate: t };
}

/** Group a response row's cells by question id, with grid/sub-field labels kept. */
function groupAnswers(row: Record<string, string>, report: SurveyReport): Map<string, Answer> {
  const map = new Map<string, Answer>();
  // Some form versions split one question over several plain columns ("T1. Business name",
  // "T1. Owner's name") instead of "T1 ... [Business name]": then the text after the id is the label.
  // Only for ids with no bracketed column at all, so a grid's extra text box (D1 "Other
  // departments ...") stays the main answer.
  const perId = new Map<string, number>();
  const bracketed = new Set<string>();
  for (const header of Object.keys(row)) {
    const m = header.match(ID);
    if (!m) continue;
    const id = m[1]!.toUpperCase();
    perId.set(id, (perId.get(id) ?? 0) + 1);
    if (/\[[^\]]+\]\s*$/.test(m[2]!)) bracketed.add(id);
  }
  for (const [header, raw] of Object.entries(row)) {
    const value = raw.trim();
    if (!value || IGNORED_COLUMNS.test(header.trim())) continue;
    const m = header.match(ID);
    if (!m) {
      report.unmapped.push({
        column: header,
        value,
        reason: "column has no question id (T1, P3, ...)",
      });
      continue;
    }
    const id = m[1]!.toUpperCase();
    const sub =
      m[2]!.match(/\[([^\]]+)\]\s*$/)?.[1]?.trim() ??
      ((perId.get(id) ?? 0) > 1 && !bracketed.has(id) ? m[2]!.trim() || undefined : undefined);
    const a = map.get(id) ?? { main: "", subs: [], columns: [] };
    if (sub) a.subs.push({ label: sub, value });
    else a.main = value;
    a.columns.push(header);
    map.set(id, a);
  }
  return map;
}

/** Reads the survey response row into validated settings, listing everything it could not map. */
export function importSurvey(row: Record<string, string>): SurveyImport {
  const report: SurveyReport = { mapped: [], unmapped: [], errors: [], warnings: [], review: [] };
  const answers = groupAnswers(row, report);
  const err = (question: string, message: string) => report.errors.push({ question, message });
  const warn = (question: string, message: string) => report.warnings.push({ question, message });
  const get = (id: string): Answer | undefined => {
    const a = answers.get(id);
    if (a) report.mapped.push(id);
    return a;
  };
  const text = (id: string, required = false): string | undefined => {
    const a = get(id);
    const v = a ? a.main || a.subs.map((s) => s.value).join(", ") : undefined;
    if (!v && required) err(id, "required answer is missing");
    return v || undefined;
  };
  const unmappedValue = (id: string, value: string, reason: string) =>
    report.unmapped.push({ column: id, value, reason });

  /** A dropdown with an "Other" option: known words map to a provider, anything else is "other". */
  function provider<T extends string>(
    id: string,
    table: Record<T, readonly string[]>,
    required = true,
    otherKey = "other",
  ) {
    const v = text(id, required);
    if (!v) return undefined;
    const key = pick(v, table);
    if (key) return { provider: key } as { provider: T; other?: string };
    const o = v.replace(/^other[:\s-]*/i, "").trim();
    return { provider: otherKey as T, ...(o ? { other: o } : {}) };
  }

  // Business and time ---------------------------------------------------------
  const t1 = get("T1");
  let profile: { business: string; owner: string; role: string } | undefined;
  if (t1) {
    const bySub = (re: RegExp) => t1.subs.find((s) => re.test(s.label))?.value;
    const parts = list(t1.main);
    const business = bySub(/business|company/i) ?? parts[0];
    const owner =
      bySub(/owner/i) ??
      t1.subs.find((s) => /name/i.test(s.label) && !/business|company/i.test(s.label))?.value ??
      parts[1];
    const role = bySub(/role|title/i) ?? parts[2];
    if (business && owner && role) profile = { business, owner, role };
    else err("T1", "needs business name, owner's name and role");
  } else err("T1", "required answer is missing");

  const t2 = get("T2");
  let timezone: string | undefined;
  let currency: string | undefined;
  if (t2) {
    const tzRaw = t2.subs.find((s) => /zone|time/i.test(s.label))?.value ?? list(t2.main)[0];
    const curRaw = t2.subs.find((s) => /currenc/i.test(s.label))?.value ?? list(t2.main)[1];
    if (tzRaw) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tzRaw });
        timezone = tzRaw;
      } catch {
        err("T2", `"${tzRaw}" is not a time zone name (use e.g. Europe/London)`);
      }
    } else err("T2", "time zone is missing");
    const cur = curRaw?.match(/\b[A-Za-z]{3}\b/)?.[0]?.toUpperCase();
    if (cur) currency = cur;
    else err("T2", `currency "${curRaw ?? ""}" is not a 3-letter code (use e.g. GBP)`);
  } else err("T2", "required answer is missing");

  // Sources --------------------------------------------------------------------
  const email = provider("T3", {
    google_workspace: ["google", "workspace", "gmail"],
    microsoft_365: ["microsoft", "365", "outlook"],
  });
  const calendar = provider("T4", { google: ["google"], microsoft: ["microsoft", "outlook"] });
  const t5 = text("T5", true);
  const chat = t5
    ? pick(t5, {
        slack: ["slack"],
        microsoft_teams: ["teams", "microsoft"],
        google_chat: ["google chat", "google"],
        none: ["none", "no"],
      })
    : undefined;
  if (t5 && !chat) err("T5", `"${t5}" is not Slack, Microsoft Teams, Google Chat or None`);
  const t6 = text("T6", true);
  const whatsapp = t6 ? parseYesNo(t6) : undefined;
  if (t6 && whatsapp !== "yes" && whatsapp !== "no") err("T6", "answer Yes or No");
  const mirror = provider(
    "T7",
    {
      notion: ["notion"],
      asana: ["asana"],
      clickup: ["clickup"],
      trello: ["trello"],
      monday: ["monday"],
      none: ["none"],
    },
    false,
  );
  const files = provider(
    "T10",
    {
      google_drive: ["google drive", "drive", "google"],
      onedrive_sharepoint: ["onedrive", "sharepoint"],
      dropbox: ["dropbox"],
    },
    false,
  );
  const t11 = text("T11", true);
  const estimate = t11 ? parseNumber(t11) : undefined;
  if (t11 && estimate === undefined) err("T11", "needs a number of emails per day");

  // Team and admin ---------------------------------------------------------------
  const t12 = get("T12");
  let size: { total: number; delegates: number } | undefined;
  if (t12) {
    const nums = t12.subs.length
      ? t12.subs.map((s) => parseNumber(s.value))
      : parseNumbers(t12.main);
    if (nums.length >= 2 && nums[0] !== undefined && nums[1] !== undefined) {
      size = { total: Math.round(nums[0]), delegates: Math.round(nums[1]) };
      if (size.delegates > size.total) warn("T12", "more delegates than team members");
    } else err("T12", "needs two numbers: team size, and how many receive delegated tasks");
  } else err("T12", "required answer is missing");
  const t13 = text("T13");
  const adminEmail = t13?.match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/)?.[0];
  const adminName = t13
    ?.replace(adminEmail ?? "", "")
    .replace(/[<>(),;:-]+/g, " ")
    .trim();
  if (t13 && !adminEmail) warn("T13", "no email address found for the workspace admin");
  const t14 = text("T14", true);
  const agentMailbox = t14 ? parseYesNo(t14) : undefined;
  if (t14 && !agentMailbox) err("T14", "answer Yes, No or Not sure");
  const otherTools = text("T15");
  const crm = text("T8");
  const accounting = text("T9");

  // Priorities ---------------------------------------------------------------------
  const p1 = get("P1");
  let order: Tag[] | undefined;
  if (p1) {
    const ranked: { tag: Tag; rank: number }[] = [];
    for (const s of p1.subs) {
      const tag =
        TAGS.find((t) => norm(s.label).includes(TAG_LABELS[t])) ??
        TAGS.find((t) => norm(s.label) === t.replace(/_/g, " "));
      const rank = parseNumber(s.value);
      if (!tag || rank === undefined) {
        unmappedValue("P1", `${s.label}: ${s.value}`, "not a known tag or not a rank number");
        continue;
      }
      ranked.push({ tag, rank });
    }
    if (ranked.length === 0 && p1.main) {
      // One text answer, most important first.
      const names = p1.main
        .split(/\r?\n|>|,|;|\d+[.)]/)
        .map((s) => norm(s))
        .filter(Boolean);
      names.forEach((n, i) => {
        const tag = TAGS.find((t) => n.includes(TAG_LABELS[t]));
        if (tag) ranked.push({ tag, rank: i + 1 });
        else unmappedValue("P1", n, "not a known tag");
      });
    }
    const ranks = ranked.map((r) => r.rank).sort((a, b) => a - b);
    const complete =
      ranked.length === 10 &&
      new Set(ranked.map((r) => r.tag)).size === 10 &&
      ranks.every((r, i) => r === i + 1);
    if (complete) order = ranked.sort((a, b) => a.rank - b.rank).map((r) => r.tag);
    else err("P1", "rank all 10 items once each, 1 (most important) to 10");
  } else err("P1", "required answer is missing");
  const p2 = text("P2");
  const customTags = p2 ? list(p2) : [];

  const p3 = get("P3");
  const goals = p3 ? [...p3.subs.map((s) => s.value), ...(p3.main ? list(p3.main) : [])] : [];
  if (!p3) err("P3", "required answer is missing");
  else if (goals.length > 5) err("P3", `${goals.length} goals given; 3 to 5 allowed`);
  else if (goals.length < 3) warn("P3", `${goals.length} goal(s) given; 3 to 5 is recommended`);
  const p4 = text("P4", true);
  const p5 = text("P5");
  const p6 = text("P6");
  const p7 = text("P7");
  const p8 = text("P8", true);
  const moneyThreshold = p8 ? parseNumber(p8) : undefined;
  if (p8 && moneyThreshold === undefined) err("P8", "needs an amount");

  const p9 = get("P9");
  const slaTable = {
    same_hour: ["same hour", "within the hour", "hour"],
    same_day: ["same day", "today"],
    next_day: ["next day", "tomorrow"],
    this_week: ["this week", "week"],
  } as const;
  const sla: Partial<Record<"tier_a" | "clients" | "team" | "everyone", z.infer<typeof Sla>>> = {};
  if (p9) {
    for (const s of p9.subs) {
      const label = norm(s.label);
      const who = /tier a|top client|most important/.test(label)
        ? "tier_a"
        : /other client|client/.test(label)
          ? "clients"
          : /team|staff/.test(label)
            ? "team"
            : /everyone|else|other/.test(label)
              ? "everyone"
              : undefined;
      const v = pick(s.value, slaTable);
      if (!who || !v) unmappedValue("P9", `${s.label}: ${s.value}`, "unknown row or reply time");
      else sla[who] = v;
    }
  }
  for (const k of ["tier_a", "clients", "team", "everyone"] as const) {
    if (p9 && !sla[k]) err("P9", `reply time for "${k}" is missing`);
  }

  // Departments --------------------------------------------------------------------------
  const settingTable = {
    always_delegate: ["always delegate", "delegate"],
    prompt_me: ["prompt me", "prompt", "ask me", "ask"],
    always_mine: ["always mine", "mine", "keep"],
  } as const;
  const deptSetting: Record<string, z.infer<typeof Setting>> = {};
  const d1 = get("D1");
  if (d1) {
    for (const s of d1.subs) {
      const v = pick(s.value, settingTable);
      if (v) deptSetting[slug(s.label)] = v;
      else
        unmappedValue(
          "D1",
          `${s.label}: ${s.value}`,
          "not Always delegate, Prompt me or Always mine",
        );
    }
    // Departments the owner added, one per line: "Support: Always delegate".
    for (const line of nameValueLines(d1.main)) {
      const v = pick(line.value, settingTable);
      if (v) deptSetting[slug(line.name)] = v;
      else
        unmappedValue(
          "D1",
          `${line.name}: ${line.value}`,
          "not Always delegate, Prompt me or Always mine",
        );
    }
  }
  const delegate: Record<string, string> = {};
  const backup: Record<string, string> = {};
  const d2 = get("D2");
  if (d2) {
    for (const s of d2.subs) {
      const isBackup = /backup/i.test(s.label);
      const dept = slug(s.label.replace(/backup|delegate|receiver|receives/gi, ""));
      if (isBackup) backup[dept] = s.value;
      else {
        const p = parseDelegateBackup(s.value);
        delegate[dept] = p.delegate;
        if (p.backup && !backup[dept]) backup[dept] = p.backup;
      }
    }
    // Extra departments, one per line: "Support: Sam Support, backup Ray Fox".
    for (const line of nameValueLines(d2.main)) {
      const p = parseDelegateBackup(line.value);
      const dept = slug(line.name);
      delegate[dept] = p.delegate;
      if (p.backup) backup[dept] = p.backup;
    }
  }

  // Team list (T16) and the check that every delegate is on it ----------------------------------
  const t16 = text("T16");
  let team: TeamMember[] = [];
  if (t16) {
    const parsed = parseTeam(t16);
    team = parsed.members;
    for (const p of parsed.problems) err("T16", p);
    const known = new Set(team.map((m) => norm(m.name)));
    for (const [dept, name] of Object.entries(delegate)) {
      if (!known.has(norm(name))) {
        err(
          "T16",
          `${name} (delegate for ${dept}) is not in the team list, and nothing is delegated outside the team`,
        );
      }
    }
    for (const [dept, name] of Object.entries(backup)) {
      if (!known.has(norm(name)))
        warn("T16", `${name} (backup for ${dept}) is not in the team list`);
    }
  } else {
    warn(
      "T16",
      "no team list given: delegates are not checked and no email addresses are available",
    );
  }

  // Delegation, calendar --------------------------------------------------------------------
  const d3 = text("D3");
  const d4 = text("D4");
  const chaseBefore = d3 ? parseHours(d3) : 3;
  const chaseAfter = d4 ? parseHours(d4) : 48;
  if (d3 && chaseBefore === undefined) err("D3", `could not read "${d3}" as a time`);
  if (d4 && chaseAfter === undefined) err("D4", `could not read "${d4}" as a time`);

  const c1 = get("C1");
  let working: { days: (typeof DAY_ORDER)[number][]; start: string; end: string } | undefined;
  if (c1) {
    const joined = [c1.main, ...c1.subs.map((s) => s.value)].join(" ");
    const days = parseDays(c1.subs.find((s) => /day/i.test(s.label))?.value ?? joined);
    const startRaw = c1.subs.find((s) => /start|from|open/i.test(s.label))?.value;
    const endRaw = c1.subs.find((s) => /end|to|close/i.test(s.label))?.value;
    let range =
      startRaw && endRaw ? { start: parseClock(startRaw), end: parseClock(endRaw) } : undefined;
    if (!range?.start || !range.end) {
      const m = joined.match(
        /(\d{1,2}(?::?\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to)\s*(\d{1,2}(?::?\d{2})?\s*(?:am|pm)?)/i,
      );
      range = m ? parseRange(`${m[1]} to ${m[2]}`) : undefined;
    }
    if (days.length && range?.start && range.end)
      working = { days, start: range.start, end: range.end };
    else err("C1", "needs working days and start and end times (e.g. Mon-Fri 09:00-17:30)");
  } else err("C1", "required answer is missing");
  const c2 = text("C2");
  const focus = c2 ? parseRange(c2) : undefined;
  if (c2 && !focus) err("C2", `could not read "${c2}" as a time range (e.g. 9 to 11 am)`);
  const c3 = text("C3");
  const effective = c3 ? parseNumber(c3) : 300;
  if (c3 && effective === undefined) err("C3", "needs a number of minutes");
  const c4 = text("C4");
  const maxP1 = c4 ? parseNumber(c4) : undefined;
  if (c4 && maxP1 === undefined) err("C4", "needs a number");
  const c5 = text("C5");
  const p2Protected = c5
    ? /none|no\b/i.test(c5)
      ? "none"
      : /daily|every day|each day/i.test(c5)
        ? "60_min_daily"
        : /three|3/i.test(c5)
          ? "60_min_3_days_a_week"
          : undefined
    : undefined;
  if (c5 && !p2Protected)
    err("C5", "choose None, 60 minutes three days a week, or 60 minutes daily");
  const c6 = text("C6");

  // Notifications ------------------------------------------------------------------------------
  const n1 = get("N1");
  const digestTimes = n1
    ? [...n1.subs.map((s) => s.value), ...list(n1.main)]
        .map((v) => parseClock(v))
        .filter((v): v is string => !!v)
    : [];
  if (!n1) err("N1", "required answer is missing");
  else if (digestTimes.length === 0)
    err("N1", "no summary time could be read (e.g. 08:00, 13:00, 17:00)");
  else if (digestTimes.length > 3) err("N1", `${digestTimes.length} times given; pick up to three`);
  const interruptTable = {
    never: ["never"],
    urgent_tier_a_client: ["tier a", "client"],
    vip: ["vip"],
    family_school_emergency: ["family", "school"],
    payment_legal_deadline_today: ["payment", "legal", "deadline"],
  } as const;
  const conditions = (id: string) => {
    const a = get(id);
    if (!a) return [];
    const out = new Set<z.infer<typeof Interrupt>>();
    for (const part of [...a.subs.map((s) => s.value), ...list(a.main)]) {
      const v = pick(part, interruptTable);
      if (v) out.add(v);
      else unmappedValue(id, part, "not a known interrupt condition");
    }
    if (out.has("never") && out.size > 1) {
      warn(id, '"never" was ticked with other options; keeping "never" only');
      return ["never"] as z.infer<typeof Interrupt>[];
    }
    return [...out];
  };
  const n2 = conditions("N2");
  const n3 = conditions("N3");

  // Agent set-up ---------------------------------------------------------------------------------
  const a1 = text("A1", true);
  const identity = a1
    ? /owner|my address|my own/i.test(a1)
      ? "owner"
      : /agent/i.test(a1)
        ? "agent"
        : undefined
    : undefined;
  if (a1 && !identity) err("A1", "choose the agent mailbox or your address");
  if (identity === "agent" && agentMailbox === "no") {
    warn("A1", "sending from the agent mailbox, but T14 says no agent mailbox can be created");
  }
  const a2 = get("A2");
  let budget: { daily: number; surge: number; monthly: number } | undefined;
  if (a2) {
    const bySub = (re: RegExp) => {
      const v = a2.subs.find((s) => re.test(s.label))?.value;
      return v ? parseNumber(v) : undefined;
    };
    const nums = a2.subs.length ? [] : parseNumbers(a2.main);
    const daily = bySub(/daily|day/i) ?? nums[0];
    const surge = bySub(/surge|extra|urgent/i) ?? nums[1];
    const monthly = bySub(/month|ceiling/i) ?? nums[2];
    if (daily !== undefined && surge !== undefined && monthly !== undefined) {
      budget = { daily, surge, monthly };
      if (daily > monthly) warn("A2", "daily budget is higher than the monthly ceiling");
    } else err("A2", "needs three numbers: daily, surge and monthly");
  } else err("A2", "required answer is missing");
  const a3 = text("A3");
  const lookback = a3 ? parseNumber(a3) : 30;
  if (a3 && ![7, 14, 30, 60].includes(lookback ?? -1)) err("A3", "choose 7, 14, 30 or 60 days");
  const a4 = get("A4");
  let baseline: { overwhelmed: number; in_control: number; effective: number } | undefined;
  if (a4) {
    const scale = (re: RegExp) => {
      const v = a4.subs.find((s) => re.test(s.label))?.value;
      return v ? parseNumber(v) : undefined;
    };
    const o = scale(/overwhelm/i);
    const c = scale(/control/i);
    const e = scale(/effective/i);
    if (o !== undefined && c !== undefined && e !== undefined)
      baseline = { overwhelmed: o, in_control: c, effective: e };
    else err("A4", "needs three scores (overwhelmed, in control, effective), 1 to 7");
  }
  const a5 = get("A5");
  const pss = a5
    ? a5.subs.length
      ? a5.subs.map((s) => parseNumber(s.value))
      : parseNumbers(a5.main)
    : undefined;
  if (pss && (pss.length !== 10 || pss.some((n) => n === undefined || n < 0 || n > 4))) {
    err("A5", "the stress check needs 10 answers, each 0 to 4");
  }

  // Which would you do first (dials) ---------------------------------------------------------------
  const ab = (id: string) => {
    const a = get(id);
    if (!a) {
      err(id, "required answer is missing");
      return undefined;
    }
    const v = abOf(a.main || a.subs[0]?.value || "");
    if (!v) err(id, "answer A or B");
    return v;
  };
  const q = Object.fromEntries(
    ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10"].map((id) => [id, ab(id)]),
  ) as Record<string, "A" | "B" | undefined>;
  const majority = (ids: string[], dial: string): "A" | "B" | undefined => {
    const votes = ids.map((i) => q[i]).filter(Boolean);
    const a = votes.filter((v) => v === "A").length;
    const b = votes.length - a;
    if (votes.length < ids.length) return undefined;
    if (a === b) {
      report.review.push(
        `${dial}: answers split evenly (${ids.join(", ")}). Decide this at the workshop.`,
      );
      return undefined;
    }
    return a > b ? "A" : "B";
  };
  const urgencyDial = majority(["Q1", "Q2"], "Urgency or importance");
  const delegationDial = majority(["Q5", "Q6", "Q7"], "Delegation appetite");
  const interruptDial = majority(["Q8", "Q9"], "Interrupt tolerance");
  const strangersDial = q.Q10;

  // Q3 / Q4 are cross-checked against the P1 ranking rather than turned into a setting.
  const rankOf = (t: Tag) => (order ? order.indexOf(t) : -1);
  const teamOrClient = q.Q3 ? (q.Q3 === "A" ? "team" : "client") : undefined;
  const moneyOrClient = q.Q4 ? (q.Q4 === "A" ? "money" : "client") : undefined;
  let teamAgrees: boolean | undefined;
  let moneyAgrees: boolean | undefined;
  if (order && teamOrClient) {
    const teamFirst = rankOf("people_hr") < rankOf("client_relationships");
    teamAgrees = teamOrClient === "team" ? teamFirst : !teamFirst;
    if (!teamAgrees) {
      report.review.push(
        `Q3 chose ${teamOrClient} first, but the P1 ranking puts ${teamFirst ? "people and HR" : "client relationships"} higher. Talk it through.`,
      );
    }
  }
  if (order && moneyOrClient) {
    const moneyFirst = rankOf("money_revenue") < rankOf("client_relationships");
    moneyAgrees = moneyOrClient === "money" ? moneyFirst : !moneyFirst;
    if (!moneyAgrees) {
      report.review.push(
        `Q4 chose ${moneyOrClient} first, but the P1 ranking puts ${moneyFirst ? "money and revenue" : "client relationships"} higher. Talk it through.`,
      );
    }
  }

  // Departments left blank in D1 follow the delegation dial.
  const deptDefault =
    delegationDial === "A" ? "always_delegate" : delegationDial === "B" ? "prompt_me" : undefined;
  const allDepts = new Set<string>([
    ...STANDARD_DEPARTMENTS,
    ...Object.keys(deptSetting),
    ...Object.keys(delegate),
  ]);
  for (const dept of allDepts) {
    if (!deptSetting[dept]) {
      if (deptDefault) {
        deptSetting[dept] = deptDefault;
        report.review.push(
          `${dept}: left blank in D1, set to ${deptDefault.replace("_", " ")} from the Q5 to Q7 answers.`,
        );
      } else {
        err("D1", `${dept} has no setting and the delegation answers (Q5 to Q7) give no default`);
      }
    }
    const s = deptSetting[dept];
    if (s !== "always_mine" && !delegate[dept]) {
      (s === "always_delegate" ? err : warn)(
        "D2",
        `${dept} is "${s?.replace("_", " ")}" but has no named delegate`,
      );
    }
    if (s !== "always_mine" && delegate[dept] && !backup[dept]) {
      warn("D2", `${dept} has a delegate but no backup person`);
    }
  }
  if (!d1) err("D1", "required answer is missing");

  // Assemble and validate -----------------------------------------------------------------------------
  const candidate = {
    tenant: { profile, timezone },
    sources: {
      email,
      calendar,
      chat: { provider: chat },
      whatsapp: { enabled: whatsapp === "yes" },
      mirror,
      lookback_days: lookback,
    },
    context: { crm, accounting, files, other_tools: otherTools },
    budget: { estimate, ...budget },
    team: { size },
    admin: { contact: { name: adminName || undefined, email: adminEmail } },
    send: { agent_mailbox: agentMailbox, identity },
    scoring: {
      currency,
      tags: {
        order,
        custom: customTags,
        check: {
          team_or_client: { choice: teamOrClient ?? "mixed", agrees: teamAgrees },
          money_or_client: { choice: moneyOrClient ?? "mixed", agrees: moneyAgrees },
        },
      },
      goals,
      tiers: { A: p4 ? list(p4) : [], B: p5 ? list(p5) : [] },
      vip: p6 ? list(p6) : [],
      money_threshold: moneyThreshold,
      profile: urgencyDial === "A" ? "responsive" : urgencyDial === "B" ? "strategist" : undefined,
    },
    personal: { senders: p7 ? list(p7) : [] },
    urgency: {
      sender_sla: p9 ? sla : undefined,
      unknown_cap: strangersDial === "A" ? "raised" : strangersDial === "B" ? "kept" : undefined,
    },
    departments: { setting: deptSetting, delegate, backup, default: deptDefault },
    delegation: { chase_before_due_hours: chaseBefore, chase_after_handoff_hours: chaseAfter },
    calendar: {
      working_hours: working,
      focus,
      effective_minutes: effective,
      max_p1_blocks: maxP1,
      p2_protected: p2Protected,
    },
    preferences: { raw: c6 ?? "" },
    digests: { times: digestTimes },
    interrupts: {
      conditions: n2,
      after_hours: n3,
      profile: interruptDial === "A" ? "widened" : interruptDial === "B" ? "limited" : undefined,
    },
    metrics: { baseline, pss_day0: pss && pss.length === 10 ? pss : undefined },
  };

  // Only report schema problems for answers that were present; missing ones are already errors.
  const parsed = SurveySettingsSchema.safeParse(candidate);
  if (!parsed.success && report.errors.length === 0) {
    for (const i of parsed.error.issues) err(i.path.join("."), i.message);
  }

  return {
    settings: parsed.success && report.errors.length === 0 ? parsed.data : null,
    team,
    report,
  };
}

export interface PushOptions {
  /** The n8n webhook base, e.g. https://n8n.example.com/webhook (no trailing /dash). */
  baseUrl: string;
  /** The dashboard key, sent as X-Dashboard-Key. Never logged. */
  key: string;
  fetchImpl?: typeof fetch;
}
export interface PushResult {
  version: number | null;
  importedAt: string | null;
  warnings: string[];
  teamCount: number;
}

/**
 * Loads the imported survey into the engine: `team/set` when there is a team list, then
 * `survey/import`. The team goes first so the engine checks every delegate and backup against the
 * new team, not the old one. Server side only (it sends the dashboard key); used by the import
 * script.
 */
export async function pushToDashboard(
  input: { settings: SurveySettings; team: TeamMember[] },
  options: PushOptions,
): Promise<PushResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const base = options.baseUrl.trim().replace(/\/+$/, "");
  const call = async (path: string, body: Record<string, unknown>) => {
    const res = await doFetch(`${base}/dash/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Dashboard-Key": options.key },
      body: JSON.stringify({ tz: input.settings.tenant.timezone, focus: "everything", ...body }),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    let json: {
      ok?: boolean;
      data?: Record<string, unknown>;
      error?: { code?: string; message?: string };
    };
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`${path}: answered HTTP ${res.status} with something that is not JSON`);
    }
    if (!res.ok || json.ok === false) {
      throw new Error(
        `${path}: ${json.error?.code ?? res.status} ${json.error?.message ?? ""}`.trim(),
      );
    }
    return json.data ?? {};
  };

  if (input.team.length > 0) {
    await call("team/set", {
      members: input.team.map((m) => ({
        name: m.name,
        email: m.email,
        role: m.role,
        department: m.department,
        chatHandle: m.chatHandle,
      })),
    });
  }
  const imported = await call("survey/import", { settings: input.settings });
  return {
    version: typeof imported.version === "number" ? imported.version : null,
    importedAt: typeof imported.importedAt === "string" ? imported.importedAt : null,
    warnings: Array.isArray(imported.warnings) ? imported.warnings.map(String) : [],
    teamCount: input.team.length,
  };
}

/** Which response to import: the last one by default, or the 1-based row `n`. */
export function selectResponse(records: Record<string, string>[], n?: number) {
  if (records.length === 0) return { row: undefined, note: "the file has no responses" };
  const index = n === undefined ? records.length - 1 : n - 1;
  const row = records[index];
  const note =
    n === undefined && records.length > 1
      ? `${records.length} responses in the file; using the latest (row ${records.length}). Use --row to pick another.`
      : undefined;
  return { row, note };
}
