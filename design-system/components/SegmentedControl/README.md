# SegmentedControl

Switches between mutually exclusive views of the same data (calendar range, task view, autonomy level, theme).

**Consumer provides:** `options` (strings or `{id,label}`), `value`/`onChange` or `defaultValue`, `label` (aria), `block` to stretch full width, `size="sm"` inside setting rows.

- Track `panel-2` with a `line` border; selected segment `panel-3` + `ink`. 2–5 options.
- Use `block` for the main view switch of a page (Tasks: List/Board/Gantt/Done) — it should not be wider than its column.
