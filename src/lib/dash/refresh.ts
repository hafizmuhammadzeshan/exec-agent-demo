/**
 * How often the dashboard may ask n8n for data it already has. The rule: idle sections refresh
 * slowly, and anything the user does (a click, a write, a changed filter, opening a page) fetches
 * that section at once.
 *
 * - A section is re-requested on its own no more often than `IDLE_REFRESH`.
 * - Cached data younger than its `STALE` time is shown as is when a page opens or the tab regains
 *   focus, so flicking between pages or windows no longer calls n8n each time.
 * - Writes invalidate their sections, and a changed param or focus is a new query key, so both
 *   ignore `STALE` and fetch immediately.
 */

export const SECOND = 1000;

/** The slowest-changing sections poll on their own this often while the tab is visible. */
export const IDLE_REFRESH = 2 * 60 * SECOND;

/** staleTime per endpoint family: calendar 60s, integrations 5min, usage 10min, else 60s. */
export const STALE = {
  calendar: 60 * SECOND,
  integrations: 5 * 60 * SECOND,
  usage: 10 * 60 * SECOND,
  /** Task, inbox and brain data: fresh for a minute, then refetched on the next visit or focus. */
  live: 60 * SECOND,
  default: 60 * SECOND,
} as const;
