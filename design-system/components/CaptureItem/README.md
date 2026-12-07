# CaptureItem

One item in the Brain "Latest in" feed: what came in, where it was filed, and its labels.

**Consumer provides:** `text`, `routedTo` (agent or destination), `via` (typed/voice + origin), `when`, `tags` (area ids, "unlabelled", or `{label,tone}`), `onEdit`.

- Sentence case for meta ("Typed · Close the day"); the route arrow + destination is the most important meta, so it's `ink-2` and first.
