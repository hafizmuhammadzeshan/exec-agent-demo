/**
 * The survey, read by the OpenClaw agent: turns the validated survey settings (src/lib/survey/survey.ts)
 * into what the agent side needs for one client.
 *
 * - `prioritiesProfile`: the "Who <owner> is" and "How to work with <owner> right now" sections of
 *   PRIORITIES.md (the prioritisation agent's rules).
 * - `assistantProfile`: a short profile and tone for the dashboard chat agent.
 * - `prioEnv`: time zone, working day and focus minutes for prio.mjs (calendar blocks).
 * - `dashboardSettings`: a settings/update patch (time zone, quiet hours, "needs you" windows).
 *
 * Deterministic on purpose: the same survey always gives the same files, so a replicated server can be
 * checked against the survey line by line. Written by hand for Alex first (16 Oct 2026), then
 * generalised here; `pnpm survey:agent` writes the files and the installer puts them in place.
 */
import type { SurveySettings, Tag, TeamMember } from "./survey";

export interface AgentProfile {
  owner: string;
  firstName: string;
  prioritiesProfile: string;
  assistantProfile: string;
  prioEnv: Record<"OWNER_NAME" | "PRIO_TZ" | "WORK_START" | "WORK_END" | "FOCUS_MINUTES", string>;
  dashboardSettings: {
    timezone: string;
    quietHours: { start: string; end: string };
    schedules: { needsYou: { windows: string[]; respectQuietHours: boolean } };
  };
}

const TAG_TEXT: Record<Tag, string> = {
  client_relationships: "Client relationships",
  money_revenue: "Money and revenue",
  strategic_goals: "Strategic goals",
  people_hr: "People and HR",
  sales_pipeline: "Sales pipeline",
  legal_compliance: "Legal and compliance",
  internal_operations: "Internal operations",
  suppliers_partners: "Suppliers and partners",
  reputation_brand: "Reputation and brand",
  admin: "Admin",
};
const SLA_TEXT = {
  same_hour: "the same hour",
  same_day: "the same day",
  next_day: "the next day",
  this_week: "this week",
} as const;
const INTERRUPT_TEXT = {
  urgent_tier_a_client: "an urgent Tier A client issue",
  vip: "a VIP",
  family_school_emergency: "a family or school emergency",
  payment_legal_deadline_today: "a payment or legal deadline today",
  never: "nothing",
} as const;
const DAY_TEXT = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const P2_TEXT = {
  none: "",
  "60_min_3_days_a_week": "60 minutes, three days a week, for important-not-urgent work.",
  "60_min_daily": "60 minutes a day for important-not-urgent work.",
} as const;

const ACRONYMS: Record<string, string> = { hr: "HR", it: "IT", ai: "AI", pr: "PR" };
const label = (s: string) =>
  ACRONYMS[s] ?? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
/** "People and HR" → "people and HR": lower-case the first letter only. */
const lowerFirst = (s: string) => s.replace(/^\w/, (c) => c.toLowerCase());
const joinAnd = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** "mon".."fri" → "Mon–Fri"; anything not one run is listed. */
export function daysText(days: readonly string[]): string {
  const idx = DAYS.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 0) return "no set days";
  const run = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  const name = (i: number) => DAY_TEXT[DAYS[i]!];
  return run && idx.length > 2
    ? `${name(idx[0]!)}–${name(idx[idx.length - 1]!)}`
    : idx.map(name).join(", ");
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function agentProfile(s: SurveySettings, team: TeamMember[] = []): AgentProfile {
  const owner = s.tenant.profile?.owner ?? "the owner";
  const firstName = owner.split(/\s+/)[0] ?? owner;
  const business = s.tenant.profile?.business;
  const role = s.tenant.profile?.role;
  const tz = s.tenant.timezone;
  const cur = s.scoring.currency ?? "";
  const wh = s.calendar?.working_hours;
  const start = wh?.start ?? "09:00";
  const end = wh?.end ?? "18:00";
  const minutes = s.calendar?.effective_minutes ?? 300;
  const focus = s.calendar?.focus;
  const digests = s.digests?.times ?? [];
  const tiers = s.scoring.tiers ?? { A: [], B: [] };
  const tierA = tiers.A ?? [];
  const tierB = tiers.B ?? [];
  const vip = s.scoring.vip ?? [];
  const family = s.personal?.senders ?? [];
  const sla = s.urgency?.sender_sla;
  const dep = s.departments;
  const base = s.metrics?.baseline;
  const n = firstName;

  // ---- Who <owner> is ------------------------------------------------------------------------
  const who: string[] = [];
  who.push(
    `- ${owner}${role ? `, ${role}` : ""}${business ? ` of ${business}` : ""}. Time zone **${tz}**.${cur ? ` Currency ${cur}.` : ""}`,
  );
  const workLine = [
    `- Works **${daysText(wh?.days ?? ["mon", "tue", "wed", "thu", "fri"])} ${start}–${end}**.`,
    focus ? `Focus time **${focus.start}–${focus.end}** is protected.` : "",
    `About **${minutes} minutes** a day are realistically available for focused work.`,
    s.calendar?.p2_protected ? P2_TEXT[s.calendar.p2_protected] : "",
  ]
    .filter(Boolean)
    .join(" ");
  who.push(workLine);
  if (s.preferences?.raw) who.push(`- In ${n}'s own words: "${s.preferences.raw}"`);
  if (s.scoring.goals?.length)
    who.push(
      `- **Quarter goals:** ${s.scoring.goals.map((g, i) => `(${i + 1}) **${g}**`).join(", ")}.`,
    );
  const order = (s.scoring.tags?.order ?? []).map((t, i) => `${i + 1} ${TAG_TEXT[t]}`);
  if (order.length)
    who.push(
      `- **What matters most, in order:** ${order.join(" · ")}.` +
        (s.scoring.tags?.custom?.length ? ` Also: **${s.scoring.tags.custom.join(", ")}**.` : ""),
    );
  const slaBits = sla
    ? [
        tierA.length ? `Tier A: ${SLA_TEXT[sla.tier_a]}` : "",
        `other clients: ${SLA_TEXT[sla.clients]}`,
        `${n}'s team: ${SLA_TEXT[sla.team]}`,
        `everyone else: ${SLA_TEXT[sla.everyone]}`,
      ].filter(Boolean)
    : [];
  who.push(
    `- **Tier A clients:** ${tierA.length ? tierA.join(", ") : "none named"}.` +
      (tierB.length ? ` **Tier B:** ${tierB.join(", ")}.` : "") +
      (slaBits.length ? ` Replies expected — ${slaBits.join("; ")}.` : ""),
  );
  if (vip.length) who.push(`- **VIPs** (board, investors, key partners): ${vip.join(", ")}.`);
  if (family.length)
    who.push(
      `- **Always reach ${n}:** ${family.join(", ")} — urgent family or school matters are always P1.`,
    );
  const inHours = (s.interrupts?.conditions ?? []).map((c) => INTERRUPT_TEXT[c]);
  const afterHours = (s.interrupts?.after_hours ?? []).map((c) => INTERRUPT_TEXT[c]);
  if (inHours.length || afterHours.length)
    who.push(
      `- **Interrupt ${n} only for:** ${joinAnd(inHours) || "nothing"}` +
        (joinAnd(inHours) === joinAnd(afterHours)
          ? " — in working hours and outside them alike."
          : ` in working hours; outside them only for ${joinAnd(afterHours) || "nothing"}.`) +
        (digests.length ? ` Everything else waits for the summaries (${digests.join(", ")}).` : ""),
    );
  const vol = [
    s.budget?.estimate ? `about ${s.budget.estimate} emails a day need ${n}'s reply` : "",
    s.team?.size
      ? `the team is ${s.team.size.total} people; ${s.team.size.delegates} of them take delegated work`
      : "",
  ].filter(Boolean);
  if (vol.length) who.push(`- **Volume:** ${vol.join("; ")}.`);

  if (dep) {
    const names = Object.keys(dep.setting ?? {});
    const by = (v: string) => names.filter((k) => dep.setting![k] === v).map(label);
    const parts = [
      by("prompt_me").length ? `${joinAnd(by("prompt_me"))} → ask ${n}` : "",
      by("always_delegate").length ? `${joinAnd(by("always_delegate"))} → delegate` : "",
      by("always_mine").length ? `${joinAnd(by("always_mine"))} → ${n} keeps them` : "",
    ].filter(Boolean);
    const who2 = names
      .filter((k) => dep.delegate?.[k])
      .map(
        (k) =>
          `${label(k)} ${dep.delegate![k]}${dep.backup?.[k] ? ` (backup ${dep.backup[k]})` : ""}`,
      );
    who.push(
      `- **Departments:** ${parts.join(". ")}.` +
        (dep.default
          ? ` Departments not listed: ${dep.default === "always_delegate" ? "delegate" : `ask ${n}`}.`
          : "") +
        (who2.length ? ` Delegates: ${who2.join(" · ")}.` : "") +
        " Only named team members — never anyone outside the team.",
    );
  }
  const people = team.filter((t) => t.name).map((t) => `${t.name}${t.role ? ` (${t.role})` : ""}`);
  if (people.length) who.push(`- **The team:** ${people.join(", ")}.`);
  if (s.delegation)
    who.push(
      `- **Delegated work:** chase ${s.delegation.chase_before_due_hours} hours before a due date; with no due date, ` +
        `${s.delegation.chase_after_handoff_hours} hours after hand-off.` +
        (s.send?.identity === "agent"
          ? " Approved emails go from the agent's own mailbox."
          : ` Approved emails go from ${n}'s own address.`),
    );
  if (s.scoring.money_threshold !== undefined)
    who.push(
      `- **Money:** anything above **${cur ? `${cur} ` : ""}${s.scoring.money_threshold}** is ${n}'s call, not a delegate's.`,
    );

  const dials: string[] = [];
  if (s.scoring.profile === "responsive")
    dials.push("urgent beats important-but-not-urgent: clear what is due now first");
  if (s.scoring.profile === "strategist")
    dials.push(
      "important beats urgent: protect the strategic work; minor urgent things go to delegates or wait",
    );
  if (s.interrupts?.profile === "widened") dials.push("when in doubt, tell them now");
  if (s.interrupts?.profile === "limited")
    dials.push(
      "protect focus time; tell them at the next summary unless a deadline would be missed",
    );
  if (s.urgency?.unknown_cap === "kept") dials.push(`unknown senders' "deadlines" are not urgent`);
  if (s.urgency?.unknown_cap === "raised")
    dials.push("a deadline from an unknown sender can still make it urgent");
  const checks = s.scoring.tags?.check;
  if (checks?.team_or_client?.choice)
    dials.push(
      `between a team issue and a client issue they chose **${checks.team_or_client.choice}** first`,
    );
  if (checks?.money_or_client?.choice)
    dials.push(`between money and a client they chose **${checks.money_or_client.choice}** first`);
  if (dials.length)
    who.push(`- **${n}'s tie-breaks** (from the "which first" answers): ${dials.join("; ")}.`);

  // ---- How to work with <owner> right now ---------------------------------------------------
  const how: string[] = [];
  const stressed = base && (base.overwhelmed >= 5 || base.in_control <= 3);
  if (base)
    how.push(
      `In the questionnaire ${n} rated themselves **overwhelmed ${base.overwhelmed}/7, in control ${base.in_control}/7, ` +
        `effective ${base.effective}/7**. ${stressed ? "So the job is to take load off, not add to it:" : "Keep it that way:"}`,
    );
  how.push(
    `- Keep "Priority 1 today" short and doable — fill the ${minutes} focused minutes, don't overflow them, and prefer fewer, clearer P1s.`,
    `- Give every P1 one concrete next step ${n} can start in two minutes ("Reply to the client with the revised quote", not "Handle the client").`,
    "- Delegate everything the rules allow, and say who has it, so it leaves their head.",
    "- Keep reasons to one plain line. No jargon, no hedging.",
  );

  const prioritiesProfile =
    `## Who ${owner} is (from the questionnaire)\n\n${who.join("\n")}\n\n` +
    `## How to work with ${n} right now\n\n${how.join("\n")}\n`;

  // ---- The chat agent ----------------------------------------------------------------------
  const chat: string[] = [
    `- ${[role, business ? `of ${business}` : ""].filter(Boolean).join(" ") || "The owner"}, in ${tz}. Works ${daysText(wh?.days ?? [])} ${start}–${end}` +
      (focus ? `; ${focus.start}–${focus.end} is protected focus time.` : "."),
  ];
  if (s.scoring.goals?.length) chat.push(`- Goals this quarter: ${s.scoring.goals.join("; ")}.`);
  if (order.length)
    chat.push(
      `- What matters most: ${(s.scoring.tags?.order ?? [])
        .slice(0, 3)
        .map((t) => lowerFirst(TAG_TEXT[t]))
        .join(", then ")}.` + (tierA.length ? ` Tier A: **${tierA.join(", ")}**.` : ""),
    );
  if (family.length) chat.push(`- Family and school always get through: ${family.join(", ")}.`);
  if (base)
    chat.push(
      `- ${n} rated themselves overwhelmed ${base.overwhelmed}/7, in control ${base.in_control}/7.` +
        (stressed ? " Your job is to take load off." : ""),
    );
  const assistantProfile =
    `## Who ${owner} is (from the questionnaire)\n\n${chat.join("\n")}\n\n` +
    `## How to talk to ${n}\n\n` +
    "- Lead with the one thing to do next, then stop. One to three short sentences; a list only if asked.\n" +
    '- Name the task and the first step ("Reply to the client with the revised quote"), never a vague theme.\n' +
    "- If something can be delegated under their rules, say who would take it.\n" +
    "- Plain words, no hedging, no pep talk.\n";

  // ---- Settings ------------------------------------------------------------------------------
  const windows = digests.map((t) => `${t}-${toHhmm(toMin(t) + 30)}`);
  const lastDigest = digests.length ? Math.max(...digests.map(toMin)) + 30 : 0;
  const quietStart = toHhmm(Math.max(toMin(end), lastDigest));

  return {
    owner,
    firstName,
    prioritiesProfile,
    assistantProfile,
    prioEnv: {
      OWNER_NAME: owner,
      PRIO_TZ: tz,
      WORK_START: start,
      WORK_END: end,
      FOCUS_MINUTES: String(minutes),
    },
    dashboardSettings: {
      timezone: tz,
      quietHours: { start: quietStart, end: start },
      schedules: { needsYou: { windows, respectQuietHours: true } },
    },
  };
}
