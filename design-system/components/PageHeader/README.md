# PageHeader

Serif page title with a quiet meta line and the three utility icon buttons on the right.

**Consumer provides:** `title`, optional `meta` (date or counts, e.g. "0 open · 0 waiting"), `eyebrow` (greeting), `hero` (Today only), `actions` (override the default widgets/help/theme buttons; pass `null` for none).

- Title in `display-page` (34px) — Today uses `display-hero` (44px). Meta sits on the title's baseline in `ink-3`.
- Put the FocusFilter directly beneath the header, `space-4` below it.
- "Review the week" style prompts become a `Button variant="ghost" size="sm"` in `actions`, not underlined text under the title.
