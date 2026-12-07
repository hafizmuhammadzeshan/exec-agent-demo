# EventRow

Agenda-list version of a calendar event: time, a coloured area bar, title and meta.

**Consumer provides:** `time` (24h "HH:MM", or null for all-day), `title`, `meta` (string or array: duration, place, calendar), `focus`.

- Times in the `time` mono style, `ink-3`. All-day reads "all day".
- Use this list under the calendar grid for "Next up"; the grid itself is `CalendarDay`.
