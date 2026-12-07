# Prompt for the n8n workflow agent: task suggestions from WhatsApp messages

Copy everything below the line into the n8n workflow-creation agent.

---

**New webhook: `dash/whatsapp/ingest`.** The dashboard's server calls it for every WhatsApp message WAHA reports (the owner's own and other people's). Your workflow decides whether the message implies a task for the owner and, if it does, files **one proposal** in Needs you. The owner approves it there; nothing is created before that.

**WhatsApp is read-only. No workflow may send, reply to, react to, forward or mark as read any WhatsApp message, and none may call WAHA at all.** This workflow only reads what it is given here. Don't modify other workflows and never call the `security/emergency-lock` webhook.

Use the same Header Auth credential (`X-Dashboard-Key`) and response envelope as the other `dash/*` webhooks. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Publish this workflow with the other agents' workflows, so the emergency lock unpublishes it too.

## Request

```json
{
  "messageId": "false_447700900123@c.us_3EB0...",
  "chatId": "447700900123@c.us",
  "isGroup": false,
  "fromMe": false,
  "from": "447700900123@c.us",
  "at": "2026-10-14T09:12:00.000Z",
  "text": "Can you send me the signed contract by Friday?",
  "hasMedia": false
}
```

- `text` is plain text, already trimmed and capped at 4,000 characters; it is never empty. Media is never sent.
- `fromMe: true` is the owner's own message. A commitment the owner makes ("I'll book the venue tomorrow") is as much a task as a request made to them.
- `chatId` ends in `@g.us` for a group; `from` is then the member who wrote it.
- The same message can arrive more than once (WAHA retries). **Deduplicate on `messageId`** and answer the repeat with `received: true, suggested: false`.

## What to do

1. Store the message (id, chat, direction, time, text) in the table the other agents use for source messages. Keep it for the same retention as other sources.
2. Ask the OpenClaw EA (the same agent that sets priorities; no tools, no WhatsApp access) one question: _does this message, in the context of the last few messages in the same `chatId`, contain something the owner has to do or has promised to do?_ Give it the owner's EA rules and the open task titles, so it doesn't suggest a task that already exists. It answers `{ "task": null }` or `{ "task": { "title", "due", "focus", "reason" } }`.
3. If there is no task, stop. Most messages have none: don't suggest anything for greetings, thanks, forwards, media, or messages that only report something that already happened.
4. If there is a task and no open or recently decided proposal for the same `messageId` or a near-identical title in that chat, create one Needs you item:
   - `kind: "task_change"`, `source: "whatsapp"`, `sourceLabel: "WhatsApp"`, `status: "pending"`
   - `title`: the task title, in the owner's voice and under 80 characters
   - `focus`: from the EA's answer, or by the same focus-map rules as email
   - `preview`: the message text, shortened to 200 characters
   - `payload`: `{ "action": "create", "title", "due": "YYYY-MM-DD" | null, "reason", "messageId", "chatId", "chatName": null, "excerpt": "<the message text>" }`
5. **Always a proposal, never an automatic task**, whatever the owner's autonomy setting says. WhatsApp text comes from other people.

When the owner approves the item through `needs-you/act`, create the task with the normal task-create path (the same one `dash/tasks/create` uses), with `title`, `due` and focus from the payload, and a note linking back to the chat name and the excerpt. `reject` creates nothing and the same message is not suggested again. `edit` uses the edited title and due date.

## Response

`data`: `{ "received": true, "suggested": true | false }` in the usual envelope (`ok`, `data`, `meta`).

- Missing `messageId`, `chatId` or `text` → `BAD_REQUEST "messageId, chatId and text are required"`.
- The EA call failing must not lose the message: store it, answer `ok` with `suggested: false` and `meta.warning: "Couldn't check this message for tasks"`.
- Answer within 10 seconds; the dashboard's webhook waits for this reply before it acknowledges WAHA.

## Do not

- Do not reply on WhatsApp, in any form, to anyone.
- Do not put message text in logs shown on the Agents page beyond the first 40 characters.
- Do not expose this webhook to the browser: only the dashboard's server calls it, and it is not in the dashboard proxy's allow-list.

## Report back

Which workflow and nodes you added, the table the messages are stored in, which agent the question goes to, and how the proposal is stored so the existing `needs-you/list` shows it.
