# Handoff for the coding agent

This folder is the design system for the white-label personal dashboard. Rebuild the existing dashboard UI to match it. Keep all existing features, data wiring and routes — this is a visual/UI rewrite, not a logic rewrite.

## Files
- `README.md` — the rules (colour, type, layout, page recipes, white-labelling). Follow it.
- `tokens.css` — all CSS variables, dark (default) + light (`<html data-theme="light">`). Import globally.
- `tokens.json` — same tokens as data (use for Tailwind config if the project uses Tailwind).
- `components/bundle.css` — the component styles (`pd-*` classes). Can be imported as-is.
- `components/bundle.js` — reference React implementations (plain `React.createElement`, global `window.Dash`). Port each to a typed React component in the app; keep class names and behaviour.
- `components/index.d.ts` — the props for every component.
- `components/<Name>/README.md` — usage rules per component; `preview.html` shows example usage.
- `components/TodayPage/preview.html` + `reference/today-*.png` — the reference composition for the Today page.

## White-label
Read the owner name from env `OWNER_NAME` (client-exposed with the framework prefix: `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_`). Wrap the app in `BrandProvider`; use `useBrand()` everywhere a name appears. Remove every hard-coded "Atlas" string.

## Done when
1. Every page (Today, Tasks, Brain, Life, Agents, Find, Settings) uses the shell (Sidebar + PageHeader + FocusFilter) and the components above.
2. Today matches `reference/today-dark.png` in layout.
3. Light/dark/auto theme switch works via `data-theme`.
4. Changing `OWNER_NAME` and restarting changes the name everywhere; no "Atlas" left (`grep -ri atlas src` returns nothing).
