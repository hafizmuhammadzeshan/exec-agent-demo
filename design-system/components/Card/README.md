# Card

The single container surface: `panel` fill, `line` border, `radius-lg`.

**Consumer provides:** children; `padded` for free content, `list` for stacked rows (adds hairline dividers), `tone="danger"` for the emergency card.

- Never nest cards. Inside a card use `panel-2` wells (inputs, composer) instead.
- Rows inside a `list` card bring their own padding (`TaskRow`, `EventRow`, `CaptureItem`, `SettingRow`).
