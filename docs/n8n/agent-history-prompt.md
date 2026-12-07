# Prompt for the n8n workflow agent: chat history for the assistant

Copy everything below the line into the n8n workflow-creation agent.

---

Extend the **`DASH · Agent`** workflow (id `CgxUWDDm7pCJbXcT`, webhook `POST dash/agent/chat`) so it **saves every chat message** and reads the conversation's context from what it saved, and add two read webhooks so the dashboard can list past conversations and reopen them. The assistant is used from the dashboard's Chat page (conversation ids `web:<random>`) and from WhatsApp (`wa:<chat id>`, one long conversation per WhatsApp chat). Today the conversation only lives in the browser tab, and the WhatsApp side forgets after a few hours. After this change both are kept.

If you've already applied the "assistant that can take actions" change (table `dash_agent_actions`, `pending` / `result` in the response), keep all of it. This change only adds things. If you haven't, apply that one first.

Follow the conventions of the existing `DASH · *` workflows: the `Settings` data-table read, the `Prep` code node with `gate()`, `ok()`, `fail()` and `stop()`, the `Valid?` IF, and `Respond to Webhook` returning `{{ JSON.stringify($json.body) }}` with `responseCode = {{ $json.status }}`. Header Auth with the `Dashboard API Key` credential (`3STrUUs1EwM4v6sR`) on every webhook. **Don't modify any other workflow**, and never call `security/emergency-lock`.

## New data tables

Every column is a string unless marked.

**`dash_agent_conversations`**: one row per conversation.
`conversation_id`, `channel` (`dashboard` | `whatsapp`), `title`, `created_at` (dateTime), `updated_at` (dateTime), `message_count` (number)

**`dash_agent_messages`**: one row per message, in order.
`conversation_id`, `role` (`user` | `assistant`), `text`, `created_at` (dateTime), `sources_json` (assistant only: the `sources` array), `pending_json` (assistant only: the `pending` object it returned, or empty), `result_json` (assistant only: the `result` object, or empty)

## Change 1: `dash/agent/chat` saves the turn and reads history from it

1. **History.** After Prep, read the **last 12** messages of `conversation_id` from `dash_agent_messages`, oldest first, as `{role, text}`. Use them as the history for the LLM. Only if the table has **no** rows for this conversation, fall back to the request's `history` (older clients still send it). Ignore the request's `history` otherwise.
2. **Save the turn.** After the reply is built, on every successful turn (normal, confirm and cancel), insert two rows into `dash_agent_messages`, the user's then the assistant's, with `created_at` = now (the assistant's one second later, so they sort):
   - user: `text` = the request's `message`. On a confirm or cancel turn sent by the dashboard's buttons, `message` is `yes` or `no`. Store `Yes, go ahead` or `Cancel` instead, as shown in the dashboard.
   - assistant: `text` = the `reply` exactly as returned, `sources_json`, `pending_json`, `result_json` (empty strings when null).
3. **Conversation row.** Upsert `dash_agent_conversations` by `conversation_id`: on insert, `channel` = the request's channel, `title` = the first user message cut to 60 characters (for WhatsApp, `WhatsApp`), `created_at` = now. Always set `updated_at` = now and `message_count` += 2.
4. Don't save failed turns (validation errors, `LOCKED`, LLM failure).
5. Add `messageId` to the response `data`: the assistant row's id as a string. Everything else in the response stays the same.

## Change 2: `POST dash/agent/conversations`

Request: `{ "tz": "…", "limit": 30 }`. `limit` is 1 to 100, default 30.

Response `data`: the newest conversations first, by `updated_at`:

```json
{
  "items": [
    {
      "id": "web:3f9c2a71",
      "channel": "dashboard",
      "title": "What are the important emails today?",
      "updatedAt": "2026-10-08T11:25:46+05:00",
      "messageCount": 6
    },
    {
      "id": "wa:447700900001@c.us",
      "channel": "whatsapp",
      "title": "WhatsApp",
      "updatedAt": "2026-10-08T10:02:13+05:00",
      "messageCount": 40
    }
  ]
}
```

## Change 3: `POST dash/agent/messages`

Request: `{ "tz": "…", "conversationId": "web:3f9c2a71", "limit": 100 }`. Missing or malformed `conversationId` (same rule as in `agent/chat`) → `BAD_REQUEST "conversationId is required"`. `limit` is 1 to 200, default 100.

Response `data`: the **last** `limit` messages of that conversation, **oldest first**. An unknown conversation is not an error: return an empty `items` with `channel` null.

```json
{
  "conversationId": "web:3f9c2a71",
  "channel": "dashboard",
  "items": [
    {
      "id": "812",
      "role": "user",
      "text": "Create a task to send Kev the signed budget",
      "createdAt": "2026-10-08T11:24:10+05:00",
      "sources": [],
      "pending": null,
      "result": null
    },
    {
      "id": "813",
      "role": "assistant",
      "text": "Sure. I'll add it to Twenty.",
      "createdAt": "2026-10-08T11:24:11+05:00",
      "sources": ["calendar", "tasks", "inbox"],
      "pending": {
        "id": "41",
        "tool": "create_task",
        "summary": "Create a task in Twenty\nTitle: …",
        "expiresAt": "…"
      },
      "result": null
    }
  ]
}
```

`id` is the row id as a string. `sources`, `pending` and `result` are parsed from the JSON columns (`[]` / null when empty). Datetimes are ISO with offset in the request's `tz`.

Both new webhooks use the same Settings read and `gate()` (locked → `LOCKED`), read only the data tables, and must answer quickly (no LLM, no other webhooks).

## Test it before you finish

1. Call `agent/chat` twice with `conversationId: "test:hist"`: `"What does my day look like?"`, then `"And tomorrow?"` **without** sending `history`. The second answer must clearly use the first turn (check in the execution that the LLM got both earlier messages).
2. `agent/messages` for `test:hist` returns 4 messages, oldest first, with sources on the assistant ones. `agent/conversations` lists `test:hist` first, with title `What does my day look like?` and `messageCount: 4`.
3. `agent/messages` for `test:none` → `items: []`, `channel: null`. `agent/messages` without `conversationId` → `BAD_REQUEST`.
4. If actions are on: propose a task in `test:hist2`, confirm it, and check the stored assistant rows carry `pending_json` and then `result_json`. Delete the test task in Twenty afterwards.
5. Call each webhook without `X-Dashboard-Key` → 401/403.

Then delete the `test:*` rows from both tables. Report back with the two table ids and one real `agent/messages` response.
