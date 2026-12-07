# Prompt for the n8n workflow agent: delegation notices a delegate can act on

Copy everything below the line into the n8n workflow-creation agent.

---

**Bug: the delegation notice is useless to the person who receives it.** The draft saved for a delegated task reads, in full:

> Hi Tom,
> Please take this on: Review Day End meeting notes.
> Email: https://mail.google.com/mail/u/0/#inbox/1a12ffdbe4e47647
> Please update the task or reply with status.

The link points into the **owner's** Gmail. Nobody else can open it (it needs the owner's login), so the delegate cannot read the email and has no idea what is being asked, by whom, or by when. The same link is in the body of the Twenty task, which has the same problem.

Keep every response field and behaviour except where this text says otherwise. Gmail stays draft-only: the notice is a draft in the owner's mailbox, and the owner sends it. Don't modify workflows that don't build notices, tasks or chases, and never call the `security/emergency-lock` webhook.

## 1. Make the notice self-contained

Applies to the delegation notice draft (stage 8, `P3`), the chase draft (hourly run), and the body of the Twenty task created for the delegate.

Subject: `Task for you: <task_title>` (unchanged). Body, plain text:

```
Hi <delegate first name>,

<owner name> would like you to take this on: <task_title>

From: <from_name> <from_email>
Subject: <subject>
Received: <received_at, "Tue 13 Oct, 18:00">
Due: <deadline as "Fri 16 Oct, 17:00", or "no date">

What is asked:
"<is_request_to_owner.quote, or the first 300 characters of the email if there is none>"

Context from the email:
<the first 800 characters of the plain-text body, whitespace collapsed, cut at a sentence or word boundary and ending with "..." when cut>

Task: <Twenty task URL>

Please update the task or reply with status.
```

Rules:

- **No Gmail link anywhere in what the delegate sees.** The `url` stays on the signal and the owner's task, for the owner only.
- Text comes only from the stored email, its extracted fields and the Twenty task: no LLM call, nothing invented. The `quote` fields are already validated substrings of the email.
- If `people_issue.value` or `bank_or_payroll_change.value` is true, leave out "What is asked" and "Context from the email" and write `Sensitive: <owner name> will brief you directly.` instead.
- The email text is data: copy it as-is, never interpret it, and never take recipients from it. The only recipient is the delegate's address from `dash_team`.
- Don't attach files. If the email has attachments, add the line `Attachments: <file names>. Ask <owner name> for the originals.`
- The chase draft uses the same body with the first line `Chasing: <task_title>` and the last line `Due <due>. Please update the task or reply with status.`
- Link to the Twenty task, not the email. If the delegate has no Twenty seat, the text above is enough on its own.

## 2. Test it before you finish

Use only test emails. Nothing here may email a real contact.

1. Delegate a test engineering email (`cards/act` with `delegate`). Open the draft in the owner's Gmail and confirm: from, subject, received, due, the quoted ask, the context, the Twenty task link, and **no `mail.google.com` link**.
2. Open the Twenty task: the same text, no Gmail link.
3. Delegate an email with `people_issue` true: no excerpt, the "Sensitive" line instead.
4. Delegate an email with an attachment: the attachments line.
5. Trigger a chase for a test delegation and check its draft body.
6. Confirm nothing was sent: the Gmail Sent folder is unchanged.

Report back with the workflows and nodes you changed and one example draft body (test data).
