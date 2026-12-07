# Prompt for the n8n workflow agent: a decision must run once

Copy everything below the line into the n8n workflow-creation agent.

---

**Bug to fix: one approval ran 280 times.** The dashboard's decision history shows 280 `approve` rows titled "Path forward: Prepare workshop materials with Sam Lee" (via `app`), one about every second from 2026-10-13 04:55:22Z to 05:00:37Z. Card 54 (`p1_path`, signal `gmail:1a10a6ea67289904`) is the only card involved: it is `decided` once, with `decidedAt` equal to the **last** row. So `cards/act` accepted `approve` again and again on a card that was already decided, and every pass ran the approve action (which, before Gmail went draft-only, sent the reply) and appended a `dash_decisions` row.

The dashboard does not loop: it sends one `cards/act` per click, never retries a mutation, and removes the card at once. The repeat happened inside n8n. Fix it there.

Keep every response field and behaviour except where this text says otherwise. Don't modify workflows that don't decide anything, and never call the `security/emergency-lock` webhook.

## 1. Check and claim first, then act

In `dash/cards/act`, `dash/needs-you/act`, `dash/inbox/act` and `dash/inbox/reply/act`, as the **first step after validation and before any side effect** (Gmail draft, Twenty task, calendar change, `dash_decisions` row, engine re-run):

1. Read the row. If its status is not `pending`, respond `BAD_REQUEST "This card was already decided (<decision>)"` (or the same wording the endpoint already uses) and stop. No side effect, no `dash_decisions` row.
2. Otherwise **claim it atomically**: update the row to `status = decided` (or `deciding`) with `decision` and `decided_at` _before_ doing the action, with the condition `status = pending`. If the update matched no row (someone else claimed it), respond with the same "already decided" error and stop.
3. Only then perform the action, and append exactly one `dash_decisions` row.
4. If the action fails, set the row back to `pending` (so the owner can retry) and respond with the usual connection error.

## 2. Find the loop

Something called the approve branch about once a second for five minutes. Find it and report what it was. Candidates:

- The approve branch re-runs the routing for the signal ("Acting re-runs the routing … and performs the resulting action") and that run calls `cards/act` or the same sub-workflow again for the same card.
- A Gmail trigger or schedule fires on the draft/sent message and re-enters the engine for the same thread.
- An Error Trigger, a "retry on fail" setting or an Execute Workflow loop on the approve branch.
- The `init` workflow's loop (already fixed): confirm no other workflow still calls `cards/act`, `needs-you/act` or `inbox/reply/act`, except the dashboard's webhooks and the assistant's `decide_approval` and `reply_email` tools.

An action must never trigger another decision. The engine's re-run after a decision may update the signal, but must not raise or approve a card for the same signal again in the same pass.

## 3. Rate limit as a backstop

On each of the four webhooks above, reject (`BAD_REQUEST "Too many decisions, try again in a minute"`) when more than **30** rows were appended to `dash_decisions` in the last 60 seconds. Normal use is a few per minute.

## 4. Test it before you finish

Use only test data. Nothing here may email a real contact.

1. Approve a test `p1_path` card. Confirm exactly one Gmail draft, one `dash_decisions` row, and the card `decided`.
2. Send the same `cards/act` request again, then five more in parallel. Expect `BAD_REQUEST` "already decided" for all, and still one draft and one row.
3. Make the Gmail draft call fail once (revoke the credential on the test account): the card goes back to `pending` and no row was appended. Fix the credential and approve again: one draft, one row.
4. Do the same parallel test for `needs-you/act` and `inbox/reply/act`.
5. Fire 40 `cards/act` calls for different test cards in 10 seconds and confirm the rate limit answers after 30.

Report back with the cause of the loop (workflow, node, trigger), the workflows you changed, and the test results.
