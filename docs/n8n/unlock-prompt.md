# Prompt for the n8n workflow agent: lock unpublishes the workflows, unlock and resume are separate steps

Copy everything below the line into the n8n workflow-creation agent.

---

Today the emergency lock has no way back except editing n8n by hand. Change it so the lock **unpublishes the workflows** and sets the locked flag, and add three webhooks so the dashboard can show the state, **unlock** (flag off, workflows stay unpublished) and **resume** (publish the workflows again). Credentials and OAuth connections must never be touched.

Keep every existing endpoint and response field except where this text says otherwise. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Follow the conventions of the existing `DASH · *` workflows: Header Auth with `Dashboard API Key` (`3STrUUs1EwM4v6sR`) on every webhook, the `ok()` / `fail()` envelope, `Respond to Webhook` with `responseCode = {{ $json.status }}`, errors as `BAD_REQUEST` / `INTERNAL` / `UPSTREAM_ERROR` with a plain-English message (the dashboard shows it as is). **Never execute the real `security/emergency-lock` while building or testing**: it locks the real dashboard. See "Test it" below.

**The owner's password is checked by the dashboard's server, never by n8n.** Don't add a password, a code or an email to any of this, and don't send any email. n8n only has to trust the Header Auth key, as it does for every other webhook.

## The two states

| State          | Meaning                                                          | Set by                    | Cleared by        |
| -------------- | ---------------------------------------------------------------- | ------------------------- | ----------------- |
| `locked`       | The dashboard is signed off. Every `gate()` answers `LOCKED` 423 | `security/emergency-lock` | `security/unlock` |
| `agentsPaused` | Workflows are unpublished and waiting to be resumed              | `security/emergency-lock` | `security/resume` |

After a lock both are true. After an unlock, `locked` is false and `agentsPaused` is still true. After a resume, both are false. Keep `locked` where `gate()` reads it today (the `Settings` table); `agentsPaused` lives in `dash_lock_state`.

## 1. Change the lock (`security/emergency-lock`)

Request and response stay exactly as they are (`confirm: "LOCK"`, optional `reason`; response `locked`, `at`, `revokedSessions`, `pausedWorkflows`, `notified`). What changes is what it does.

**Safety check, before anything else:** confirm that `DASH · Security unlock` is published and that its `security/status` webhook is registered (look the workflow up by ID through the n8n API; don't rely on its name). If it isn't, **do not lock anything**: answer `UPSTREAM_ERROR "Can't lock: the unlock workflow isn't running, so there would be no way back"`. Without that workflow the owner can't resume, so a lock that went ahead would leave the whole system stuck.

Then, in this order:

1. **Already locked?** If `locked` is already on, answer `200` with the same response built from the stored state, and change nothing.
2. **Snapshot first.** List the workflows that are published right now and remove the keep-list (below). Merge them into `dash_lock_state.workflows` (`[{ id, name }]`, no duplicates): if the owner unlocked but never resumed, the list still holds the workflows from the earlier lock, and those must stay in it. Write `locked_at` and `reason`. Do this **before** changing anything.
3. **Set `locked` on**, so every `gate()` answers `LOCKED` 423 at once. Set `agentsPaused` on.
4. **Unpublish every workflow that is currently published and in the list** through the n8n API (deactivate/activate or unpublish/publish depending on the version; use whichever this instance has). If a call fails, carry on with the others and collect the failure.
5. Append a `dash_lock_log` row and respond. Leave the notification the lock sends today **exactly as it is**: don't add one, don't change its channel. In your report, say what it sends, through which node and credential (if it is a Gmail send, say so; I'll decide separately). `pausedWorkflows` = names of the unpublished workflows. `revokedSessions` = `0`.

**Keep-list (never unpublish), matched by workflow ID so a rename can't break it:** the workflow that serves `security/emergency-lock`, `DASH · Settings` (the dashboard reads `locked` from `settings/get`, so it must keep answering), and the new `DASH · Security unlock` below. `DASH · Security unlock` is what makes the way back possible: it is never in the snapshot, and everything else is unpublished while it stays live to answer `unlock` and `resume`. Add anything else these need and say so in your report.

**Scope:** unpublish **every published workflow except the keep-list**, not only what the lock pauses today. Read the current lock first and list in your report anything it pauses that this rule wouldn't (or the other way round) so I can see the difference. Workflows that are already unpublished stay as they are and are never in the list.

**Remove anything the lock does to credentials, OAuth tokens, API keys or sessions** (revoking, deleting, rotating). They must stay exactly as they are so nothing needs reconnecting. If the current lock does any of that, tell me what it did.

## 2. New tables

`dash_lock_state` (one row, `id = "current"`): `agents_paused` (bool), `locked_at`, `reason`, `workflows` (JSON: the workflows still waiting to be resumed), `unlocked_at`, `resumed_at`.

`dash_lock_log` (append only): `at`, `event` (`lock`, `unlock`, `resume`, `resume_partial`), `detail`.

## 3. New workflow `DASH · Security unlock`

Three webhooks. **They do not use `gate()`**: they must answer while the dashboard is locked. They still require the Header Auth key.

### `POST dash/security/status`

```json
{
  "locked": true,
  "agentsPaused": true,
  "lockedAt": "2026-10-13T09:12:00Z",
  "reason": "Manual lock",
  "waiting": ["DASH · Inbox", "DASH · Engine API"]
}
```

Everything is always present. When nothing is locked or paused: `locked: false`, `agentsPaused: false`, `lockedAt: null`, `reason: null`, `waiting: []`. `waiting` = names in `dash_lock_state.workflows`.

### `POST dash/security/unlock`

Request: `{ "confirm": "UNLOCK" }`, else `BAD_REQUEST "confirm must be UNLOCK"`.

1. Not locked: `BAD_REQUEST "The dashboard isn't locked"`.
2. Set `locked` **off**. **Do not publish anything and do not change `agentsPaused` or `workflows`.**
3. Write `unlocked_at` and log `unlock`. Notification, see "Notifications" below.

Response `data`: `{ "locked": false, "agentsPaused": true, "waiting": [...] }`.

### `POST dash/security/resume`

Request: `{ "confirm": "RESUME" }`, else `BAD_REQUEST "confirm must be RESUME"`.

1. Still locked: `BAD_REQUEST "Unlock the dashboard first"`.
2. Not paused: `BAD_REQUEST "Agents aren't paused"`.
3. Publish every workflow in `dash_lock_state.workflows`, one by one. Already published counts as resumed. A workflow that **no longer exists** is dropped from the list and reported under `failed` with the reason `"no longer exists"`; it never blocks the resume. Any other failure is collected and the workflow **stays** in the list so a second tap retries only that one. Don't stop on the first failure.
4. `agentsPaused` goes off only when the list is empty. Write `resumed_at` and log `resume` (or `resume_partial`). Notification, see "Notifications" below.

Response `data`:

```json
{
  "agentsPaused": false,
  "resumed": ["DASH · Inbox", "DASH · Engine API"],
  "failed": [
    { "name": "DASH · Calendar", "reason": "Workflow could not be activated: <n8n's message>" }
  ]
}
```

`failed` is `[]` when everything resumed. A repeated call while some are still waiting must be safe: it must never publish a workflow that isn't in the list.

## Notifications for unlock and resume

**Never by email.** No Gmail send, no SMTP, no other mail node, for any of the three new webhooks. If a Telegram credential already exists in this instance, send one short Telegram message: "Dashboard unlocked at <time>. Agents are still paused." on unlock, and "Agents resumed at <time>." on resume (add "<n> didn't restart" if any failed). If there is no Telegram credential, send nothing: the `dash_lock_log` row is the record. Don't create a new credential for this, and a failed Telegram call must never fail the unlock or the resume.

## Out of scope

Don't change the dashboard, any credential, any other workflow, or the keep-list workflows beyond what's above. No way to lock, unlock or resume from Telegram or from the assistant: the assistant has no tool for any of them and must not get one.

## Test it before you finish

The lock, unlock and resume share one real flag, so testing them for real would lock the real dashboard. Put the **flag location and the target workflow list in two constants at the top of one Code node** that all three read.

1. Create two throwaway published workflows, `ZZ lock test A` and `ZZ lock test B` (a webhook that answers `ok`), and a throwaway flag. Point the two constants at them.
2. Lock: both unpublished (their webhooks stop answering), `locked` and `agentsPaused` on, `waiting` lists exactly those two, credentials untouched, and `security/status`, `security/unlock` and `security/resume` still answer. Lock again: same response, nothing changed. Then unpublish `DASH · Security unlock` and try to lock: it must refuse with the "no way back" error and change nothing. Publish it again.
3. `security/status` shows `locked: true`, `agentsPaused: true`, both names under `waiting`. `security/resume` now → `BAD_REQUEST "Unlock the dashboard first"`.
4. `security/unlock` with no `confirm` → `BAD_REQUEST`. With it → `locked: false`, `agentsPaused: true`, and the two test webhooks **still don't answer**. `unlock` again → "The dashboard isn't locked".
5. `security/resume` → both published again, they answer, `agentsPaused: false`, `waiting: []`. `resume` again → "Agents aren't paused".
6. Lock, unlock, then delete test workflow B and resume → `resumed: [A]`, `failed: [B "no longer exists"]`, `agentsPaused: false`.
7. Lock, unlock, make test workflow A fail to publish (for example, remove its trigger), resume → `failed: [A]`, `agentsPaused` still `true`, `waiting: [A]`. Fix A and resume again → resumed, `agentsPaused: false`.
8. Lock, unlock, lock again before resuming → both test workflows are still in the list, none are lost.
9. Call the three webhooks without `X-Dashboard-Key` → 401/403.
10. Put both constants back to the real flag and the real set, delete the `ZZ` workflows, and confirm the real `locked` is still off and every real workflow is still published.

Report back with: the exact set the lock unpublishes (names) and the keep-list, where `locked` and `agentsPaused` live, one real response from each of the three new webhooks, and what an unpublished workflow's webhook answers when called (status and body), so I know what the dashboard sees while agents are paused.
