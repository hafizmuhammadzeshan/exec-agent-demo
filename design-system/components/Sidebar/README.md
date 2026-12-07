# Sidebar

Fixed left navigation: Brand on top, the five main areas, then Find and Settings pinned to the bottom.

**Consumer provides:** `active` (route id) and `onNavigate(id)`. Optional `items` / `utility` arrays of `{id,label,icon,badge?}` override the defaults (Today, Tasks, Brain, Life, Agents / Find, Settings).

- Width `sidebar-width` on desktop on a `panel` ground with a `line` right border; ≤1023px collapse to a 64px rail (`Brand collapsed`), ≤760px move to a bottom tab bar.
- Active item: `panel-3` fill, `ink` label, `accent` icon. No outlines/boxes around the active item (the old white ring is gone).
- A `badge` shows an accent count — use only for "needs you" items.
