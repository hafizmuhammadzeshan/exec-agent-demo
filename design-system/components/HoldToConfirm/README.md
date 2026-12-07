# HoldToConfirm

Destructive action that needs a deliberate press-and-hold (Emergency lock).

**Consumer provides:** `onConfirm`, `duration` (ms, default 1200), label as children.

- A `danger` fill sweeps across while held; releasing early cancels. Keyboard: hold Space/Enter.
- Always state the consequence next to it ("Revokes every session and token, freezes the vault, pauses agents") and the hold time below.
