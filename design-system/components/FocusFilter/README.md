# FocusFilter

The global life-area filter (Everything / Personal / Family / Work) shown under every page header.

**Consumer provides:** `value` + `onChange(id)` (controlled) or `defaultValue`; optional `options` (`{id,label,dot?,count?}`) and `onSlicers` to show the slicer button that opens advanced filters.

- Pill chips; the selected one fills `accent-soft` with `accent` text. Each area chip carries its category dot so the colour is learned once and reused in the calendar.
- Persist the selection per user (URL query `?focus=work` is best) — every section on the page respects it.
- One FocusFilter per page. Secondary presets (This week, Waiting, Delegated…) use plain `Chip`s in their own row.
