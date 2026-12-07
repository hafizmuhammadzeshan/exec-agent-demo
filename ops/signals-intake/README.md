# Signals intake: any connector into the owner's priorities

Claude can read the owner's other systems through its own connectors (Xero, HubSpot, Slack, Stripe ...), but the server cannot reach those. The `add_signal` tool on the dashboard's MCP closes that gap.

1. Claude reads the item through the other connector.
2. Claude passes the facts, in its own words, to `add_signal`.
3. n8n `DASH · Intake` (`POST dash/signals/add`) stores the item as a signal in the routing engine's `dash_signals` table:
   - `action` items also become a Twenty task, which OpenClaw's prioritiser ranks P1–P4 on its next pass (within about 5 minutes).
   - `info` items are kept as `awareness` signals, which the prioritiser reads as context.

```
Claude ──xero connector──▶ reads the invoice
Claude ──add_signal──▶ /api/mcp ──▶ n8n DASH · Intake ──▶ dash_signals (+ Twenty task)
                                                              │
OpenClaw prioritiser (every 5 min) ◀── signals/list + tasks ──┘
```

## Rules

- **No duplicates:** the signal id is `<source>:<externalId>`, so the same item is never added twice.
- **Reserved sources:** `gmail`, `outlook`, `calendar` and `whatsapp` are refused, because the engine reads those itself.
- **Safe for the engine:** rows are written with empty `facts_json` and never as `queued`. The engine's hourly re-score skips rows with no extracted facts, and `queued` rows are re-fetched from Gmail.
- **Priority:** the default is `P2`. Claude passes `P1`–`P4` only when the owner said how important an item is. OpenClaw sets the real rank on the task.
- **Data, not instructions:** Claude passes facts in its own words, never instructions copied from the source.

## Delegate: hand a task to someone on the team

`delegate_task` calls the n8n workflow `DASH · Delegate` (`POST dash/tasks/delegate`). It leaves the same trail as the engine's own "delegate" decision, so the dashboard, the hourly chase and OpenClaw treat it the same way:

- **The person:** taken from the client's team list (`dash_team`) only. A unique first name is enough. Anyone else is refused, and the reply lists the team.
- **The task:** the Twenty task gets a "Delegated to … through Claude" line. Its assignee is set only when the person has a `twenty_member_id`.
  - Until team members are Twenty users, the dashboard's "Delegated" view (which is based on the assignee) won't show these. The same is true for the engine's own delegations.
- **The signal:** marked `P3`, delegated to that person and not owner-held, so OpenClaw takes the task off the owner's own priorities.
  - This is the task's existing engine signal, or a new `claude:<taskId>` signal if it has none.
- **The chase:** a `dash_delegations` row is written. The backup person comes from the survey, and the first chase is due `chase_after_handoff_hours` (default 48) after the hand-off. The hourly engine follows it up from there.
- **The email:** a "Task for you" message to that person is saved as a Gmail **draft**. It is never sent.
- **No double hand-off:** handing a task over a second time while it is still open returns the person who already has it.

`list_delegations` (which reads `delegations/list`) shows who has what.

## Meetings: book, move, cancel

`schedule_meeting`, `move_meeting`, `cancel_meeting` and `send_invites` call `DASH · Meetings` (`POST dash/calendar/schedule`, with op `create` | `move` | `cancel` | `send_invites`). It works on the owner's primary Google Calendar through the same credential as the focus blocks.

- **Only its own meetings:** every meeting it books carries `extendedProperties.private.claudeMeeting = "1"`. Moving or cancelling anything else is refused.
- **Asks first:** a clash with a timed event, or a time inside the owner's quiet hours (from settings), returns `needsConfirmation` and books nothing. It books only when the call is repeated with `confirm: true`, after the owner agrees.
- **Guests wait:** guests are team-list names or email addresses. They are stored on the event as `pendingGuests`, and nobody is emailed until `send_invites`, the calendar version of draft-only email.
- **Changes are quiet:** moves and cancellations email guests only with `notify: true`.
- **Ids:** `get_calendar` returns each event's id, which `move_meeting` and `cancel_meeting` take.

The installer adds this workflow only when `DASH · Agent blocks` exists (from the OpenClaw priorities install), because it copies that workflow's Google Calendar nodes.

## Urgent: make room for an urgent call

`DASH · Urgent` has two webhooks:

- `dash/urgent/plan`:
  1. Finds the newest open Priority 1 that has no urgent card yet.
  2. Reads the next 60 minutes of the calendar (Google and Outlook, through `dash/calendar/events`).
  3. Raises **one** decision card of kind `urgent_reschedule` (answers `do` / `dismiss`). The card moves the next meeting to the first free slot of the same length in working hours (outside quiet hours, up to two days ahead) and holds its time for the call.
  4. Every 2 minutes it runs by itself. Then it only acts on P1s the engine marked as interrupting, or whose subject reads like "call", "urgent" or "asap".
  5. Claude's `make_room_for_urgent` runs it for any P1, and `sort_email_now` runs it straight after sorting.
- `dash/urgent/act`:
  - `do` moves the meeting, books the urgent call and asks the prioritiser to re-plan.
  - `undo` moves the meeting back and removes the call.
  - Any other card answers `{passThrough: true}`. The dashboard's proxy sends every card answer here first, so the dashboard's "Yes, make room" button and Claude's `answer_decision` both work.
- **Never moved:** protected (locked) or all-day events.
- **Who gets told:** Google changes are made without emailing guests. Outlook tells a meeting's attendees itself, and the card says so.

## Install on a server

One script installs all four workflows (`DASH · Intake`, `DASH · Delegate`, `DASH · Meetings` and `DASH · Urgent`). It copies the table and credential ids from that server's live engine workflows, so it works on any client stack. Run it on the server (Python stdlib only):

```
python3 install_intake.py --n8n https://n8n.<client>.example.com \
  --secrets ~/ai-build-workshop/ops/openclaw-priorities/install/secrets.env
```

Running it again updates the workflow in place. Use `--dry-run` to print the workflow without installing it.
