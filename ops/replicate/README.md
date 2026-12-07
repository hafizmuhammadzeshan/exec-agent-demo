# Replicate Personal OS for a new client

Set up a new client's Personal OS from this repo: the same system Alex and Dana run, fitted to the
client's own questionnaire. You change a few settings and give it their survey; the kit does the rest.

There are two ways to run it:

- **With Claude Code** (recommended): open this repo in VS Code with Claude Code and run
  **`/replicate-client`**. It follows [PLAYBOOK.md](PLAYBOOK.md), runs the scripts, checks each step,
  fixes the known problems, and stops when a person has to act (DNS, AWS, Google sign-in, WhatsApp QR).
- **By hand:** follow [PLAYBOOK.md](PLAYBOOK.md) phase by phase. Every step is a command or a click.

## What you give it

| Input                                                 | Example                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| The client's questionnaire (CSV from the Google Form) | `clients/sara/survey.csv`                                  |
| Their team, with emails                               | `clients/sara/team.txt`: `Ben, ben@acme.com, Sales, sales` |
| Slug and display name                                 | `sara`, `Sara`                                             |
| A server (Ubuntu, 16 GB RAM) with SSH, and a domain   | `client.example.com`                                       |

`clients/` is git-ignored: it holds personal data and secrets. Never commit it.

## What is in the kit

| Piece                              | What it does                                                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm survey:import … --agent-out` | Reads the questionnaire and writes the client's profile for the agent: who they are, how to work with them, their hours and summary times, team and settings ([docs/survey](../../docs/survey/README.md)) |
| `golden/`                          | The base DASH system (n8n workflows, tables, a neutral settings row), exported from a working server with **no data and no keys**                                                                         |
| `services/`                        | The Dokploy compose files for n8n, Twenty, LiteLLM, OpenClaw, WAHA, and the dashboard app's settings                                                                                                      |
| `tools/gen_env.py`                 | Every service's Environment block for the new domain, with fresh secrets                                                                                                                                  |
| `tools/export_golden.py`           | Refreshes `golden/` from a working server, refusing if a key or the source domain slips through                                                                                                           |
| `../openclaw-priorities/install/`  | The installer: the base system from `golden/`, the client's profile, the agents (prioritisation, chat, coder, Builder levels), skills, watchers, and checks                                               |

## The steps in short

1. **Profile:**
   ```
   pnpm survey:import clients/<slug>/survey.csv --team-file clients/<slug>/team.txt --agent-out clients/<slug>/profile
   ```
   Fix any errors with the client.
2. **Server:** swap if under 12 GB, then install Dokploy. _A person_ creates the Dokploy admin and connects GitHub.
3. **DNS:** _a person_ points `*.<slug>.example.com` at the server.
4. **Services:** `tools/gen_env.py`, then create the compose services and the dashboard (branch `<slug>`) in Dokploy.
5. **Apps:** the n8n owner and API key, the Twenty workspace and API key, and in LiteLLM the Haiku model plus a key with a budget. _A person_ adds the AWS Bedrock permission if needed.
6. **Installer:** on the server, run `bash install.sh --check`, then `bash install.sh --with-base` with `PROFILE_DIR` set.
7. **Client:** _with the client_, connect Gmail and Calendar in n8n, scan the WhatsApp QR, then re-run the installer.
8. **Verify** with the checklist in the playbook, and send the report.

Plan for about 1–2 hours of work, plus the waiting on DNS, AWS and the client.

## Keeping the kit current

- **Base system changed** (new or updated DASH workflows): run `tools/export_golden.py` on a working
  server and commit the new `golden/`. Check the diff: it must have no data and no keys (the tool refuses
  them anyway).
- **New lesson learned:** add it to "Known problems and fixes" in the playbook, and to the installer if a
  check can catch it.
- **Updates for existing clients:** each client's dashboard deploys from its own branch, which the coder
  keeps merged with `main`; agent changes go out by re-running the installer on their server.
