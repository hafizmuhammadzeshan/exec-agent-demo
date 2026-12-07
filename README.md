# Personal dashboard

A white-label personal dashboard: one calm place to see what your connected apps (calendar, tasks, email, files, agents) know about today. Next.js 16 (App Router) · React 19 · TypeScript (strict) · TanStack Query · plain CSS from the design system.

## Run it

```bash
pnpm install
cp .env.example .env.local   # then set OWNER_NAME and DASHBOARD_API_KEY
pnpm dev                     # http://localhost:3000
```

Needs Node ≥ 20.9 (`.nvmrc` pins 24) and pnpm.

## White-label

The owner's name comes from **one** variable, `OWNER_NAME`. `next.config.ts` exposes it to the client as `NEXT_PUBLIC_OWNER_NAME`, so **restart `pnpm dev` (or rebuild) after changing it**. Optional `PRODUCT_NAME` sets the name used in sentences; it defaults to the owner's name.

Everything that shows a name reads it through `useBrand()` (sidebar, greeting, Settings copy, `document.title`, favicon). Never hard-code a name: `pnpm check:brand` fails if `jstack` appears in `src`. A missing `OWNER_NAME` renders "Your dashboard", a "·" monogram and no greeting.

## Data: n8n through a server proxy

All data comes live from the n8n dashboard API. There is no mock or sample data in the app.

```
browser ──POST /api/dash/<path>──▶ Next.js proxy ──POST ${N8N_BASE_URL}/dash/<path>──▶ n8n
                                   (adds X-Dashboard-Key)
```

| Env var (server only)       | Purpose                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `N8N_BASE_URL`              | e.g. `https://n8n.example.com/webhook`                                                                    |
| `DASHBOARD_API_KEY`         | Sent as `X-Dashboard-Key`. Never reaches the browser                                                      |
| `DASHBOARD_UNLOCK_PASSWORD` | Opens the dashboard again after an emergency lock (exactly 8 characters). Checked here, never sent to n8n |

- **Proxy** (`src/app/api/dash/[...path]/route.ts`, logic in `src/lib/dash/proxy.ts`): forwards only the paths in `src/lib/dash/endpoints.ts` (anything else is 404), passes n8n's status and JSON through unchanged, never caches, and applies the per-endpoint timeouts (60 s inbox scan, lock and resume, 30 s find and capture, 15 s the rest). A 401/403 or non-JSON answer becomes `{ ok:false, error:{ code:"AUTH" } }`. It also refuses non-JSON and cross-site posts, so a malicious page can't trigger the emergency lock.
- **Client** (`src/lib/dash/client.ts`): `dashApi(path, body)` adds `tz` and `focus`, parses the `{ ok, data, meta }` envelope and throws a typed `DashError`.
- **Hooks** (`src/lib/dash/hooks.ts`): one TanStack Query hook per endpoint, with the stale times, polling, retry policy, cursor pagination and optimistic updates described in the spec. Query keys include every param, the time zone and (for focus-aware endpoints) the focus.
- **Global state:** the focus filter (`lib/dash/focus.ts`), the locked screen (`lib/dash/lock.ts`, `components/shell/LockGate.tsx`; any 423 locks the whole UI and stops polling) and integration status (loaded once; widgets for an unconnected source show "Not connected yet" without asking).
- **Types:** `src/types/dash.ts`.

### Emergency lock, unlock and resume

The lock unpublishes the agents' workflows and sets n8n's locked flag; credentials and OAuth connections are left alone. Getting back is two deliberate steps, so a stolen tab or a leaked URL can't undo it:

1. **Unlock** (the locked screen): type the password from `DASHBOARD_UNLOCK_PASSWORD`. The proxy checks it (constant-time; 5 wrong tries pause attempts for 5 minutes, doubling up to an hour, kept in memory) and only then asks n8n to clear the flag with `confirm: "UNLOCK"`. `security/unlock` is not in `ENDPOINTS`, so it can't be forwarded without that check. The dashboard opens, but the agents stay off.
2. **Resume** (the "Agents are paused" screen): one button, `security/resume`, publishes exactly the workflows the lock unpublished. Any that fail are named and stay waiting for a second tap.

While agents are paused, n8n answers 404 "webhook not registered" for their endpoints; the proxy turns that into `NOT_FOUND` from `n8n`, and the client then re-asks `security/status`, so a lock from another device still flips this one's screen. The n8n side is specified in `docs/n8n/unlock-prompt.md`.

If the key is missing or wrong, every widget shows an inline error (in development: "Dashboard key is wrong").

## WhatsApp (read-only)

Gmail is **draft-only**: a reply is saved as a Gmail draft and you send it from Gmail. The dashboard has no send button for mail, and its proxy refuses a `send` decision.

WhatsApp is **read-only**: the dashboard never sends a WhatsApp message, and no code path exists that could (the WAHA client has no send call, and the chat window has no composer). The **WhatsApp** tab (`/whatsapp`) is where you link it: **Link WhatsApp** shows a QR code to scan (WhatsApp, Linked devices). Once linked, your chats are listed on the left and the open conversation on the right, as text only. Settings has a row that opens the tab.

Incoming messages also go to the EA: the webhook passes each message's text to n8n (`whatsapp/ingest`), and if it implies a task the EA files a proposal in **Needs you**. You approve it there; nothing is created on its own, and nothing is written back to WhatsApp. The n8n side is in `docs/n8n/whatsapp-task-suggestions-prompt.md`.

The EA chat panel is separate from WhatsApp (it talks to your EA, not to your contacts).

```
browser ──POST /api/whatsapp/<session|connect|qr|logout|chats|messages>──▶ Next.js ──X-Api-Key──▶ WAHA
WAHA ──signed POST /api/whatsapp/webhook──▶ Next.js ──▶ n8n whatsapp/ingest (text only) ──▶ Needs you proposal
```

Linking also turns on WAHA's chat store (NOWEB engine) so chats can be listed; it keeps messages from now on, not your full history.

| Env var (server only) | Purpose                                                                        |
| --------------------- | ------------------------------------------------------------------------------ |
| `WAHA_BASE_URL`       | WAHA server, e.g. `https://waha.example.com` (no `/api`). Empty = WhatsApp off |
| `WAHA_API_KEY`        | WAHA's API key, sent as `X-Api-Key`                                            |
| `WAHA_SESSION`        | Optional, default `default` (the only one WAHA Core supports)                  |
| `WAHA_WEBHOOK_URL`    | Optional. Public URL of `/api/whatsapp/webhook`, reachable from WAHA           |
| `WAHA_WEBHOOK_SECRET` | Optional, required with the URL. HMAC key WAHA signs events with               |

If the dashboard sits behind Basic Auth or Cloudflare Access, let `/api/whatsapp/webhook` through (it checks the signature itself).

## Routing engine screens

The agent sorts every email (who owns it, how much it matters) in n8n. The dashboard shows the result and takes the owner's decisions. Nothing about the rules lives in the browser: it only receives scores, reasons and what was done.

| Where                | What it shows                                                                                               | Endpoints                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Today → Decisions    | What the agent is asking: delegate or keep, confirm priority, link to a task, save a drafted reply to Gmail | `cards/list`, `cards/act`, `engine/status` |
| Signals              | Every sorted email with urgency, importance, the factors and the agent's working log                        | `signals/list`, `signals/get`              |
| Settings → Sources   | Each source's last successful read, and a **Run now** button                                                | `engine/status`, `engine/run`              |
| Settings → AI budget | Spend against the daily, urgent-work and monthly caps, rules-only mode, and setting the caps                | `engine/status`, `engine/budget`           |

The engine's endpoints answer with the bare body and `{ error: { code, message } }`, not the usual `{ ok, data, meta }`. The server proxy wraps them (`normaliseEngineBody` in `src/lib/dash/proxy.ts`), so the app and the Claude connector see one format. A response that already has `ok` is passed through, so this becomes a no-op if n8n adds the envelope.

Before the survey is imported the screens say "The agent has no rules yet" instead of showing empty lists. See `docs/survey/README.md` for loading it.

## Priorities and the EA chat (OpenClaw agent)

An OpenClaw agent (Claude Haiku) ranks every open task **P1–P4** with a one-line reason and next step, re-planning within 5 minutes of a new task, sorted email or calendar change and hourly in working hours. It writes Twenty's agent fields through n8n (`DASH · Priorities`) and time-blocks the Priority 1 tasks into the calendar (`DASH · Agent blocks`, only events it marked itself, never meetings).

| Where                    | What it shows                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Today → Priority 1 today | The agent's P1 tasks in order with their reason; "Your Priority 1 tasks are cleared" when none are left                                                                                                |
| Tasks                    | Each row's priority, e.g. `P1 · Twenty`                                                                                                                                                                |
| Signals                  | Beside the engine's score, the agent's final priority for the task an email became                                                                                                                     |
| Ask your EA (every page) | Chat with the EA, no password (rate-limited to 20 messages a minute). It has no tools: it answers, saves preferences, re-plans, or queues a dashboard change for the coder, which opens a pull request |

`priorities/list` is a normal read endpoint. `assistant/ask` is handled in the proxy itself: not in `ENDPOINTS`, rate-limited, no password.

## Claude (MCP)

`/api/mcp` is an MCP server (Streamable HTTP, stateless) that lets the owner use this dashboard from Claude through a custom connector: ask "what is my day looking like?" and it answers from the same data as Today; say "move the quote to Friday" or "approve that reply" and it acts, as the dashboard's buttons do. Reads go through an allow-list of read endpoints (`src/lib/mcp/tools.ts`), actions through their own allow-list (`src/lib/mcp/write-tools.ts`). It can never lock, unlock or resume the dashboard, and email stays draft-only (the proxy refuses "send"). Set `MCP_READ_ONLY=1` to turn the actions off. The OpenClaw agent's `dashboard-mcp` skill only ever calls the read tools.

| Tool                   | Reads                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `get_my_day`           | Today's calendar, next tasks, decisions waiting, email digest, Priority 1 status                                |
| `get_calendar`         | Events for today, 3 days, week or month                                                                         |
| `list_tasks`           | Tasks by preset (next days, waiting, delegated, ...), open or done                                              |
| `waiting_on`           | What the owner is waiting on from others                                                                        |
| `needs_you`            | Pending decisions, or the recent history                                                                        |
| `inbox_digest`         | Email summary, important email, suggested tasks, drafted replies                                                |
| `find`                 | Search across email, calendar, tasks, notes, memory and files                                                   |
| `get_glance`           | Headline numbers (sensitive values stay hidden)                                                                 |
| `get_priorities`       | The agent's Priority 1 list and every open task ranked P1–P4 with reasons                                       |
| `recent_captures`      | Latest notes                                                                                                    |
| `get_agent_decisions`  | What the agent is waiting for you to decide (delegate or keep, confirm, reply ready)                            |
| `list_sorted_email`    | Email the agent sorted: who from, what it decided, why, who it was delegated to                                 |
| `get_settings`         | Time zone, quiet hours, autonomy, Needs you schedule, task window                                               |
| `list_assistant_rules` | The standing rules the owner gave the assistant                                                                 |
| `list_delegations`     | Who has what: delegated tasks, picked up or not, due, next chase                                                |
| `get_setup`            | Everything the agent is set up with: survey (goals, tiers, VIPs, threshold, departments, hours), team, settings |

| Action                                                               | Does                                                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_task`, `update_task`, `complete_task`                        | Add (title, due, notes), change (title, due, status) and complete tasks                                                                                                     |
| `answer_decision`                                                    | Answer the agent's decision cards, only with that card's own answers                                                                                                        |
| `answer_needs_you`                                                   | Approve or reject what the assistant prepared                                                                                                                               |
| `act_on_suggested_task`, `act_on_draft_reply`                        | Accept tasks the digest suggested; save a drafted reply as a draft (never sent)                                                                                             |
| `check_email_now`, `sort_email_now`                                  | Scan email now; run the routing engine now                                                                                                                                  |
| `capture_note`, `close_the_day`                                      | Capture to Brain; the end-of-day note                                                                                                                                       |
| `add_assistant_rule`, `remove_assistant_rule`                        | The assistant's standing rules                                                                                                                                              |
| `update_settings`                                                    | Time zone, quiet hours, autonomy, task window                                                                                                                               |
| `ask_assistant`, `replan_priorities`                                 | Talk to the assistant (OpenClaw); re-rank priorities now                                                                                                                    |
| `add_signal`                                                         | Bring items from another connector (Xero, HubSpot ...) into the priorities; needs `DASH · Intake` ([ops/signals-intake](ops/signals-intake/README.md))                      |
| `delegate_task`                                                      | Hand a task to someone on the team list: delegated signal, chase, "Task for you" draft; needs `DASH · Delegate` (same installer)                                            |
| `schedule_meeting`, `move_meeting`, `cancel_meeting`, `send_invites` | Book, move and cancel meetings in Google Calendar; asks first on a clash or in quiet hours; guests invited only on `send_invites`; needs `DASH · Meetings` (same installer) |
| `make_room_for_urgent`, `undo_urgent`                                | A Priority 1 that needs a call: one card moves the next meeting in the hour and holds the slot; undo puts it back; needs `DASH · Urgent` (same installer)                   |
| `update_setup`, `set_team_member`, `remove_team_member`              | Set the agent up through prompts: change part of the survey (merged, checked by the server, then a re-plan) and the team list                                               |

```
Claude ──POST /api/mcp (Bearer MCP_API_KEY)──▶ Next.js ──X-Dashboard-Key──▶ n8n (read + action allow-lists)
```

**Turn it on:** set `MCP_API_KEY` (server env, 32+ characters; the endpoint refuses everything while it is empty), redeploy, then in Claude add a custom connector pointing at `https://<your-domain>/api/mcp`.

- Claude Code, Claude Desktop, or a connector with a request-header field: send `Authorization: Bearer <MCP_API_KEY>`.
- claude.ai custom connectors that only take a URL: use `https://<your-domain>/api/mcp?key=<MCP_API_KEY>`. The key is then part of the URL, so keep that URL private and rotate the key if it leaks.
- Let `/api/mcp` through any Basic Auth or Cloudflare Access in front of the dashboard (it checks the key itself), or Claude's requests are blocked.

## Deploy (Docker / Dokploy)

The repo has a multi-stage `Dockerfile` (Next.js standalone output, runs as a non-root user, health check on `/`).

```bash
docker build --build-arg OWNER_NAME="Alex Morgan" -t personal-dashboard .
docker run -p 3000:3000 \
  -e N8N_BASE_URL=https://n8n.example.com/webhook \
  -e DASHBOARD_API_KEY=... \
  personal-dashboard
```

| Where                     | Variables                                                                                 | Why                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Build args** (build)    | `OWNER_NAME`, `PRODUCT_NAME` (optional), `NEXT_PUBLIC_TWENTY_URL` (optional)              | Next inlines these into the client bundle, so **changing one means redeploying (rebuilding)** |
| **Environment** (runtime) | `N8N_BASE_URL`, `DASHBOARD_API_KEY`, `DASHBOARD_UNLOCK_PASSWORD`, `WAHA_*`, `MCP_API_KEY` | Read by the server on every request. Never put a key in a build arg, which would bake it in   |

**Dokploy:** create an _Application_ from this GitHub repo, branch `main`, **Build Type = Dockerfile** (path `./Dockerfile`, context `.`). Put the two runtime variables in _Environment_ and the build variables in the build-args (build-time) section. The container listens on port **3000**; add your domain there.

> **Protect it.** The dashboard has no login of its own: anyone who can open the URL can read your data and use the proxy, including the emergency lock. Put it behind access control before exposing it, for example Dokploy's Basic Auth (Security tab), Cloudflare Access, or a VPN such as Tailscale.

CI builds this image and smoke-tests it on every push (the `docker` job in `.github/workflows/ci.yml`).

## Scripts

| Command       | What it does                                                           |
| ------------- | ---------------------------------------------------------------------- |
| `pnpm dev`    | Dev server (Turbopack)                                                 |
| `pnpm build`  | Production build                                                       |
| `pnpm check`  | typecheck + lint + format check + brand check + unit tests             |
| `pnpm test`   | Vitest unit/component tests                                            |
| `pnpm e2e`    | Playwright against a **fake n8n** (`e2e/fake-n8n`), never the real one |
| `pnpm format` | Prettier                                                               |

`pnpm e2e` builds the app and starts a local fake n8n on :4100 that speaks the same envelope and can be put into any situation (locked, not connected, failing, slow). The real emergency-lock endpoint is never called by tests. A pre-commit hook (Husky + lint-staged) lints and formats staged files, and CI (`.github/workflows/ci.yml`) runs everything.

## Layout

```
design-system/        Handoff folder (tokens.css, bundle.css, README, reference screenshots)
src/app/              Routes: (app)/ = Today (/), tasks, brain, life, agents, find, settings; api/dash proxy, api/whatsapp
src/components/ui/    The design-system components, typed, keeping pd-* class names
src/components/shell/ AppShell, PageFrame, LockGate, Theme/Toast/Query providers
src/components/views/ One client view per page, plus WidgetState (loading / not connected / error)
src/lib/dash/         Proxy, client, hooks, settings patching, formatting
src/lib/whatsapp/     WAHA client, /api/whatsapp actions, webhook signature check (read-only)
src/types/dash.ts     Every request and response type
e2e/                  Playwright specs and the fake n8n
```

## Design-system notes

- `design-system/components/bundle.css` is the original with one change: the Google Fonts `@import` was removed. Fonts (Newsreader, Geist, Geist Mono) are self-hosted through `next/font`, so the browser makes no third-party requests.
- Do **not** add a global `box-sizing: border-box` reset. The design system's rows rely on the default content-box; a reset shrinks task rows from 76px to 52px and Today stops matching `reference/today-dark.png`.
- Theme: `data-theme="dark|light"` on `<html>`, set before first paint by an inline script. Dark is the default; Settings offers Auto / Light / Dark.
- Sidebar: collapsible icon rail, drag-to-resize (200–400 px), hover to peek; state on `<html data-sidebar>` and `--sidebar-expanded`.
