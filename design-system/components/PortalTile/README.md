# PortalTile

A connected app ("portal") tile that opens the app or its settings.

**Consumer provides:** `name`, `mark` (2 letters, or swap in the app's real logo as an `<img>` 20px), `detail`, `connected`, `onClick`.

- Status dot is `success` when connected and the text says so; disconnected says "Not connected" in `ink-3`.
- Lay out with `.pd-portals` (auto-fill, 132px min).
