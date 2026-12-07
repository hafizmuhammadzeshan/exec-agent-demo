# Brand

The owner's monogram and name — the only place the dashboard is "branded".

**Consumer provides:** nothing directly. Wrap the app once in `BrandProvider` with `ownerName` read from the environment; `Brand` reads it through context.

- Monogram = up to two initials on an `accent` disc, set in the display face.
- Subtitle defaults to "Personal dashboard"; pass `subtitle` to change or `false` to hide. `collapsed` shows the monogram only (icon rail).
- Never hard-code a person's or product's name in a component — always `useBrand()`.
