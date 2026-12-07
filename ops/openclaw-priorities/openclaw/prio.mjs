#!/usr/bin/env node
// Prioritisation helper for the OpenClaw agent (Personal OS, Northwind Studio, Oct 2026).
//   context  — open tasks + next 7 days of calendar + the last 7 days of sorted email, as compact JSON
//   save     — read {summary, items[]} (stdin or a file path) and write it through n8n dash/priorities/set
//   tick     — for the host watcher: prints "RUN <why>" when something changed or a pass is due, else "SKIP"
//   blocks   — time-blocks the Priority 1 tasks into the calendar (after each saved pass)
// The only URLs it calls are the n8n dashboard webhooks. The key lives outside the workspace.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

const ENV_FILE = "/home/node/.openclaw/prio.env";
const STATE_FILE = "/home/node/.openclaw/prio-state.json";

function env() {
  const out = {};
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}
const E = env();
const BASE = (E.DASH_BASE || "https://n8n.example.com/webhook/dash").replace(/\/+$/, "");
// per deployment, from prio.env (written by the installer); the defaults are Alex's
const TZ = E.PRIO_TZ || "Australia/Brisbane";
const hm = (v, d) => {
  const m = String(v || "").match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : d;
};
const BLOCK_PREFIX = E.BLOCK_PREFIX || "🧭 P1 ·";
const MODEL_LABEL = E.MODEL_LABEL || "haiku-5.5 via OpenClaw";

async function dash(path, body = {}) {
  const res = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dashboard-key": E.DASH_KEY },
    body: JSON.stringify({ tz: TZ, ...body }),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${path}: answered ${res.status} with non-JSON`);
  }
  if (json && json.ok === false)
    throw new Error(`${path}: ${json.error?.code} ${json.error?.message ?? ""}`.trim());
  return json && "data" in json ? json.data : json;
}

const clip = (s, n) =>
  typeof s === "string" ? (s.length > n ? s.slice(0, n - 1) + "…" : s) : (s ?? null);
const local = (iso) =>
  iso
    ? new Date(iso).toLocaleString("en-AU", {
        timeZone: TZ,
        weekday: "short",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : null;

// the next 7 days of calendar: this calendar week and the next, cut to now .. now + 7 days
async function calendarWeek() {
  const day = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: TZ });
  const [a, b] = await Promise.all([
    dash("calendar/events", { range: "week", anchor: day(Date.now()) }),
    dash("calendar/events", { range: "week", anchor: day(Date.now() + 7 * 86_400_000) }),
  ]);
  const from = Date.now() - 3_600_000,
    to = Date.now() + 7 * 86_400_000,
    seen = new Set();
  const events = [...(a.events || []), ...(b.events || [])].filter((e) => {
    if (seen.has(e.id) || !(Date.parse(e.start) < to && Date.parse(e.end) > from)) return false;
    seen.add(e.id);
    return true;
  });
  return { events };
}

// the last 7 days of sorted email (the engine's "week"), up to 300, leaving out what is done or low priority
async function emailWeek() {
  const items = [];
  let cursor = null;
  for (let i = 0; i < 3; i++) {
    const d = await dash("signals/list", {
      range: "week",
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    items.push(...(d.items || []));
    cursor = d.nextCursor || null;
    if (!cursor) break;
  }
  return { items: items.filter((x) => !x.done && x.priority !== "P4") };
}

async function gather() {
  const [prio, cal, sig, rules, survey] = await Promise.all([
    dash("priorities/list"),
    calendarWeek().catch((e) => ({ error: String(e.message) })),
    emailWeek().catch((e) => ({ error: String(e.message) })),
    dash("ea/rules/list").catch(() => ({ items: [] })),
    dash("survey/get").catch(() => null),
  ]);
  const tasks = (prio.tasks || []).map((t) => ({
    id: t.id,
    title: clip(t.title, 140),
    status: t.status,
    due: local(t.dueAt),
    current: t.priority
      ? { priority: t.priority, rank: t.rank, reason: t.reason, minutes: t.minutes }
      : null,
  }));
  const events = cal.error
    ? { error: cal.error }
    : (cal.events || []).map((e) => ({
        title: clip(e.title, 100),
        start: local(e.start),
        end: local(e.end),
        allDay: !!e.allDay,
        attendees: Array.isArray(e.attendees) ? e.attendees.length : 0,
        locked: !!e.protected,
      }));
  const twoDays = Date.now() - 7 * 86_400_000; // the last 7 days
  const signals = sig.error
    ? { error: sig.error }
    : (sig.items || [])
        .filter((s) => !s.receivedAt || Date.parse(s.receivedAt) >= twoDays)
        .map((s) => ({
          id: s.id,
          subject: clip(s.subject, 120),
          from: clip(typeof s.from === "string" ? s.from : s.from?.name || s.from?.email, 60),
          engine: s.priority,
          urgency: s.urgency,
          importance: s.importance,
          why: clip(s.reason, 140),
          taskId: s.taskId || null,
          delegatedTo: s.delegatedTo || null,
          received: local(s.receivedAt),
          done: !!s.done,
        }));
  // what the last calendar planning did, so the summary can say what did not fit
  const st = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
  const blocks = st.blocks
    ? {
        date: st.blocks.date,
        placed: st.blocks.placed,
        minutes: st.blocks.minutes,
        overflow: st.blocks.overflow,
      }
    : null;
  // the owner's standing preferences (Settings, or said in the dashboard chat): they override the defaults
  const preferences = (rules.items || []).map((r) => clip(r.text, 200));
  // the owner's setup (survey): what the agent works from; changed through Claude's update_setup
  const sv = (survey && survey.settings) || null;
  const sc = (sv && sv.scoring) || {};
  const setup = sv
    ? {
        goals: sc.goals || [],
        tierA: (sc.tiers || {}).A || [],
        tierB: (sc.tiers || {}).B || [],
        vip: sc.vip || [],
        moneyThreshold: sc.money_threshold ?? null,
        currency: sc.currency || null,
        workingHours: (sv.calendar || {}).working_hours || null,
        focusHours: (sv.calendar || {}).focus || null,
        interrupts: (sv.interrupts || {}).conditions || [],
        delegateTo: (sv.departments || {}).delegate || {},
        notes: (sv.preferences || {}).raw || null,
      }
    : null;
  return {
    now: local(new Date().toISOString()),
    lastRun: prio.ranAt ? local(prio.ranAt) : null,
    replanAt: prio.replanAt || null,
    preferences,
    setup,
    tasks,
    calendar: events,
    email: signals,
    calendarBlocks: blocks,
  };
}

function fingerprint(ctx) {
  const parts = {
    tasks: ctx.tasks.map((t) => [t.id, t.status, t.due, t.title]).sort(),
    calendar: Array.isArray(ctx.calendar) ? ctx.calendar.map((e) => [e.title, e.start]).sort() : [],
    email: Array.isArray(ctx.email) ? ctx.email.map((s) => s.id).sort() : [],
    preferences: (ctx.preferences || [])
      .slice()
      .sort()
      .concat(ctx.setup ? [JSON.stringify(ctx.setup)] : []),
  };
  const h = (x) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 12);
  return {
    tasks: h(parts.tasks),
    calendar: h(parts.calendar),
    email: h(parts.email),
    prefs: h(parts.preferences),
    ids: parts.tasks.map((t) => t[0]),
    emailIds: parts.email,
  };
}

async function cmdContext() {
  const ctx = await gather();
  process.stdout.write(JSON.stringify(ctx) + "\n");
}

async function cmdSave(file) {
  const raw = file ? readFileSync(file, "utf8") : readFileSync(0, "utf8");
  let body;
  try {
    body = JSON.parse(raw);
  } catch (e) {
    throw new Error("save: input is not valid JSON — " + e.message);
  }
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) throw new Error("save: items is empty");
  const open = new Set(((await dash("priorities/list")).tasks || []).map((t) => t.id));
  const unknown = items.filter((x) => !open.has(x.taskId)).map((x) => x.taskId);
  if (unknown.length)
    throw new Error(`save: these taskIds are not open tasks: ${unknown.join(", ")}`);
  const missing = [...open].filter((id) => !items.some((x) => x.taskId === id));
  const result = await dash("priorities/set", {
    summary: clip(body.summary, 600),
    model: MODEL_LABEL,
    items,
  });
  const st = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
  st.lastPassAt = new Date().toISOString();
  if (st.pendingFp) {
    st.fp = st.pendingFp;
    delete st.pendingFp;
  }
  writeFileSync(STATE_FILE, JSON.stringify(st));
  console.log(
    JSON.stringify({ written: result.written, failed: result.failed, notScored: missing.length }),
  );
}

// the watcher's question: is a pass worth the tokens right now?
async function cmdTick() {
  const ctx = await gather();
  const fp = fingerprint(ctx);
  const st = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
  const prev = st.fp || null;
  const why = [];
  if (!prev) why.push("first pass");
  else {
    const newTasks = fp.ids.filter((id) => !prev.ids.includes(id)).length;
    const gone = prev.ids.filter((id) => !fp.ids.includes(id)).length;
    const newMail = fp.emailIds.filter((id) => !(prev.emailIds || []).includes(id)).length;
    if (newTasks) why.push(`${newTasks} new task(s)`);
    if (gone) why.push(`${gone} task(s) closed`);
    if (!newTasks && !gone && fp.tasks !== prev.tasks) why.push("a task changed");
    if (newMail) why.push(`${newMail} new sorted email(s)`);
    if (fp.calendar !== prev.calendar) why.push("calendar changed");
    if (prev.prefs !== undefined && fp.prefs !== prev.prefs) why.push("preferences changed");
  }
  const now = new Date();
  const last = st.lastPassAt ? Date.parse(st.lastPassAt) : 0;
  // a task the last pass left out — but at most once an hour, so a task it keeps skipping can't loop
  // "replan now" from the dashboard chat
  if (ctx.replanAt && Date.parse(ctx.replanAt) > last) why.unshift("asked from the dashboard chat");
  const unscored = ctx.tasks.filter((t) => !t.current).length;
  if (unscored && prev && Date.now() - last > 60 * 60_000) why.push(`${unscored} unscored task(s)`);
  // hourly re-plan in working hours even when nothing changed: deadlines get closer on their own
  const hour = Number(
    now.toLocaleString("en-AU", { timeZone: TZ, hour: "2-digit", hour12: false }),
  );
  const day = now.toLocaleString("en-AU", { timeZone: TZ, weekday: "short" });
  const working = !["Sat", "Sun"].includes(day) && hour >= 8 && hour < 19;
  if (!why.length && working && Date.now() - last > 60 * 60_000) why.push("hourly re-plan");
  // a pass that was started and never saved (failed): wait 15 minutes before paying for another try
  const tried = st.lastRunAt ? Date.parse(st.lastRunAt) : 0;
  if (why.length && tried > last && Date.now() - tried < 15 * 60_000) {
    console.log("SKIP (last pass did not save; retrying after 15 min)");
    return;
  }
  // the fingerprint only becomes the baseline when the pass saves (cmdSave), so a failed pass is retried
  if (why.length) {
    st.pendingFp = fp;
    st.lastRunAt = new Date().toISOString();
  }
  writeFileSync(STATE_FILE, JSON.stringify(st));
  console.log(why.length ? `RUN ${why.join(", ")}` : "SKIP");
}

// ── Calendar blocks: Priority 1 tasks time-blocked in rank order (MVP spec, "Calendar and re-run cadence").
// Plain code, not the model: the owner's working day (default 09:00–18:00), at most 300 focused minutes, 60 minutes
// a task, never over a meeting. Blocks already started are kept; a block now under a new meeting moves. What
// does not fit is reported as overflow, never silently pushed. n8n (dash/blocks/sync) only ever touches
// events it marked as agent blocks.
const DAY_START = hm(E.WORK_START, 9 * 60),
  DAY_END = hm(E.WORK_END, 18 * 60),
  BUDGET_MIN = Number(E.FOCUS_MINUTES) || 300,
  BLOCK_MIN = 60,
  STEP = 15;
const parts = (d) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
const dateOf = (d) => {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}`;
};
const minuteOf = (d) => {
  const p = parts(d);
  return (Number(p.hour) % 24) * 60 + Number(p.minute);
};
// the time zone's UTC offset on that date (daylight saving included), e.g. "+10:00"
const offsetOn = (date) => {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((p) => p.type === "timeZoneName")?.value || "GMT+00:00";
  const m = name.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] || "00"}` : "+00:00";
};
const at = (date, min) =>
  `${date}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00${offsetOn(date)}`;

function planDay(now) {
  // today while there is still an hour of working day left, otherwise the next weekday
  let d = new Date(now);
  const weekday = (x) => !["Sat", "Sun"].includes(parts(x).weekday);
  if (!(weekday(d) && minuteOf(d) <= DAY_END - BLOCK_MIN)) {
    do d = new Date(d.getTime() + 86_400_000);
    while (!weekday(d));
    return { date: dateOf(d), from: DAY_START };
  }
  const from = Math.max(DAY_START, Math.ceil((minuteOf(d) + 10) / STEP) * STEP);
  return { date: dateOf(d), from };
}

async function cmdBlocks() {
  const now = new Date();
  const { date, from } = planDay(now);
  const [prio, cal, existing] = await Promise.all([
    dash("priorities/list"),
    dash("calendar/events", { range: "week" }),
    dash("blocks/sync", { date, list: true }),
  ]);
  const toMin = (iso) => (dateOf(new Date(iso)) === date ? minuteOf(new Date(iso)) : null);
  const mine = existing.blocks || [];
  const mineIds = new Set(mine.map((b) => b.eventId));
  // meetings and other events that day (agent blocks are recognised by their title mark)
  const busy = (cal.events || [])
    .filter(
      (e) => !e.allDay && !String(e.title || "").startsWith(BLOCK_PREFIX) && !mineIds.has(e.id),
    )
    .map((e) => [toMin(e.start), toMin(e.end) ?? DAY_END * 2])
    .filter(([s]) => s != null);
  const p1 = (prio.p1Today || []).slice().sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const p1Ids = new Set(p1.map((t) => t.id));
  const nowMin = dateOf(now) === date ? minuteOf(now) : -1;
  // started or past blocks stay as they are and count against the day's budget
  const fixed = mine.filter((b) => minuteOf(new Date(b.start)) <= nowMin);
  let used = fixed.reduce(
    (n, b) => n + (minuteOf(new Date(b.end)) - minuteOf(new Date(b.start))),
    0,
  );
  const taken = busy.concat(
    fixed.map((b) => [minuteOf(new Date(b.start)), minuteOf(new Date(b.end))]),
  );
  const free = (s, e) => s >= from && e <= DAY_END && !taken.some(([a, b]) => s < b && a < e);
  const plan = [],
    overflow = [];
  for (const t of p1) {
    if (fixed.some((b) => b.taskId === t.id)) continue; // already worked on today
    // the agent's estimate; 0 = needs no block (e.g. attending a meeting that is already in the calendar)
    const want = typeof t.minutes === "number" ? t.minutes : BLOCK_MIN;
    if (want === 0) continue;
    // the whole estimate or nothing: a task that does not fit is flagged, never squeezed (MVP spec: overflow)
    const len = Math.min(Math.max(30, Math.round(want / STEP) * STEP), 180);
    if (used + len > BUDGET_MIN) {
      overflow.push(t.title);
      continue;
    }
    // keep a future block where it is if it still fits, so the calendar does not churn
    const prev = mine.find((b) => b.taskId === t.id && minuteOf(new Date(b.start)) > nowMin);
    let slot = null;
    if (prev) {
      // same start, the length the agent now asks for (it may have changed its estimate)
      const s = minuteOf(new Date(prev.start));
      if (free(s, s + len)) slot = [s, s + len];
    }
    for (let s = from; !slot && s + len <= DAY_END; s += STEP)
      if (free(s, s + len)) slot = [s, s + len];
    if (!slot) {
      overflow.push(t.title);
      continue;
    }
    taken.push(slot);
    used += slot[1] - slot[0];
    plan.push({
      taskId: t.id,
      title: t.title,
      reason: t.reason || "",
      start: at(date, slot[0]),
      end: at(date, slot[1]),
    });
  }
  const result = await dash("blocks/sync", { date, tz: TZ, blocks: plan });
  const st = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
  st.blocks = { date, at: new Date().toISOString(), placed: plan.length, overflow, minutes: used };
  writeFileSync(STATE_FILE, JSON.stringify(st));
  console.log(
    JSON.stringify({
      date,
      placed: plan.map((b) => `${b.start.slice(11, 16)} ${b.title.slice(0, 40)}`),
      overflow,
      created: result.created,
      deleted: result.deleted,
      rejected: result.rejected,
      p1: p1Ids.size,
    }),
  );
}

const [cmd, arg] = process.argv.slice(2);
const run = { context: cmdContext, save: () => cmdSave(arg), tick: cmdTick, blocks: cmdBlocks }[
  cmd
];
if (!run) {
  console.error("usage: prio.mjs context | save [file] | tick | blocks");
  process.exit(2);
}
run().catch((e) => {
  console.error(String(e.message || e));
  process.exit(1);
});
