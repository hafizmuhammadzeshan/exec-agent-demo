# Prompt for the n8n workflow agent: say where each decision card came from

Copy everything below the line into the n8n workflow-creation agent.

---

**Small addition to `cards/list` (and `cards/act`'s returned card, if it returns one).** The dashboard's Decisions list shows what the agent needs from the owner, but not where the item came from. The owner wants each card to say so: "Gemini meeting notes", "Email from Priya Shah", "Calendar", and so on.

Keep every other field and behaviour. This is additive: do not rename or remove anything, and do not change `signals/*`. Gmail stays draft-only, and never call the `security/emergency-lock` webhook.

## 1. Two new fields on every card item

| Field         | Type           | Value                                                                                        |
| ------------- | -------------- | -------------------------------------------------------------------------------------------- |
| `source`      | string or null | The linked signal's `source` (`gmail`, `calendar`, `twenty`). `null` when `signalId` is null |
| `sourceLabel` | string or null | A short label for a person to read, built as below. `null` when `source` is `null`           |

Build `sourceLabel` in code, not with the model, from the signal's sender and subject. First match wins:

| Rule                                                                                                        | `sourceLabel`              |
| ----------------------------------------------------------------------------------------------------------- | -------------------------- |
| From address is `gemini-notes@google.com`, or subject starts with `Notes:` and the sender name is `Gemini`  | `Gemini meeting notes`     |
| From address contains `read.ai`, or sender name is `Read AI`                                                | `Read AI meeting report`   |
| From address or sender name matches a known note taker (`otter.ai`, `fireflies.ai`, `fathom.video`, `tldv`) | `<Product> meeting notes`  |
| `source` is `calendar`                                                                                      | `Calendar`                 |
| `source` is `twenty`                                                                                        | `Twenty task`              |
| `source` is `gmail` and the sender has a display name                                                       | `Email from <sender name>` |
| `source` is `gmail`                                                                                         | `Email`                    |

Keep the note-taker patterns in one constant (one place to add another tool). Cap `sourceLabel` at 40 characters; truncate the sender name, not the prefix.

For cards with no signal (`signalId` null, for example a budget or stale-source `notice`), set both fields to `null`. Do not invent a source.

## 2. Example

```json
{
  "id": "c_104",
  "kind": "notice",
  "signalId": "gmail:18f2b…",
  "source": "gmail",
  "sourceLabel": "Gemini meeting notes",
  "title": "Not picked up: Follow up with interested prospects",
  "preview": "Jo Smith has not acknowledged this within a working day. It is back in your queue.",
  "status": "pending",
  "createdAt": "2026-10-12T09:40:00+01:00",
  "payload": { "options": ["dismiss"], "type": "not_cleared" }
}
```

## 3. Check and report

1. Paste the raw `cards/list` response (`status: "pending"`, `limit: 20`) showing at least one card with each of: a note-taker label, `Email from <name>`, and both fields `null`.
2. Say which note-taker patterns you matched, and how many pending cards currently get the plain `Email` label because no pattern fits (so the owner can name the senders to add).
3. Confirm no existing field changed.
