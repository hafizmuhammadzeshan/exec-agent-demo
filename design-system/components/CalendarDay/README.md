# CalendarDay

A single-day time grid with area-coloured events, EA-protected blocks and a now-line.

**Consumer provides:** `events` (`{title,start,end,focus,protected?}`, 24h strings), `startHour`/`endHour` (default 6–20), `now` ("HH:MM"), `legend`.

- One hour = 48px. Events use their area's `-soft` fill with the strong colour as text and a 3px left edge; `protected` blocks are hatched with a dashed edge.
- Pair with a `SegmentedControl` (Today / 3 days / Week / Month) above it, inside the same card.
- An empty day shows the grid plus a muted "Nothing scheduled" line — don't hide the grid.
