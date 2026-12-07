# Prompt for the n8n workflow agent: Agents page: runs are slow, and issues are one-per-call

Copy everything below the line into the n8n workflow-creation agent.

---

Two endpoints behind the dashboard's Agents page are in trouble, and both have the same cause: roughly 20,000 failed LiteLLM calls today, all attributed to the agent **"Other"**, nearly all authentication failures (`Invalid proxy server token passed`, `401: LiteLLM Virtual Key expected. Received=****`, `No api key passed in.`). They started at about 02:22 local time and run at ~50 a minute. The dashboard never calls LiteLLM; only n8n does.

Keep every request and response field as it is. Use the names of the nodes and tables you actually created; where this text and your workflows differ, your workflows win. Follow the conventions of the existing `DASH · *` workflows. **Don't modify any other workflow, don't change or rotate any LiteLLM key or credential, and never call `security/emergency-lock`, `security/unlock` or `security/resume`.**

## What I measured (read-only, against the real webhooks)

| Call                                   | Time  | Result                                                                                                                         |
| -------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| `agents/runs` `{ "period": "today" }`  | 18 s  | `runs: 20000, failed: 19988`, `meta.warning: "More than 20,000 model calls…partial"`                                           |
| `agents/runs` `{ "period": "7d" }`     | 20 s  | the same numbers (the 20,000 cap)                                                                                              |
| `agents/issues` `{ "status": "open" }` | 2.4 s | `count: 187`, 69 KB: 114 items titled "Other had 1 failed model call", each with a different `Received=…` fragment in `detail` |
| `agents/usage`                         | 2.4 s | fine                                                                                                                           |

The dashboard waits 15 s for most calls, so `agents/runs` was timing out and retrying, and the "Runs and spend" card never showed anything. I have raised the dashboard's wait for that one call to 45 s as a stopgap; the real fix is below.

## 1. Find out who is sending the failed calls

Read-only, and report it before changing anything else:

- From LiteLLM's spend/error logs for the last 24 hours, group the failed "Other" calls by whatever identifies the caller: `requester_ip_address`, `user_agent`, the `api_base` or route called, and the first characters of the key it presented (never the full key). Give me the top 5 groups with counts and the first and last time seen.
- Say whether they look like **one of our own workflows or apps with a wrong key** (the same few callers, a steady rate) or **outside traffic probing the LiteLLM URL** (many different IPs, keys that look random or like region names). If LiteLLM's URL is reachable from the internet, say so.
- Check our own workflows: list any n8n workflow whose LiteLLM credential is not the `Dashboard LiteLLM` one and that has run in the last 24 hours. Don't change them; list them.

## 2. `agents/runs` must not read every row

Rewrite it so a window with 20,000 (or 2,000,000) calls costs the same as one with 20:

- Use LiteLLM's aggregated or count endpoints for the totals and per-agent figures (spend and request counts by `request_tags` / team / key alias over the window), not a page-through of raw rows. If the version only has `/spend/logs/v2`, ask for `page_size=1` and read the `total` for counts, and use the aggregate spend endpoint for dollars.
- Count failures with a status filter, not by loading failed rows.
- It answers within **5 seconds** whatever the log volume. If a figure can't be computed in time, return what you have with `meta.warning` saying which figure is partial. Never return a hard-coded cap as if it were a count: today's `20000` is the page limit, not the real number.
- `period`, `totals`, `byAgent` (sorted by `spendUsd` descending) and `meta.source = "litellm"` are unchanged.

## 3. `agents/issues`: one issue per cause, not per call

Change only the **LLM failures** source (source 1 of Change 4 in `agents-usage-prompt.md`):

- Group failed calls by **agent and a normalised cause**, over the last 24 hours. Normalise the error text before grouping: strip anything after `Received=`, key fragments (`sk-…`, `****`), request IDs, timestamps and numbers, so "Invalid proxy server token passed" is one cause however many different tokens were tried.
- One issue per group: `title`: `"<agent> had <n> failed model calls"`, `detail`: the normalised cause in plain words (for example "The LiteLLM key was rejected (401)"), `firstSeen` and `lastSeen` from the group. `severity: "error"`. `id` must be stable for the same agent and cause across calls (a hash of both), so the dashboard doesn't treat each refresh as new.
- `count` is the number of **issues** returned; put the total number of failed calls in the title only.
- Keep the other three sources as they are. Return at most **50** items, newest `lastSeen` first.

## Test it before you finish

1. `agents/runs` for `today`, `7d` and `30d`: each under 5 s, `failed` is the real number (not exactly 20000), and `byAgent` agrees with `agents/usage`.
2. `agents/issues`: the 114+ "Other had 1 failed model call" items collapse into a handful of issues; `count` equals `items.length`; two calls a minute apart return the same `id`s.
3. Both still answer `NOT_CONNECTED` (source `litellm`) if the LiteLLM credential can't read spend logs.
4. Call both without `X-Dashboard-Key` → 401/403.

Report back with the top callers from step 1 (counts, IPs or workflows, never a full key), the LiteLLM endpoints you now use, and one real `agents/runs` (`today`) and one real `agents/issues` response.
