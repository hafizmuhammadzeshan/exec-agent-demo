# More than one mailbox

The owner can add more Google accounts (Gmail and Google Calendar) and more Microsoft accounts (Outlook mail
and calendar), up to 10, next to their main Gmail and main Outlook. An added account's mail and events join
everything that already reads mail and calendar:

- the inbox and draft replies;
- the routing engine and the priorities;
- Today and the Calendar;
- the P1 blocks' free time;
- Find.

A reply to its mail is drafted in that same account, never sent.

## Adding an account

**The owner, in the dashboard:** Settings → **More email accounts** → choose Google or Microsoft, type the
address → **Add**. A tab opens on the account's sign-in in n8n: sign in with that account and save. The row
shows **Connected** after the next refresh, and its mail is read from the next scan.

**From Claude Code or a shell** (same thing): `POST /api/dash/mailboxes/add {"provider":"microsoft","email":"…"}`,
then open the `signInUrl` it answers.

Signing in needs someone logged in to the client's n8n. For Microsoft, the account's organisation may have to
approve the app first (see the Outlook part of [PLAYBOOK.md](../replicate/PLAYBOOK.md)).

## Which account an item is in

Once there is an extra account, Claude (through the dashboard's MCP) gets an `account` on every
email, meeting, search result and decision: the extra account's address, or "main Google account" /
"main Outlook account". `get_setup` lists the extra accounts. In the dashboard, an extra account's
rows show its address (Find, Sorted email, Inbox, Replies, Calendar). With one mailbox nothing changes.

It comes from the ids (an extra account's ids hold its key), so n8n stores nothing new for it.

## Installing it on a server

Do this once per server, after the dashboard workflows and `ops/signals-intake` are installed. Re-running it
is safe.

```bash
cd ~/ai-build-workshop && git pull
cd ops/mailboxes
python3 install_mailboxes.py --n8n https://n8n.<client>.example.com \
  --secrets ../openclaw-priorities/install/secrets.env --dry-run   # what it would change
python3 install_mailboxes.py --n8n https://n8n.<client>.example.com \
  --secrets ../openclaw-priorities/install/secrets.env
```

Then deploy the dashboard from a branch that has this change (the Settings section and the
`mailboxes/*` endpoints).

**What it needs:**

- the main **Gmail account** credential and/or **Microsoft Outlook account** credential, with a client id
  and secret (connected or not): extra accounts use the same sign-in app;
- the **Dashboard n8n API** credential (`DASH · Security unlock` uses it).

**What it does:**

1. Installs **DASH · util · mailboxes**, the dispatcher.
2. Makes the 13 places that called **DASH · util · outlook** call the dispatcher instead.
3. Patches 5 lines:
   - the engine and the inbox scan count every account's address as the owner's;
   - the calendar names an extra account's events after the account.
4. Installs **DASH · Mailboxes** (`dash/mailboxes/list | add | remove`) and two inactive templates.

Before it changes a workflow, it backs it up to `~/backups/mailboxes-<time>/`.

**Undo:** `--undo` points the 13 places back at util · outlook and reverts the patches. The extra accounts stop
being read; their settings and workflows stay.

## How it works

Every DASH workflow already read two mailboxes: the main Gmail itself, and Outlook through
`DASH · util · outlook` (ops `profile`, `events`, `createEvent`, `deleteEvent`, `listInbox`, `draft`, `search`,
`replies`).

The dispatcher answers the same ops in the same shapes. It does this from util · outlook plus one small
workflow per extra account, `DASH · mailbox · <email>`, made from a template with that account's own
credential.

- **No extra accounts:** its answer is exactly util · outlook's.
- **Ids:** an extra account's message and event ids come back as `<key>~<id>`. A draft or a delete for one of
  them goes to that account. The key is 29 characters, so these ids are longer than 40, which is how the inbox
  already tells a second-mailbox reply from a main-Gmail one.
- **Where the accounts are kept:** in the settings row, as `mailboxes`. `settings/update` cannot change them;
  only `mailboxes/add` and `mailboxes/remove` can.
- **What stays on the main accounts:** new events (capture, Today) and the P1 blocks go to the main Google
  Calendar, as before.
- **Urgent:** an urgent call never moves an extra account's meeting. It counts the meeting as busy and says so.
- **Where the secrets are:** the sign-in app's client id and secret and the n8n API key are written into
  `DASH · Mailboxes`, which only n8n's owner can open.
