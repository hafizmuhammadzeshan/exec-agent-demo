# Prompt for the n8n workflow agent: Gmail is draft-only

Copy everything below the line into the n8n workflow-creation agent.

---

**New rule, effective now: no workflow may send a reply from Gmail.** Every reply is saved as a Gmail **draft**, and the owner sends it from Gmail. This applies to every reply, to every sender, from every workflow, including replies the owner approved.

Keep every existing response field and behaviour except where this text says otherwise. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Don't modify workflows that don't send mail, and never call the `security/emergency-lock` webhook.

## 1. Find every place that sends mail

Search **every** workflow (not only the `DASH ·` ones) for:

- HTTP Request nodes calling `gmail.googleapis.com/.../messages/send`, `.../drafts/send` or `.../messages/{id}/send`
- Gmail nodes with operation `Send`, `Reply` or `Send and Wait`, and Send Email (SMTP) nodes
- Code nodes that build a raw RFC 822 message and then hand it to one of the above

List each hit (workflow, node, what triggers it) in your report. Expected hits: `DASH · Inbox` → `inbox/reply/act` (send), the engine's `cards/act` for `p1_path`, `needs-you/act` for `email_draft`, and the assistant's `reply_email` tool. Report any other hit before changing it.

## 2. Replace each reply send with a draft

Everywhere a **reply** was sent, create a draft in the same thread instead:

`POST https://gmail.googleapis.com/gmail/v1/users/me/drafts` (Gmail credential) with `{ "message": { "threadId": "<thread_id>", "raw": "<base64url of the RFC 822 message>" } }`.

Build the message exactly as before (To the sender only, `Re:` subject, `In-Reply-To`, `References`, UTF-8 base64 body, the body verbatim). Never call a send endpoint afterwards. The response's draft `id` is stored; nothing else about the message changes.

If Gmail refuses for missing permission, respond `NOT_CONNECTED "Gmail is connected without permission to create drafts. Reconnect the Gmail credential with compose access."` with source `gmail`, and leave the row `pending`. (Gmail's compose and modify scopes also allow sending, so the scope cannot enforce this: the workflows must.)

### `dash/inbox/reply/act`

Full detail is in `inbox-replies-prompt.md`; in short:

- `decision` is now `draft`, `log` or `reject`. **`send` is no longer accepted**: respond `BAD_REQUEST "decision must be draft, log or reject"` and make no Gmail call.
- `draft` requires `body` (`BAD_REQUEST "body is required to save a draft"`), saves it verbatim as a Gmail draft, and sets the row `status = drafted`, `draft_body`, `gmail_draft_id`, `decided_at`.
- Response `data`: `{ "id", "status": "drafted" | "logged" | "rejected", "taskId", "taskUrl" }`.
- `dash_decisions.decision` records `draft`, `log` or `reject`.

### `dash/cards/act` (kind `p1_path`)

`approve` saves the card's stored draft as a Gmail draft; `edit` saves the request's `body` as the draft. `reject` creates nothing. The decision values, the card's `options` and the response are unchanged. The card's `decision` and `dash_decisions` keep `approve`, `edit` and `reject`. Do not send, even when the owner has approved the card.

### `dash/needs-you/act` (kind `email_draft`)

`approve` saves the stored reply as a Gmail draft. `reject` discards it. Same response as today.

### `DASH · Agent` (`reply_email` tool)

- `decision` is `draft`, `log` or `reject`. The assistant must never send: if the owner asks it to send, it answers that it can save the reply as a Gmail draft and the owner sends it from Gmail, and proposes `reply_email` with `draft`.
- Summary: `Save this reply to <from> <<fromEmail>> as a Gmail draft (it is not sent)` / `Subject: Re: <subject>` / blank line / the full body.
- Done line: `Saved the reply to <from> as a Gmail draft. Open Gmail to send it.`
- It still calls `inbox/reply/act` with `{ id, decision, body }`.

## 3. Data table `dash_inbox_replies`

- Add the string columns `draft_body` and `gmail_draft_id`. Add `drafted` to the allowed `status` values.
- Leave the old `sent_body` and `sent_message_id` columns and any existing `sent` rows as they are (history). Nothing writes `sent` any more.

## 4. Delegation notices and chases are drafts too

The routing engine's **delegation notices** (stage 8) and **chases** (the hourly run) used to be emailed straight to the delegate. They are now saved as Gmail drafts in the **owner's** mailbox, addressed to the delegate, with the same subject and body, and the owner sends them from Gmail. Nothing in the engine sends email.

- Use `POST gmail/v1/users/me/drafts` exactly as in step 2. Do not set `Bcc` or add any recipient beyond the delegate (the delegate's address comes from `dash_team`).
- Still write the `dash_delegations` row, `last_chase_at`, `chase_count` and `next_chase_at` as before, so the dashboard shows the hand-off and the next chase. Store the draft id on the row (add a `notice_draft_id` column).
- Do not create a second draft for the same hand-off or the same chase time: if a draft id is already stored for it, skip.
- A chase that is due still raises the same visible state in `delegations/list`. The only change is that a human sends the email.

## 5. Test it before you finish

Use only test emails. Nothing here may email a real contact.

1. Search every workflow again for the send endpoints and nodes from step 1. There must be **no** hits left, including the delegation notice and chase nodes. Paste the (empty) list. Then run a `P3` test signal and confirm the delegation notice is a draft in the owner's mailbox and nothing was sent.
2. From another account, email the owner a question and run the scan. Call `inbox/reply/act` with `draft` and an edited `body`. Confirm a draft with exactly that text appears in the same thread in Gmail, **the other account received nothing, and the Gmail Sent folder is unchanged**. The row is `drafted`, with `draft_body` and `gmail_draft_id`.
3. Call it again on the same id: `BAD_REQUEST` "already decided". Call it with `send`: `BAD_REQUEST` and no Gmail call. Call it with `draft` and no `body`: `BAD_REQUEST`.
4. Approve and edit a `p1_path` card on test data. Confirm a draft appears, nothing is sent, and the response is unchanged.
5. Approve an `email_draft` needs-you item on test data. Same check.
6. Through the assistant, ask it to "reply to Kev and send it". Confirm it proposes a draft, the summary says it is not sent, and after confirming only a draft exists.
7. `log` and `reject` behave as before and send nothing.

Report back with the hit list from steps 1 and 5.1, the workflows you changed, and one `inbox/reply/act` response.
