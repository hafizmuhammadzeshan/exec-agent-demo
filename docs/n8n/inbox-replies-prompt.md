# Prompt for the n8n workflow agent: draft replies

Copy everything below the line into the n8n workflow-creation agent.

---

Extend the two Inbox workflows you built earlier (`DASH · util · inbox scan` and `DASH · Inbox`) with **draft replies**. When an email is from a person who is waiting for the owner's answer, the scan drafts a reply. The dashboard shows the draft and the owner picks one of three things: save it as a **Gmail draft** (possibly edited), log a "reply later" task in Twenty CRM, or dismiss it. **Nothing is ever sent: the owner sends from Gmail.** See `gmail-draft-only-prompt.md`.

Keep every existing behaviour and response field exactly as it is. This only adds things. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Don't modify any other workflow, and never call the `security/emergency-lock` webhook.

Reuse what's already there: the `Gmail account` credential (`V8bY4uE6jisWNve1`), the `Dashboard Twenty` credential (`1gCp5jGVGtCCvHwk`), the `Dashboard LiteLLM` credential (`YI0FgL0N8BhoP3Cb`), the `dash_decisions` table (`GSMlPtmXzKzM33bH`), and the shared `gate()`, `ok()`, `fail()`, `stop()`, `connErr()` and `keepFocus()` helpers.

## New data table: `dash_inbox_replies`

One row per email that needs a reply. Every column is a string unless marked.

`message_id`, `thread_id`, `from_name`, `from_email`, `reply_to` (the address to answer: the `Reply-To` header if present, otherwise the From address), `subject`, `received_at` (dateTime), `ask` (what the sender wants, one line), `draft` (the reply body, plain text), `focus`, `email_url`, `rfc_message_id` (the email's `Message-ID` header), `rfc_references` (its `References` header, may be empty), `status` (`pending` | `drafted` | `logged` | `rejected` | `expired`), `draft_body`, `gmail_draft_id`, `twenty_task_id`, `twenty_task_url`, `decided_at` (dateTime)

## Change 1: `DASH · util · inbox scan`

1. **Fetch step.** Also extract the `Message-ID`, `References` and `Reply-To` headers from each message.
2. **Classifier.** Add two fields to each email in the LLM's JSON output, and add this to the system prompt:

   > - `needs_reply`: true **only** when a real person wrote to the owner and is waiting for the owner's answer: a direct question, a request for a decision, confirmation, information or a file, or an invitation they must accept or decline by email. false for anything automated or informational: Jira, GitHub, ClickUp or other tool notifications (including "a task was assigned to you"), stand-up or meeting notes, calendar invitations, newsletters, receipts, alerts, no-reply senders, mailing lists, and emails where the owner is only in Cc. When unsure, false.
   > - `reply`: when `needs_reply` is true, an object `{"ask","draft"}`, otherwise null. `ask`: what the sender wants from the owner, at most 20 words. `draft`: the reply the owner would send, plain text, written in the first person as the owner, in the language and tone of the email, short (usually 2 to 6 sentences). Start with a greeting using the sender's first name and end with a sign-off line, but **no name or signature after it**. Answer what was asked. Never invent facts, dates, numbers, commitments or attachments: where the owner must supply something you don't know, write a clear placeholder in square brackets, like `[confirm the date]`. Follow the owner's standing rules.

   An email can have both tasks and a reply.

3. **Store.** For each email with `needs_reply` true and a non-empty draft, insert a `pending` row into `dash_inbox_replies`, unless a row with the same `message_id` already exists, or the thread already has a `pending` row (then update that row to the newer message instead of adding a second one).
4. **Don't draft what's already answered.** Before inserting, skip the email if the owner has already sent a later message in that thread (`GET https://gmail.googleapis.com/gmail/v1/users/me/threads/{threadId}?format=minimal` and check for a later message with the `SENT` label).
5. **Expire.** Set `status = expired` on `pending` replies whose `received_at` is more than 7 days old.
6. **Return value.** Add `newReplies` (how many reply rows this run inserted) next to `newEmails` and `newSuggestions`.

Keep a scan under 60 seconds. The draft is written in the same LLM call as the classification, so don't add a second call per email.

## Change 2: `DASH · Inbox`

### `inbox/digest`: two additions to `data`

```json
{
  "counts": { "total": 23, "important": 4, "suggested": 2, "replies": 1 },
  "replies": [
    {
      "id": "7",
      "threadId": "18f29…",
      "from": "Kev Patel",
      "fromEmail": "kev@example.com",
      "subject": "Q4 budget sign-off",
      "ask": "Wants to know if Friday works for the budget sign-off call.",
      "draft": "Hi Kev,\n\nFriday works for me. Shall we say [confirm the time]?\n\nBest,",
      "receivedAt": "2026-10-08T09:12:00+05:00",
      "focus": "work",
      "url": "https://mail.google.com/mail/u/0/#inbox/18f29…"
    }
  ]
}
```

- `replies`: **all `pending`** rows of `dash_inbox_replies` (not limited to the window), newest email first, after the same focus filter as `suggestions`. `id` is the row id as a string. `from` is the sender's name (or the address when there's no name).
- `counts.replies` = `replies.length`. Everything else in the response stays as it is.

### `inbox/scan`: add `newReplies` to `data`

```json
{ "scannedAt": "…", "newEmails": 6, "newSuggestions": 1, "newReplies": 2 }
```

### New webhook: `POST dash/inbox/reply/act`

Same Header Auth, Settings read, `gate()` and Respond pattern as the other inbox webhooks.

Request body: `{ "tz": "…", "id": "7", "decision": "draft", "body": "Hi Kev,\n\nFriday at 10 works.\n\nBest," }`

- `decision` is `draft`, `log` or `reject`; anything else (including `send`) → `BAD_REQUEST "decision must be draft, log or reject"`. Missing `id` → `BAD_REQUEST "id is required"`.
- Unknown id → `NOT_FOUND "Reply 7 not found"`. Status not `pending` → `BAD_REQUEST "This reply was already decided (drafted)"`.
- `body` is the text to save, exactly as the owner left it in the dashboard. It is only used by `draft`, where it is required: empty or missing → `BAD_REQUEST "body is required to save a draft"`; over 20000 characters → `BAD_REQUEST "body is too long"`. Save it verbatim: no LLM, no rewriting, no added signature.

**draft**: save a reply in the same Gmail thread as a **draft**, addressed to the sender only (not reply-all). **Never call `messages/send` or `drafts/send`; the owner sends it from Gmail.**
`POST https://gmail.googleapis.com/gmail/v1/users/me/drafts` (Gmail credential) with JSON `{ "message": { "threadId": "<thread_id>", "raw": "<base64url of the RFC 822 message>" } }`. Build the message in a Code node:

```
To: <reply_to>
Subject: <subject, prefixed with "Re: " unless it already starts with "Re:" (case-insensitive)>
In-Reply-To: <rfc_message_id>
References: <rfc_references + " " + rfc_message_id, trimmed>
MIME-Version: 1.0
Content-Type: text/plain; charset="UTF-8"
Content-Transfer-Encoding: base64

<base64 of the UTF-8 body, wrapped at 76 characters>
```

Encode a non-ASCII subject as `=?UTF-8?B?<base64>?=`. Strip any CR or LF from `reply_to` and the subject before putting them in headers. base64url the whole message for `raw` (`+` → `-`, `/` → `_`, no `=` padding).
If Gmail fails, leave the row `pending` and respond through `connErr(msg, 'Gmail', 'gmail')`. If the error is about missing permission (`insufficient` scope), respond `NOT_CONNECTED "Gmail is connected without permission to create drafts. Reconnect the Gmail credential with compose access."` with source `gmail`. On success set `status = drafted`, `draft_body`, `gmail_draft_id` (the draft id Gmail returns) and `decided_at`.

**log**: create a "reply later" task. If `twentyUrl` isn't set → `NOT_CONNECTED "Twenty is not connected (set integrations.twentyUrl in settings)"`, source `twenty`. Otherwise `POST {twentyUrl}/rest/tasks` (credential `Dashboard Twenty`), exactly like the existing `inbox/act` approve step, with:

```json
{
  "title": "Reply to <from_name or from_email>: <subject>",
  "status": "TODO",
  "focus": "<focus; omit when empty>",
  "bodyV2": {
    "markdown": "<ask>\n\nEmail: [<subject>](<email_url>) from <from_name> <from_email>\n\nDraft reply:\n\n<body from the request if given, otherwise the stored draft>"
  }
}
```

Cut the title to 140 characters. No `dueAt`. If Twenty fails, leave the row `pending` and respond through `connErr(msg, 'Twenty', 'twenty')`. On success set `status = logged`, `twenty_task_id`, `twenty_task_url` and `decided_at`.

**reject**: set `status = rejected` and `decided_at`. No draft and no task is created.

All three append to `dash_decisions`: `needs_you_id = "inbox-reply:<id>"`, `title = "Reply to <from_name>: <subject>"`, `decision` (`draft`, `log` or `reject`), `via = "app"`, `decided_at`.

Response `data`:

```json
{ "id": "7", "status": "drafted", "taskId": null, "taskUrl": null }
```

`status` is `drafted`, `logged` or `rejected`. `taskId` and `taskUrl` are set only for `log`.

## Test it before you finish

Use only test emails. **Nothing in this workflow may send a reply; check the Gmail Sent folder stays empty.**

1. From another account, send the owner's inbox two emails: one asking a direct question, and one that looks like a notification (for example a forwarded "Task assigned to you" message). Run the scan. Confirm only the question gets a `dash_inbox_replies` row, with a sensible `ask` and `draft`.
2. Call `dash/inbox/digest` and confirm `replies` and `counts.replies`, and that every earlier field is unchanged.
3. Call `dash/inbox/reply/act` with `draft` and an edited `body` on the test email. Confirm a draft appears in the same thread in Gmail with the edited text exactly, nothing was sent (the other account received nothing), and the row is `drafted`. Call it again on the same id and expect the "already decided" `BAD_REQUEST`.
4. Call it with `draft` and no `body` on another pending row and expect `BAD_REQUEST`. Call it with `send` and expect `BAD_REQUEST "decision must be draft, log or reject"` and no Gmail call.
5. Send a second test question, scan, and call `log`. Confirm the task in Twenty has the email link and the draft in its body.
6. Send a third, scan, and call `reject`. Confirm no draft, no email and no task was created.
7. Reply to a test question from Gmail by hand **before** scanning, then scan, and confirm no draft is created for it.

Report back with the table id, the new webhook's URL, and one real `inbox/digest` response showing `replies` (redact content if you like).
