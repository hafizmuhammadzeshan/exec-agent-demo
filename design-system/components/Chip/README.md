# Chip

A single toggleable pill for presets and quick filters (Tasks: Next 90 days, This week, Waiting…).

**Consumer provides:** `selected`, `onClick`, label as children; optional `count` (mono, muted) and `dot` (`personal|family|work`).

- Use for filters only — never as navigation or for actions (those are `Button`s).
- Keep labels to 1–3 words; put editable values ("Next 90 days") in the chip and open a popover to edit, instead of "· edit" text.
