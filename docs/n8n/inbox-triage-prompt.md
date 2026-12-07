# Prompt for the n8n workflow agent: Inbox triage

Copy everything below the line into the n8n workflow-creation agent.

---

Build two new n8n workflows for the personal dashboard's **Inbox** feature. They read Gmail on a schedule, write an overall summary of recent email, and propose tasks found in email for the owner to approve. On approval the task is created in Twenty CRM. On rejection the suggestion is dropped.

Follow the same conventions as the existing `DASH · *` workflows on this instance. Open **`DASH · Today`** (id `czmAgTe0K3Lf5w4L`) and **`DASH · Tasks`** (id `WspkowsiE6URhX5U`) first and copy their patterns exactly: the `Settings` data-table read, the `Prep` code node with `gate()`, `ok()`, `fail()` and `stop()`, the `Valid?` IF, the `Respond to Webhook` node returning `{{ JSON.stringify($json.body) }}` with `responseCode = {{ $json.status }}`, and `onError: continueRegularOutput` on every HTTP node, with errors mapped through `connErr()`.

**Do not modify any existing workflow.** Never call the `security/emergency-lock` webhook.

## Things that already exist (reuse them, don't create new ones)

| What                                    | Name                                                                                                       | ID                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------ |
| Webhook header auth (`X-Dashboard-Key`) | credential `Dashboard API Key` (httpHeaderAuth)                                                            | `3STrUUs1EwM4v6sR` |
| Gmail                                   | credential `Gmail account` (gmailOAuth2)                                                                   | `V8bY4uE6jisWNve1` |
| Twenty CRM REST                         | credential `Dashboard Twenty` (httpBearerAuth)                                                             | `1gCp5jGVGtCCvHwk` |
| LLM (LiteLLM, OpenAI-compatible)        | credential `Dashboard LiteLLM` (httpBearerAuth)                                                            | `YI0FgL0N8BhoP3Cb` |
| LLM endpoint                            | `POST https://litellm.example.com/v1/chat/completions`, model `au.anthropic.claude-sonnet-5`               |                    |
| Settings table                          | `dash_settings` (row `key = "main"`, JSON in `value_json`: `timezone`, `locked`, `integrations.twentyUrl`) | `8eilnpEfUuvpu1rR` |
| EA rules table                          | `dash_ea_rules` (column `text`): the owner's standing instructions                                         | `PiVfJBx4AAMpvhkb` |
| Decisions log table                     | `dash_decisions` (`needs_you_id`, `title`, `decision`, `via`, `decided_at`)                                | `GSMlPtmXzKzM33bH` |
| Focus resolver sub-workflow             | `DASH · util · resolve focus`: input `{batch:[{source, attrs, ...}]}`, returns the batch with `focus` set  | `DPuljNzvcI366olW` |

The Twenty base URL is `settings.integrations.twentyUrl` (strip trailing slashes). Tasks are created with `POST {twentyUrl}/rest/tasks`, exactly like `DASH · Tasks` → `Prep · write` / `Write Twenty Task`.

## New data tables

Create these three tables. Every column is a string unless marked otherwise.

**`dash_inbox_emails`**: one row per email the scan has classified.
`message_id`, `thread_id`, `from_name`, `from_email`, `subject`, `received_at` (dateTime), `importance` (`high` | `normal` | `low`), `category`, `summary`, `reason`, `focus` (`personal` | `family` | `work` | empty), `url`, `scanned_at` (dateTime)

**`dash_inbox_suggestions`**: one row per suggested task.
`message_id`, `thread_id`, `title`, `due` (`YYYY-MM-DD` or empty), `focus`, `notes`, `reason`, `email_from`, `email_subject`, `email_received_at` (dateTime), `email_url`, `status` (`pending` | `approved` | `rejected` | `expired`), `twenty_task_id`, `twenty_task_url`, `decided_at` (dateTime)

**`dash_inbox_digest`**: exactly two rows, keyed by `range` (`today`, `3days`).
`range`, `summary`, `highlights_json` (JSON array of strings), `window_start` (dateTime), `window_end` (dateTime), `generated_at` (dateTime), `scanned_at` (dateTime), `last_error` (empty when the last scan succeeded)

## Workflow 1: `DASH · util · inbox scan`

Triggers: a **Schedule Trigger every 30 minutes**, and an **Execute Workflow Trigger** (so workflow 2 can run it on demand and wait for it). Activate it. Description: "Inbox triage: classifies new Gmail from the last 3 days with the LLM, stores important emails and suggested tasks, and rebuilds the Today and 3-day digests."

Steps:

1. **Settings.** Read `dash_settings`. If `locked` is true, stop without doing anything. Use `timezone` (default `Asia/Karachi`) for all date logic.
2. **Who the owner is.** `GET https://gmail.googleapis.com/gmail/v1/users/me/profile` (Gmail credential) → `emailAddress`. Tell the LLM this is "the owner".
3. **List recent mail.** `GET https://gmail.googleapis.com/gmail/v1/users/me/messages` with `q = in:inbox -from:me newer_than:3d -category:promotions -category:social` and `maxResults = 100`.
4. **Skip what's done.** Read `dash_inbox_emails` and drop message ids already stored. Keep at most the **40 newest** new ids per run. The next run picks up the rest.
5. **Fetch each new message.** `GET .../users/me/messages/{id}?format=full`. Extract From (split into name and email), Subject, To, Cc, `internalDate` → `received_at` (ISO in tz), whether a `List-Unsubscribe` header exists (a newsletter hint), and the plain-text body. Use the `text/plain` part (base64url-decode it); if there isn't one, strip tags from `text/html`. Collapse whitespace and cut it to 3000 characters. Gmail link: `https://mail.google.com/mail/u/0/#inbox/{threadId}`.
6. **Classify with the LLM** in batches of 10 emails, one call per batch. System prompt:

   > You triage email for a busy person ("the owner", address {ownerEmail}). It is {now} ({tz}). The owner's standing rules: {EA rules, one per line, or "none"}.
   > For each email return JSON only, shaped `{"emails":[{"id","importance","category","summary","reason","tasks"}]}`:
   >
   > - `importance`: "high" if the owner should see it today (a direct request or question to them, a deadline, money or a contract, a meeting change, something from a person they work or live with that needs a reply), "low" for newsletters, marketing, automated notifications and receipts, otherwise "normal".
   > - `category`: one of action, reply_needed, meeting, finance, fyi, personal, newsletter, notification, other.
   > - `summary`: what the email is about, at most 20 words, plain text.
   > - `reason`: for high only, why it matters, at most 12 words; otherwise null.
   > - `tasks`: 0 to 2 tasks, **only** when the email asks or assigns the owner to do something concrete, or the owner committed to something in the thread. Never for newsletters, marketing or notifications. Each task: `title` (imperative, at most 80 characters, e.g. "Send Kev the signed Q4 budget"), `due` (YYYY-MM-DD if the email states or clearly implies a date, else null), `focus` (personal, family, work or null), `notes` (at most 300 characters of context the owner needs to do it).
   >   Do not invent facts that are not in the email.

   User message: the batch as a numbered list of `id`, from, to, cc, subject, received, newsletter yes/no, body. Parse the reply with the same `parseJ()` helper the other workflows use (it strips code fences). If a batch fails, skip it and set `last_error = "Classifier failed: <message>"`. Don't store those emails, so they're retried next run.

7. **Focus.** Run the focus resolver with `{source:"gmail", attrs:{email: from_email}}` per email. Use its focus when set, otherwise the LLM's.
8. **Store.** Insert each classified email into `dash_inbox_emails`. For each task, insert a `pending` row into `dash_inbox_suggestions`, **unless** a row with the same `thread_id` and the same lower-cased title already exists in any status.
9. **Expire.** Set `status = expired` on `pending` suggestions whose `email_received_at` is more than 7 days old.
10. **Digests.** Only when this run stored new emails, or the stored `today` digest's `window_start` is not today's local midnight, rebuild both digests with **one** LLM call:
    - windows: `today` = local midnight → now; `3days` = local midnight two days ago → now.
    - input: every `dash_inbox_emails` row in the 3-day window (from, subject, summary, importance, category, received_at), each marked whether it is in today's window.
    - system prompt: "Write a short briefing of the owner's inbox for two windows. Return JSON only: `{"today":{"summary","highlights"},"3days":{"summary","highlights"}}`. `summary`: 2 to 4 plain sentences, what the mail was like overall and what needs the owner. `highlights`: up to 5 short lines (at most 14 words each), most important first. No greetings, no markdown. If a window has no email, use summary null and highlights []."
    - upsert the two `dash_inbox_digest` rows (`summary`, `highlights_json`, `window_start`, `window_end`, `generated_at`).
11. **Finish.** On every run that reached Gmail, set `scanned_at = now` on both digest rows. Set `last_error` to empty on success, or to a short reason when Gmail or the LLM failed. A Gmail auth failure is `"Gmail is not connected"`.
12. **Return** `{ scannedAt, newEmails, newSuggestions, error }` as the last node's output, so workflow 2 can report it.

Don't let two runs overlap: if a run starts while another is still going (for example, check an `in_progress_since` field on the `today` digest row that is less than 5 minutes old), return `{ scannedAt: <previous>, newEmails: 0, newSuggestions: 0, error: null }` immediately.

## Workflow 2: `DASH · Inbox`

Three **POST** Webhook triggers with Header Auth (`Dashboard API Key`), `responseMode = responseNode`, paths `dash/inbox/digest`, `dash/inbox/scan` and `dash/inbox/act`. One shared Settings read → Prep (with `gate()`, which rejects locked, bad `tz` and bad `focus` exactly like the others) → route by endpoint → Respond. Activate it. Description: "Personal dashboard API: inbox/digest, inbox/scan, inbox/act (Gmail triage + suggested tasks → Twenty). POST + X-Dashboard-Key, {ok,data,meta} envelope."

Every response uses the standard envelope: `{ok:true, data, meta:{fetchedAt, source, nextCursor:null}}` or `{ok:false, error:{code, message, source?}}` with the usual status codes (`BAD_REQUEST` 400, `NOT_FOUND` 404, `LOCKED` 423, `NOT_CONNECTED` 502, `UPSTREAM_ERROR` 502, `INTERNAL` 500). All datetimes are ISO with offset in the request's `tz`.

### `inbox/digest`

Request body: `{ "tz": "Asia/Karachi", "focus": "everything", "range": "today" }`. `range` is `today` (the default) or `3days`; anything else is `BAD_REQUEST "range must be today or 3days"`.

Reads only the data tables (never Gmail or the LLM), so it's fast. Response `data`:

```json
{
  "range": "today",
  "window": { "start": "2026-10-08T00:00:00+05:00", "end": "2026-10-08T14:32:00+05:00" },
  "scannedAt": "2026-10-08T14:30:00+05:00",
  "summary": "A busy morning: 23 emails, mostly project updates. Kev needs the signed Q4 budget by Friday and the dentist moved your appointment.",
  "highlights": ["Kev needs the signed Q4 budget by Friday", "Dentist moved to Thursday 15:00"],
  "counts": { "total": 23, "important": 4, "suggested": 2 },
  "important": [
    {
      "id": "18f2a…",
      "threadId": "18f29…",
      "from": "Kev Patel",
      "subject": "Q4 budget sign-off",
      "summary": "Asks you to sign and return the Q4 budget before Friday's board meeting.",
      "reason": "Deadline Friday, needs your signature",
      "receivedAt": "2026-10-08T09:12:00+05:00",
      "focus": "work",
      "url": "https://mail.google.com/mail/u/0/#inbox/18f29…"
    }
  ],
  "suggestions": [
    {
      "id": "12",
      "title": "Send Kev the signed Q4 budget",
      "due": "2026-10-10",
      "dueLabel": "Fri",
      "focus": "work",
      "notes": "Board meeting Friday; Kev needs the PDF signed.",
      "reason": "Kev asked you directly",
      "createdAt": "2026-10-08T09:30:00+05:00",
      "email": {
        "id": "18f2a…",
        "threadId": "18f29…",
        "from": "Kev Patel",
        "subject": "Q4 budget sign-off",
        "receivedAt": "2026-10-08T09:12:00+05:00",
        "url": "https://mail.google.com/mail/u/0/#inbox/18f29…"
      }
    }
  ]
}
```

Rules:

- `window`, `summary` and `highlights` come from the `dash_inbox_digest` row for `range`. If there's no row yet: `scannedAt` null, `summary` null, `highlights` [], and the window is computed (today: local midnight → now; 3days: local midnight two days ago → now).
- `important`: `dash_inbox_emails` rows in the window with `importance = high`, newest first, **max 10**, after the focus filter.
- `suggestions`: **all `pending`** `dash_inbox_suggestions` rows (not limited to the window), newest email first, after the focus filter. `id` is the row id as a string. `dueLabel` uses the exact `dueLabel()` function from `DASH · Tasks` → `Prep · read` (Today, Tomorrow, weekday within 6 days, else "13 Feb"), or null.
- Focus filter: when `focus` isn't `everything`, keep only items whose focus equals it. Items with no focus only show under `everything` (the same `keepFocus()` as the other workflows). `summary` and `highlights` are not filtered.
- `counts.total` = emails in the window after the focus filter; `counts.important` = high ones in the window after the filter (before the 10 cap); `counts.suggested` = `suggestions.length`.
- If the digest row's `last_error` is set, add `meta.warning = "Last inbox scan failed: <last_error>"`.
- `meta.source = "gmail"`.

### `inbox/scan`

Request body: `{ "tz": "…" }`. Runs workflow 1 through Execute Workflow with **wait for completion** and returns:

```json
{ "scannedAt": "2026-10-08T14:32:00+05:00", "newEmails": 6, "newSuggestions": 1 }
```

If the scan's `error` says Gmail isn't connected, respond `NOT_CONNECTED` with source `gmail`. For any other error, respond `UPSTREAM_ERROR` with the message and source `gmail` or `llm`. The dashboard waits up to 60 seconds, so keep one scan under that (the 40-email cap is there for this).

### `inbox/act`

Request body: `{ "tz": "…", "id": "12", "decision": "approve" }`. `decision` is `approve` or `reject`.

- Missing `id` → `BAD_REQUEST "id is required"`. Bad `decision` → `BAD_REQUEST "decision must be approve or reject"`.
- Unknown id → `NOT_FOUND "Suggestion 12 not found"`. Status not `pending` → `BAD_REQUEST "This suggestion was already decided (approved)"`.
- **reject**: set `status = rejected` and `decided_at = now`.
- **approve**: if `twentyUrl` isn't set, respond `NOT_CONNECTED "Twenty is not connected (set integrations.twentyUrl in settings)"` with source `twenty`. Otherwise `POST {twentyUrl}/rest/tasks` (credential `Dashboard Twenty`) with:
  ```json
  {
    "title": "<title>",
    "status": "TODO",
    "dueAt": "<due at 09:00 in tz, as UTC ISO; omit when no due>",
    "focus": "<focus; omit when empty>",
    "bodyV2": {
      "markdown": "<notes>\n\nFrom email: [<email_subject>](<email_url>) from <email_from>"
    }
  }
  ```
  If Twenty fails, leave the suggestion `pending` and respond through `connErr(msg, 'Twenty', 'twenty')`. On success, read the new task id from the response (`data.createTask.id`, the same shapes `Map Task · write` handles). Set `status = approved`, `twenty_task_id`, `twenty_task_url = {twentyUrl}/object/task/{id}` and `decided_at`.
- Both decisions append to `dash_decisions`: `needs_you_id = "inbox:<id>"`, `title = "Task from email: <title>"`, `decision`, `via = "app"`, `decided_at`.
- Response `data`: `{ "id": "12", "status": "approved", "taskId": "<twenty id or null>", "taskUrl": "<url or null>" }`.

## Test it before you finish

1. Run workflow 1 once by hand. Confirm rows in `dash_inbox_emails`, sensible `importance` values, a few suggestions, and both digest rows.
2. Call `dash/inbox/digest` with `range` set to `today` and then `3days`. Call it with `focus = "work"` and check the lists filter but `summary` doesn't.
3. Call `dash/inbox/act` with `reject` on one suggestion. Then call it with `approve` on another and confirm the task appears in Twenty with the email link in its body. Call `approve` again on the same id and expect the "already decided" `BAD_REQUEST`.
4. Call `dash/inbox/scan` and confirm it returns in well under 60 seconds.
5. Call `dash/inbox/digest` without the `X-Dashboard-Key` header and expect a 401/403.

Report back with the workflow ids, the three table ids, and one real `inbox/digest` response (redact email content if you like).
