# Installer: the OpenClaw prioritisation agent on a new server

This installer sets up the whole agent side of Personal OS on a client's server with one command:

- prioritisation (P1–P4, "Priority 1 today");
- calendar time-blocks;
- the "Ask your EA" chat;
- the coder (dashboard changes as pull requests).

The dashboard needs no install: it comes from this repo through Dokploy.

## Before you start

The server is Ubuntu with Dokploy and already runs these Dokploy services, as on Alex's and Dana's
servers:

- **Dashboard**: the app from this repo;
- **n8n**;
- **Twenty**;
- **LiteLLM**;
- **OpenClaw**;
- optionally **WAHA** for WhatsApp.

The base DASH system must exist in n8n: about 21 "DASH ·" workflows, about 30 `dash_*` data tables,
and the credentials "Dashboard API Key", "Dashboard Twenty", "Dashboard LiteLLM",
"Gmail account" and "Google Calendar account". If it doesn't, `--with-base` installs it from the golden export
in `ops/replicate/golden` (no data, no keys). For a whole new client from zero, follow
[`ops/replicate/PLAYBOOK.md`](../../replicate/PLAYBOOK.md).

You also need:

- SSH to the server as `ubuntu`, with passwordless sudo;
- `python3`, which Ubuntu has by default;
- the keys listed in `secrets.example.env`;
- the client's profile folder, made from their questionnaire with
  `pnpm survey:import <survey.csv> --agent-out <dir>`, and `PROFILE_DIR` pointing to it. Without it the
  rules use a neutral sample profile.

## Steps

```bash
# on the server
git clone https://github.com/hafizmuhammadzeshan/exec-agent-demo.git ~/ai-build-workshop   # or: git pull
cd ~/ai-build-workshop/ops/openclaw-priorities/install
cp config.example.env config.env && nano config.env         # owner name, slug, domain, time zone, model
cp secrets.example.env secrets.env && nano secrets.env      # n8n API key, LiteLLM key, GitHub token
chmod 600 secrets.env
bash install.sh --check                                     # preflight: finds containers, tests every key
bash install.sh                                             # install (takes 3–5 minutes)
```

Running it again is safe. It updates whatever is already there and never duplicates it.

### What it does

| Step                              | What                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Preflight                      | Finds the OpenClaw, n8n and dashboard containers. Reads the dashboard key and gateway token from them. Tests the n8n API, the LiteLLM model and GitHub push access.                                                                                                                                                                                                                             |
| 2. Base (only with `--with-base`) | Installs the DASH workflows, the data tables (empty) and a neutral settings row from the golden export (`ops/replicate/golden`); from `SOURCE_N8N_URL` only when that is set. Remaps credentials, table ids, workflow ids and the domain.                                                                                                                                                       |
| 3. n8n agent workflows            | Creates the "OpenClaw gateway" credential. Imports or updates **DASH · Priorities**, **DASH · Agent blocks** (with this deployment's block marker) and **DASH · Assistant**, and activates them.                                                                                                                                                                                                |
| 4. Twenty fields                  | Adds `agentPriority`, `agentRank`, `agentReason`, `agentNextStep` and `agentScoredAt` to Task. It does this through a temporary n8n workflow using the "Dashboard Twenty" credential (no Twenty login needed), then deletes that workflow.                                                                                                                                                      |
| 4b. Client profile                | With `PROFILE_DIR`: loads the team and the survey into the engine (`team/set`, `survey/import`) and sets the dashboard's time zone, quiet hours and summary windows. The profile also fills the agent's rules and chat personality (step 5) and its time zone, hours and focus minutes.                                                                                                         |
| 5. OpenClaw                       | Takes a backup, then writes `openclaw.json`: the model (32000 output tokens), the `main` / `assistant` / `coder` agents, chat endpoint on, heartbeat off, trusted proxy, skills from the repo. Installs the rules (`PRIORITIES.md` with the client's profile), the instructions and the scripts, then `prio.env`, `coder.env`, `mcp.env`, the git helper and the repo clone. Restarts OpenClaw. |
| 6. Watchers                       | Installs `~/prio/prio-watch.sh` (every 5 minutes), `~/prio/coder-watch.sh` (every minute) and `~/prio/skills-sync.sh` (every 5 minutes) into the user's crontab.                                                                                                                                                                                                                                |
| 7. Verify                         | Checks `priorities/list`, that the chat answers, the calendar-blocks endpoint, and that OpenClaw holds only one LiteLLM key profile; then runs one prioritisation pass and shows the log.                                                                                                                                                                                                       |

Options:

| Option                                                 | Effect                                   |
| ------------------------------------------------------ | ---------------------------------------- |
| `--check`                                              | Preflight only                           |
| `--with-base`                                          | Also install the base system (golden)    |
| `--skip agent,twenty,profile,openclaw,watchers,verify` | Skip the named steps                     |
| `--no-pass`                                            | Verify without spending tokens on a pass |

## After installing

- **Google:** the client connects Gmail and Google Calendar in n8n, using the credentials named exactly "Gmail account" and "Google Calendar account".
- **Rules:** for a new owner, make their profile from the questionnaire (`pnpm survey:import … --agent-out <dir>`), set `PROFILE_DIR`, and run `bash install.sh --skip agent,twenty,watchers` again.
- **Tests:** follow `../README.md` → "How to test it".

## Notes

- **Model:** Haiku 5.5 (`global.anthropic.claude-haiku-5-5`). If Bedrock answers 403, the server's AWS role needs the model (see the playbook). Preflight tells you.
- **Output limit:** the model gets `maxTokens` 32000. With 8192, a pass over ~30+ tasks ran out of room while writing the save, so nothing was saved (Dana, 15 Oct: "stop reason: length" in the OpenClaw log).
- **Block marker:** `SLUG` gives each deployment its own calendar-block marker. Two deployments sharing one calendar never delete each other's blocks.
- **Secrets:** they stay in `secrets.env` (mode 600, ignored by git), in OpenClaw's `prio.env` and `coder.env`, and in n8n credentials. They are never printed.
- **Backups:** each run first backs up the OpenClaw config and workspace to `~/backups/`.
