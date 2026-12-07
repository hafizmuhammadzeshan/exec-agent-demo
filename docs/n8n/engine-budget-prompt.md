# Prompt for the n8n workflow agent: set the AI budget caps from the dashboard

Copy everything below the line into the n8n workflow-creation agent.

---

The dashboard's Settings page now lets the owner type a **daily cap**, an **urgent-work (surge) cap** and a **monthly cap**. Today those three numbers only come from the survey (`survey/import`), so the page cannot change them. Add one webhook to **`DASH · Engine API`**: `POST dash/engine/budget`.

Keep every existing endpoint and response exactly as it is. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Follow the conventions of the existing engine endpoints: Header Auth with `Dashboard API Key` (`3STrUUs1EwM4v6sR`), the `Settings` read and `gate()` (locked → `LOCKED` 423), and the **bare** response body with `{ "error": { "code", "message" } }` on failure. Never call `security/emergency-lock`.

## Where the caps are stored

The survey import writes `budget.daily`, `budget.surge` and `budget.monthly` into the survey settings. **Don't write the dashboard's values there**: the next `survey/import` would silently undo them. Keep them as a separate **override** (one JSON column or row on `dash_engine_state`, or a new row in whatever table holds engine settings), with `updated_at`.

The effective cap is `override.<name> ?? survey.budget.<name>`. Use it in **both** places that read the caps:

- Stage 3 (budget check) of the engine.
- `engine/status.budget.daily`, `.surge` and `.monthly`.

A later `survey/import` must leave the override alone.

## `POST dash/engine/budget`

Request: any subset of the three caps, in the same unit `engine/status.budget.unit` reports.

```json
{ "tz": "Europe/London", "daily": 8.5 }
```

Validation, in this order, each failure a `BAD_REQUEST` with the message shown:

1. No survey imported yet (`surveyVersion = 0`): `"No survey imported yet. Import it before setting caps."`
2. A field present that isn't a number between `0` and `100000`: `"<field> must be a number from 0 to 100000"`. Round to 2 decimals.
3. No field present: `"Send at least one of daily, surge, monthly"`.
4. After merging with the current effective values, `daily > monthly`: `"daily can't be higher than monthly"`.

On success, save the override and respond with the same `budget` object `engine/status` returns, so the dashboard can show it without another call:

```json
{
  "budget": {
    "currency": null,
    "daily": 8.5,
    "surge": 5,
    "monthly": 100,
    "spentToday": 1.396,
    "surgeSpentToday": 0,
    "spentMonth": 31.9,
    "monthlyAlert": false,
    "unit": "USD as reported by the model gateway"
  }
}
```

## What changing a cap does right away

- **Raised above today's spend while in rules-only mode** because of the old daily cap: set `mode = normal` now, mark the "Daily budget reached" `notice` card decided (`decision: "dismiss"`, `via: "app"`), and let the next 15-minute run process the `queued` messages. Don't make the owner wait for the 00:05 run.
- **Lowered to or below today's spend:** nothing happens at once. Stage 3 sets `rules_only` and raises the one `notice` card on the next run, as it does today.
- **Monthly changed:** recompute `monthlyAlert` from the new cap on the next `engine/status`.

Append one row to `dash_decisions` per change: `needs_you_id = "budget:<name>"`, `title = "Daily AI cap changed from 5.00 to 8.50"`, `decision = "set"`, `via = "app"`. This gives the owner a record of who changed a spending limit and when.

## Out of scope

Don't change any LiteLLM key or team budget (`max_budget`, `budget_duration`) in this task, and don't touch the other workflows. The caps here govern the engine's own model calls only.

## Test it before you finish

1. `engine/status` and note `budget`. Call `engine/budget` with `{ "daily": 6 }`: the response has `daily: 6` and the other two unchanged, and `engine/status` now reports the same.
2. Re-import the survey (`survey/import` with the same answers) and confirm `engine/status.budget.daily` is **still 6**.
3. `{ "daily": 500 }` with a monthly of 100 → `BAD_REQUEST "daily can't be higher than monthly"`, nothing saved.
4. `{ "daily": "5" }`, `{ "daily": -1 }` and `{}` → `BAD_REQUEST`.
5. Set `daily` below today's spend, run `engine/run`, and confirm `mode = rules_only` and one `notice` card. Raise it above the spend and confirm `mode = normal` straight away and the card is decided.
6. Restore the original caps. Call the webhook without `X-Dashboard-Key` → 401/403.

Report back with one real `engine/budget` response and where you stored the override.
