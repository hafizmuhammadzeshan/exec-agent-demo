---
name: replicate-client
description: Set up Personal OS for a new client from this repo (Dokploy services, base system, the client's survey, agents), following ops/replicate/PLAYBOOK.md.
---

# Replicate Personal OS for a new client

You are setting up a new client's Personal OS: the system Alex and Dana run, fitted to this client's
questionnaire. Everything you need is in this repo.

1. Read `ops/replicate/PLAYBOOK.md` in full before doing anything. Follow its phases in order and do
   each phase's **check** before moving on.
2. First ask the person you are working with for the inputs in "What you need before you start". Ask
   for anything missing in one message: the survey CSV, the team with emails, the slug and name, the
   server IP and SSH key, the domain, the AWS account, and whether they want WhatsApp.
3. Keep this client's files in `clients/<slug>/` (git-ignored). Never commit them, never print a secret
   in full, and never put one in a PR or a doc.
4. At every **STOP — human** step:
   - say exactly what the person must do and where;
   - wait;
   - then run the check yourself.
5. Never connect to another client's server, and never copy from one: the base system comes only from
   `ops/replicate/golden`.
6. Ask before anything outward-facing: DNS, AWS IAM, creating a GitHub branch, messages to the client.
7. When something fails, look it up in the playbook's "Known problems and fixes" before improvising. If
   you find a new problem and its fix, say so at the end, so the playbook can be updated.
8. Finish with the report described in phase 8:
   - what is live;
   - each check and its result;
   - open items for the client;
   - which secrets the person should store and which to rotate.
