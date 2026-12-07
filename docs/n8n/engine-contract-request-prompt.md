# Prompt for the n8n workflow agent: report the engine's real API

Copy everything below the line into the n8n workflow-creation agent, and paste its full answer back to the dashboard developer.

---

You built the routing engine (`DASH · Engine`, `DASH · Engine API`, `DASH · util · engine core`, `DASH · util · engine run`, `DASH · util · engine hourly`). The dashboard developer is now building the screens that show it, and needs the **real, as-built API**, not the spec. Do not build or change anything in this task except the two small fixes at the end. Report what exists.

## Rules for this task

- **Read only.** You may call these endpoints: `engine/status`, `signals/list`, `signals/get`, `cards/list`, `delegations/list`, `rules/list`, `digests/list`, `survey/get`, `team/list`.
- **Do not call** `engine/run`, `cards/act`, `rules/delete`, `rules/add`, `rules/reset`, `survey/import`, `team/set`, or `security/emergency-lock`. For the ones you may not call, copy the real response from your earlier tests, or read it off the workflow's final Respond node and say which you did.
- Redact email addresses, names and email text if you wish, but **keep every key and the type of every value**. Paste the raw JSON, not a description of it.
- If something in the spec was not built, or was built differently, say so plainly.

## 1. Real sample responses (raw JSON, full envelope with `meta`)

1. `engine/status`, with `{ "tz": "<tz>", "focus": "everything" }`.
2. `signals/list` with `{ "range": "today", "limit": 5 }`. Include at least one item of each `priority` value that currently exists in the data (say which are missing).
3. `signals/list` with `{ "range": "week", "priority": ["P1"], "limit": 2 }` and then again with the `cursor` from the first response, to show paging.
4. `signals/get` for (a) one `P3` signal that was delegated and (b) one signal settled by a pre-gate. Show the `facts` and the working `log` in full.
5. `cards/list` with `{ "status": "pending", "limit": 20 }`: **one example of every `kind` that currently exists**, with the full `payload`. Then `{ "status": "history", "limit": 3 }`.
6. `cards/act`: the real response from your earlier successful test, plus the real error bodies for "already decided", "decision not valid for this card kind", and "unknown id" (from your tests, or read off the workflow).
7. `engine/run`: the response from the last run (from your tests), with how long it took.
8. `delegations/list`, `rules/list`, `digests/list` (say if empty).
9. `survey/get` and `team/list`.

## 2. The exact values, as implemented

List every allowed value, taken from the workflows, not from the spec:

- `priority` values on signals.
- Card `kind` values, and for each kind: the `decision` values `cards/act` accepts, the fields of `payload`, and what `cards/act` does for each decision (what it creates in Twenty, what it sends by email, which table rows it changes).
- Card `status`, delegation `status`, `mode`, and the one-tap `reason` values.
- The `factors[].name` values the scoring can produce (so the dashboard can label them), and the `log[].step` names.
- `engine/status.sources[].source` values.

## 3. Behaviour I need to know

Answer each in one or two lines:

1. **Focus.** Does `signals/list` or `cards/list` apply `focus`? Is there a `focus` field on signals?
2. **Paging.** Default and maximum `limit`; the `cursor` format; whether `counts` are for the whole range or the page.
3. **Time.** Time zone and format of every datetime field. Does `range: "today"` use the request `tz`?
4. **Money.** What currency are `budget.*` numbers in (the survey currency or USD)? Are caps and spend in the same unit?
5. **Links.** Is `taskUrl` always present when `taskId` is? Is `url` the Gmail link for every signal?
6. **After a card decision.** Which fields of a signal change (priority, taskId, delegatedTo, cardId)? Is a decided card removed from `cards/list pending` immediately?
7. **Re-scoring.** If a signal is re-scored hourly and its priority changes, what happens to its pending card?
8. **No survey.** What do `engine/status` and `signals/list` return before any survey has been imported?
9. **Lookup.** Can signals be fetched by `taskId` or by `threadId`? If not, can you add that filter?
10. **Counts.** Exactly how `priority1.open`, `priority1.delegatedAwaitingAcknowledgement` and `priority1.cleared` are computed.
11. **Latency.** Typical response time of each read endpoint on the current data, in milliseconds.
12. **Run size.** How many emails does one `engine/run` process now, how long does it take, and is the 15-minute schedule affected if a manual run is in progress?
13. **Errors.** The `error.code` values each endpoint can return, and whether a locked dashboard returns 423 like the others.
14. **Auth.** Confirm every endpoint under `dash/` requires `X-Dashboard-Key` and returns 401 or 403 without it.

## 4. A one-page summary table

Finish with a table: **path | request fields (required or optional, type, default) | response `data` fields | errors**, for all of: `survey/import`, `survey/get`, `team/set`, `team/list`, `engine/run`, `engine/status`, `signals/list`, `signals/get`, `cards/list`, `cards/act`, `delegations/list`, `rules/list`, `rules/delete`, `rules/add`, `rules/reset`, `digests/list`.

## 5. Two small fixes (allowed in this task)

1. The digest's "next meeting" must ignore all-day calendar entries (for example the all-day "Office" entry).
2. Cap one engine run at **25 new emails** so `engine/run` stays under 60 seconds (the dashboard waits 60 seconds). Say what the backlog does after the cap (it must continue on the next 15-minute run).

Report which fixes you made and show the new `engine/run` response and its timing.

## 6. Anything you would change

Finish with a short list of anything in the engine API you think will trip up a dashboard developer: missing fields, inconsistent naming, values that can be null, anything that depends on the survey or team data being present.
