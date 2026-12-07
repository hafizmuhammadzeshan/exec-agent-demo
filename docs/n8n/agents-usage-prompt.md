# Prompt for the n8n workflow agent: agent runs, spend and issues from LiteLLM

Copy everything below the line into the n8n workflow-creation agent.

---

Fix the Agents page data. Today three webhooks answer with the wrong thing:

- `POST dash/agents/runs` and `POST dash/agents/usage` answer `ok` with **all zeros** and `meta.source = "app"`: they read an internal table that nothing writes to. Every LLM call in the dashboard workflows goes through LiteLLM, so **LiteLLM's spend logs are the source of truth** for runs, tokens and cost.
- `POST dash/agents/issues` answers `NOT_CONNECTED "n8n API is not connected"` (source `n8n`). The workflow needs an n8n API credential that doesn't exist, so the Agent issues card is empty for a reason the owner can't fix from the dashboard.

Keep every existing request and response field exactly as it is. Use the names of the nodes and tables you actually have; where this text and your workflows differ, your workflows win. Follow the conventions of the existing `DASH · *` workflows (`gate()`, `ok()`, `fail()`, `Respond to Webhook` with `responseCode = {{ $json.status }}`, Header Auth with `Dashboard API Key` `3STrUUs1EwM4v6sR`). Never call `security/emergency-lock`.

| What                             | Name                                                                                               | ID                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------ |
| LLM (LiteLLM, OpenAI-compatible) | credential `Dashboard LiteLLM` (httpBearerAuth)                                                    | `YI0FgL0N8BhoP3Cb` |
| LiteLLM base URL                 | `https://litellm.example.com`                                                                      |                    |
| Settings table                   | `dash_settings` (row `key = "main"`, JSON in `value_json`: `timezone`, `locked`, `integrations.*`) | `8eilnpEfUuvpu1rR` |

## Change 1: tag every LLM call with the agent that made it

LiteLLM can only group spend per agent if each request says who sent it. In **every** workflow that calls `POST /v1/chat/completions` (routing engine, inbox triage, inbox replies, assistant chat and actions, and any other), add to the request body:

```json
{ "metadata": { "tags": ["agent:Routing engine"] } }
```

Use one stable, human-readable name per workflow, the name the owner would recognise: `Routing engine`, `Inbox triage`, `Inbox replies`, `Assistant`. These names are shown as-is on the Agents page. Don't change anything else in those workflows. LiteLLM stores the tags as `request_tags` on each spend-log row. Calls with no `agent:` tag are reported as the agent `Other`.

## Change 2: `POST dash/agents/usage` reads LiteLLM

Request (unchanged): `{ "tz": "…", "month": "2026-10" }`. Missing or malformed `month` → `BAD_REQUEST`.

1. Read the settings row (`gate()`: locked → `LOCKED`).
2. Fetch the month's spend logs from LiteLLM with the `Dashboard LiteLLM` credential: `GET {base}/spend/logs/v2?start_date=<first day 00:00:00>&end_date=<first day of next month 00:00:00>&page=<n>&page_size=1000`, following pages until done (cap at 20 pages). `GET /spend/logs?start_date=…&end_date=…&summarize=false` is the older form and returns at most 10,000 rows; use it only if `/v2` doesn't exist on this LiteLLM version. **Check the exact endpoint names and parameters against `{base}/docs` (Swagger) of the running version.**
3. Group the rows by **local day (in `tz`) × agent × model**, where agent is the tag after `agent:` in `request_tags` (or `Other`) and model is the row's `model` (or `model_group`). Sum `prompt_tokens`, `completion_tokens` and `spend`.
4. Respond with the same shape as today, **and `meta.source = "litellm"`**:

```json
{
  "ok": true,
  "data": {
    "rows": [
      {
        "date": "2026-10-12",
        "agent": "Routing engine",
        "model": "au.anthropic.claude-sonnet-5",
        "inputTokens": 48210,
        "outputTokens": 3120,
        "costUsd": 0.19
      }
    ],
    "totals": { "inputTokens": 48210, "outputTokens": 3120, "costUsd": 0.19 }
  },
  "meta": { "fetchedAt": "…", "source": "litellm", "nextCursor": null }
}
```

`rows` sorted by `date` then `agent`. `costUsd` is rounded to 4 decimals. A month with no calls is a normal answer: empty `rows`, zero totals, still `source: "litellm"`.

Errors, so the dashboard can say what's wrong instead of showing zeros:

- LiteLLM unreachable or 5xx → `UPSTREAM_ERROR "LiteLLM is unreachable"`, source `litellm`.
- LiteLLM answers 401 or 403 → `NOT_CONNECTED "The LiteLLM key can't read spend logs"`, source `litellm`. See "The key" below.

## Change 3: `POST dash/agents/runs` reads LiteLLM

Request (unchanged): `{ "tz": "…", "period": "today" | "7d" | "30d" }`. `today` is since local midnight in `tz`; `7d` and `30d` are rolling windows ending now.

Same fetch as Change 2 for the window. One spend-log row is one run. Group by agent:

- `runs`: number of rows.
- `failed`: rows whose status is a failure (LiteLLM `/spend/logs/v2` supports `status_filter`; if this version has no failure rows, `failed` is `0`).
- `spendUsd`: sum of `spend`, rounded to 4 decimals.
- `lastRunAt`: the newest `startTime`, ISO with offset in `tz`.

`totals` is the sum over agents. `byAgent` is sorted by `spendUsd` descending. Same envelope, `meta.source = "litellm"`, and the same errors as Change 2. A window with no calls is `runs: 0`, `byAgent: []`, not an error.

## Change 4: `POST dash/agents/issues` must not depend on the n8n API

Request and response shape unchanged (`count`, `items[]` with `id`, `agent`, `severity` `warning|error`, `title`, `detail`, `firstSeen`, `lastSeen`, `executionUrl`). Build the open issues from what is already readable, in this order, and merge them:

1. **LLM failures:** failed LiteLLM requests in the last 24 hours, grouped by agent and error text. `severity: "error"`. `title`: `"<agent> had <n> failed model calls"`.
2. **Engine and inbox errors:** non-empty `last_error` on the digest and engine rows (the routing engine's and inbox triage's own error fields). `severity: "error"`, `agent` is the workflow's name.
3. **Expiring or disconnected sources:** the same data `integrations/status` is built from, for sources that are disconnected or whose token expires within 7 days. `severity: "warning"`.
4. **Failed executions:** only if an n8n API credential exists, the last 24 hours of failed executions of the `DASH · *` workflows, with `executionUrl` set. If there is no such credential, **skip this source silently**.

Answer `NOT_CONNECTED` (source `n8n`) only if **none** of the four can be read. An empty result is `count: 0, items: []`.

## The key

`Dashboard LiteLLM` may be a virtual key that is only allowed to call `/v1/chat/completions`. Reading spend logs needs a key that can: a `proxy_admin_viewer` key, or a key created with `permissions: {"get_spend_routes": true}`. If a test call to `/spend/logs/v2` answers 401/403, **don't use the master key**. Ask the owner to create a read-only key in LiteLLM, store it as a second `httpBearerAuth` credential named `Dashboard LiteLLM spend (read)`, and use that one only in the two webhooks above.

## Test it before you finish

1. Trigger one run of the routing engine (or send one assistant chat message). In LiteLLM, confirm the new spend-log row carries `request_tags: ["agent:…"]`.
2. `agents/usage` for the current month returns rows whose totals match LiteLLM's own spend for that month (compare with the LiteLLM UI or `GET /spend/logs/v2`), `meta.source` is `litellm`, and the row for that call appears under the right agent.
3. `agents/runs` with `today`, `7d` and `30d` return nested totals that never decrease as the window grows, and `byAgent` agrees with `agents/usage`.
4. `agents/usage` for a month with no calls (`2020-01`) → empty `rows`, zero totals, HTTP 200.
5. `agents/issues` now answers 200. Temporarily break the LiteLLM credential and check that `agents/usage` answers `NOT_CONNECTED` with source `litellm` (then restore it).
6. Call each webhook without `X-Dashboard-Key` → 401/403.

Report back with one real `agents/usage` response and one real `agents/runs` (`today`) response, and say which LiteLLM endpoint and which key you used.
