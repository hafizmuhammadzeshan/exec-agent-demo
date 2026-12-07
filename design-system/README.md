A white-label personal dashboard: one calm place where an owner sees what all their connected apps (calendar, tasks, email, files, agents) know about today. The UI is quiet and editorial — a serif page title, a sans interface, one orange action colour on deep navy and three life-area colours. Nothing in the UI is branded except the owner's name.

## White-labelling (read first)

- The owner's name comes from ONE environment variable, `OWNER_NAME` (e.g. `OWNER_NAME=Alex Morgan`). Expose it to the client with your framework's prefix: `NEXT_PUBLIC_OWNER_NAME`, `VITE_OWNER_NAME` or `EXPO_PUBLIC_OWNER_NAME`. Optional `PRODUCT_NAME` overrides the name used in sentences; it defaults to the owner's name.
- Wrap the app once in `BrandProvider ownerName={…}`. Every component reads it through `useBrand()` → `{ ownerName, productName, initials }`.
- Never hard-code a person's or product's name in any string. "How long Atlas waits before locking" becomes `` `How long ${productName} waits before locking` ``. "Find — what did Sam say?" stays a generic example.
- The sidebar shows `Brand`: an initials monogram on `accent` plus the full name in the display face. Set `document.title` to `` `${page} · ${ownerName}` `` and generate the favicon from the monogram.
- Greeting on Today: `Good morning, ${firstName}`. Missing env → "Your dashboard", monogram "·", no greeting. Never crash on an empty value.

## Voice

- Sentence case everywhere except section labels (uppercase via CSS, written in sentence case in code).
- Short, factual, second person: "Nothing waiting", "Connect Gmail to see replies here", "Revokes every session and token".
- No slogans in hints ("the empty space is the point" → "All calendars"). No emoji. Dates are human: "Today 3:37", "Fri", "Due 6 May"; 24-hour times in `time` style.
- Every empty or disconnected state says why and offers the next step (`EmptyState`). Never ship an empty bar or an empty card.

## Colour

- Dark is the first theme and the default; Light mirrors it. Settings offers Auto / Light / Dark — set `data-theme="dark|light"` on `<html>`.
- Surfaces climb in four steps: `bg` (page) → `panel` (cards, sidebar) → `panel-2` (inputs, wells, segmented track, hover) → `panel-3` (selected segment, active nav). Separate cards with the `line` border, not shadows.
- Text: `ink` for titles and values, `ink-2` for meta and nav, `ink-3` for hints and timestamps (never on `panel-3`).
- `accent` (orange) is the only action colour: primary button, links, focus ring, non-zero count badges, the calendar now-line, the selected filter chip (`accent-soft` + `accent`). One primary button per view.
- Life areas are fixed and used everywhere the same way: `personal` (blue), `family` (rose), `work` (green), each with a `-soft` fill. The colour always comes with the word (tag) or a legend.
- `success` and `danger` always carry a word or icon. `danger` is reserved for the emergency lock, destructive actions and failures.
- Focus: 2px solid `focus-ring` at 2px offset on every interactive element.

## Type

- Display (Newsreader, serif): page titles only — `display-hero` for Today's day name, `display-page` for other pages, `display-card` for a question heading inside a card ("How was today?").
- Interface (Geist): `label` for section labels (11px, uppercase, tracked), `title` for row titles, `body`, `body-sm` for meta and descriptions, `caption` for tags and legends.
- Figures (Geist Mono): `figure` for at-a-glance numbers, `time` for event times and hour axes. Use tabular numbers.
- Load fonts from Google Fonts (the `@import` at the top of `components/bundle.css`) or self-host the same families.

## Layout

- Desktop (≥1024px): fixed `Sidebar` (`sidebar-width`) + main column (padding `space-8`, max `content-max`). 768–1023px: sidebar collapses to an icon rail. <768px: bottom tab bar, single column.
- Every page has the same top: `PageHeader` (serif title + meta + utility icon buttons) → `FocusFilter` (Everything / Personal / Family / Work, `space-4` below the header) → content grid `space-6` below.
- Content grid: three columns on wide screens (`.pd-grid3`, middle column slightly wider), two at ≤1180px, one at ≤760px. Each column is a stack of `Section`s `space-6` apart; each section holds one `Card`.
- Controls are `control-height` (36px); rows are at least `row-height` (52px). Card padding `space-4`. Radii: `radius-md` for controls, `radius-lg` for cards, `radius-sm` for tags and checkboxes, `radius-full` for chips, badges and switches.

## Page recipes

The `TodayPage` card is the reference composition. Other pages follow the same skeleton:

- **Today** — left: Needs you (TaskRows), From your EA (primary "Talk with EA" + secondary "Dictate to EA"), At a glance (`StatGrid`). Middle: Calendar card (`SegmentedControl` Today/3 days/Week/Month above `CalendarDay`), Next up (`EventRow`s). Right: Your tasks (max 5 `TaskRow`s + "View all"), Close the day (`Composer`), Replies.
- **Tasks** — header meta "3 open · 1 waiting". Main (2/3): block `SegmentedControl` List/Board/Gantt/Done, then a `Chip` row of presets (Next 90 days, This week, Waiting, Delegated, Agent, Recurring) with a Slicers `IconButton` on the right, then a `Card list` of `TaskRow`s. Side (1/3): Waiting on, Gantt preview. Footer hint: "Tasks live in Twenty · Open in Twenty".
- **Brain** — left: Mind dump `Composer`, Talk/Dictate buttons, Find (`SearchField`). Middle: Latest in (`CaptureItem` list), Replies. Right: Memory, Files.
- **Agents** — left: Runs and spend, Portals (`PortalTile` grid), Decision history, Usage. Middle: Agent issues, Last 24 hours. Right: Security checks, Emergency (`Card tone="danger"` with consequence text and `HoldToConfirm`).
- **Settings** — a full page, not a modal; two columns of `Section`s, each a `Card list` of `SettingRow`s. Autonomy rows use `SegmentedControl size="sm"` (Ask me / Propose / Auto). Number settings use `input.pd-number`. Changes save as they're made — no Save button; show a quiet "Saved" toast.

## Iconography

- Line icons only: 24 grid, 1.6 stroke, round caps, `currentColor`, 18px (16px small). The bundle's `Icon` covers the shell; in the app use `lucide-react` with `strokeWidth={1.6}` (Sun, CircleCheck, Lightbulb, Compass, Workflow, Search, Settings, SlidersHorizontal, LayoutGrid, CircleHelp, Moon, Mic, Paperclip, ArrowUp, Lock).
- Icons sit in `ink-2`; the active nav icon is `accent`. Icon-only buttons always have a label (tooltip + aria-label).
- Connected apps: use the app's real logo at 20px inside `PortalTile` when available; otherwise the two-letter mark.

## Motion and states

- Transitions 150ms ease on colour, border and background only. No bouncing or sliding panels.
- Hover: borders step from `line` to `line-strong`, ghost fills to `panel-2`. Pressed/selected: `panel-3`. Disabled: 45% opacity.
- Loading: skeleton rows in `panel-2` at the row's real height — never spinners inside cards.
