# Playbook: replicate Personal OS for a new client

**For Claude Code** (run `/replicate-client`), and for any developer doing it by hand. It sets up a new
client's server the way Alex's and Dana's run (Oct 2026):

- the dashboard;
- n8n with the DASH system;
- Twenty, LiteLLM and OpenClaw, with prioritisation, the chat, the coder, Builder levels and skills;
- optionally WhatsApp.

Everything is fitted to the client's own questionnaire.

Work through the phases in order. Each phase ends with a **check**: do not move on until it passes. Where
it says **STOP — human**, ask the person you are working with to do it, wait, then check it worked.

---

## Ground rules (read first)

1. **Never copy from another client's live server.** The base system comes from `ops/replicate/golden`
   (no data, no keys). Never log in to Alex's, Dana's or anyone else's server for this.
2. **Only this client's access.** The SSH key, the passwords and the keys for this one server. Keep them in
   `clients/<slug>/` (git-ignored) or `install/secrets.env` (mode 600). Never paste a key into a commit,
   a PR, a doc or the chat summary.
3. **Ask before anything outward-facing:** DNS, AWS, GitHub branches, messages to the client.
4. **Say what you did not verify.** The final report lists every check and its result.

## What you need before you start

| #   | Input                                                                                   | From             |
| --- | --------------------------------------------------------------------------------------- | ---------------- |
| 1   | The client's questionnaire CSV (Google Form → response sheet → Download CSV)            | Sales/onboarding |
| 2   | The team list with **emails**: one per line, `Name, email, role, department`            | The client       |
| 3   | A slug (lowercase, unique: `sara`) and the display name (`Sara`)                        | You              |
| 4   | The server: IP and SSH key (Ubuntu 24.04, **16 GB RAM** recommended, 4 GB swap if 8 GB) | Whoever made it  |
| 5   | The domain (`client.example.com`) and someone who can add DNS records                   | Ops              |
| 6   | The AWS account the server is in (for Bedrock), and someone who can edit its IAM        | Ops              |
| 7   | Whether they want WhatsApp (one number per server)                                      | The client       |

---

## Phase 1: the client's profile (local, in the repo)

```bash
mkdir -p clients/<slug>
# put the CSV and team.txt there
pnpm survey:import clients/<slug>/survey.csv --team-file clients/<slug>/team.txt --agent-out clients/<slug>/profile
```

(Node 22.18+, or `node --experimental-strip-types scripts/import-survey.mjs …` on 22.12–22.17.)

- **Errors** are client answers that cannot be used: a delegate who is not on the team, "always
  delegate" with no delegate, a bad time zone. **STOP — human:** get the right answer from the client,
  fix the CSV or team.txt, run again.
- **To talk through at the workshop**: these are fine to carry on with; list them in the final report.
- **Check:** `clients/<slug>/profile/` holds PROFILE.md, ASSISTANT_PROFILE.md, prio.env,
  dashboard-settings.json, survey-settings.json and team.json. **Show PROFILE.md to the human** and ask
  them to confirm it sounds like the client.

## Phase 2: the server base

```bash
ssh -i <key> ubuntu@<ip>
free -g        # under 12 GB RAM and no swap? add 4 GB swap first:
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
curl -sSL https://dokploy.com/install.sh | sudo sh
```

**STOP — human:**

- open `http://<ip>:3000` and create the Dokploy admin;
- in Dokploy → Settings → Git, connect GitHub (your GitHub account) so it can deploy `hafizmuhammadzeshan/exec-agent-demo`.

**Check:** the Dokploy UI loads and lists the GitHub provider.

## Phase 3: DNS

**STOP — human:** create A records pointing at the server IP, either for each host or as one wildcard
`*.<slug>.example.com`. The hosts are `dashboard`, `n8n`, `twenty`, `litellm`, `openclaw`, `manage`
and, with WhatsApp, `waha`.

**Check:** `nslookup n8n.<domain> 1.1.1.1` returns the IP.

## Phase 4: the services in Dokploy

```bash
python3 ops/replicate/tools/gen_env.py --domain <domain> --owner "<Name>" --branch <slug> [--whatsapp] > clients/<slug>/services.env.txt
```

That file holds every new secret, so keep it private. In Dokploy, create a project (e.g. "<Name>"):

1. For **n8n, Twenty, LiteLLM, OpenClaw** (and **WAHA**):
   1. Create Service → Compose → Raw.
   2. Paste `ops/replicate/services/<name>/docker-compose.yml`.
   3. Paste its Environment block from `services.env.txt`.
   4. Add the domain listed there, with the same port and service, and HTTPS on.
   5. Deploy.
2. Create the client's branch: on GitHub, a branch `<slug>` from `main` (ask first).
3. **Dashboard**:
   1. Create Service → Application → GitHub.
   2. Repo `hafizmuhammadzeshan/exec-agent-demo`, branch `<slug>`, build type Dockerfile.
   3. Environment from `services.env.txt`, build arg `OWNER_NAME=<Name>`.
   4. Domain `dashboard.<domain>` on port 3000, autodeploy on.
   5. Deploy. This builds on the server: watch the memory.

**Check:** every URL answers over HTTPS:

- `https://n8n.<domain>/healthz` → 200;
- `https://twenty.<domain>/healthz` → 200;
- `https://litellm.<domain>/health/liveliness` → 200;
- `https://dashboard.<domain>` → 200.

## Phase 5: the apps' first setup (in their UIs)

- **n8n:** create the owner account, then Settings → n8n API → create an API key (all scopes).
- **Twenty:** create the workspace and the admin, then Settings → API → create an API key.
- **LiteLLM** (UI with `LITELLM_UI_USERNAME/PASSWORD`):
  1. Add the model `global.anthropic.claude-haiku-5-5` (provider Bedrock, region ap-southeast-2).
  2. Create a key for the agent, with a daily budget from the survey (`budget.daily`) and a monthly cap
     (`budget.monthly`).
- **Check Bedrock:** a test call from the LiteLLM UI answers.
  - If you get **403 not authorized**, **STOP — human (AWS):** IAM → Roles → `AmazonLightsailInstanceRole`
    → add an inline policy with `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream` on
    `arn:aws:bedrock:*:<account>:inference-profile/global.anthropic.claude-haiku-5-5` and
    `arn:aws:bedrock:*::foundation-model/anthropic.claude-haiku-5-5*`.
  - The account id is in the 403 message.

## Phase 6: the installer (on the server)

```bash
git clone https://github.com/hafizmuhammadzeshan/exec-agent-demo.git ~/ai-build-workshop
cd ~/ai-build-workshop/ops/openclaw-priorities/install
cp config.example.env config.env && cp secrets.example.env secrets.env && chmod 600 secrets.env
```

Copy `clients/<slug>/profile/` to the server (`scp -r … ubuntu@<ip>:~/client-profile`). Then fill in:

- **config.env:** `OWNER_NAME`, `SLUG`, `DOMAIN`, `MODEL`, `PROFILE_DIR=/home/ubuntu/client-profile`,
  `BASE_BRANCH=<slug>`, and `AUTO_MERGE=1` only if the client agreed that small changes go live by
  themselves.
- **secrets.env:** `N8N_API_KEY`, `LITELLM_KEY` (the agent's key from phase 5), `GITHUB_TOKEN` (the
  coder's), and `TWENTY_API_KEY`.

```bash
bash install.sh --check          # every line ✓ (or a warning you understand)
bash install.sh --with-base      # base system from the golden export, the profile, the agents
```

**Check:** the run ends with "Done". In verify you should see `priorities/list`, "chat answers", the key
profiles line, and a pass in watch.log.

## Phase 7: what only the client can do

**STOP — human (with the client or their admin):**

- in n8n, create the credentials **Gmail account** and **Google Calendar account** (exact names) by
  signing in with the account the agent should read;
- if the client is on Microsoft 365 / Outlook (on its own or next to Google), connect Outlook as well
  (see "Outlook" below);
- with WhatsApp: dashboard → WhatsApp → scan the QR with the phone;
- then re-run `bash install.sh --with-base --skip profile` so the workflows that were waiting for those
  credentials get activated.

### Outlook (mail and calendar)

Outlook runs next to Gmail and Google Calendar, never instead of them. Its mail goes through the same
triage (Inbox, suggested tasks, draft replies, engine signals). Its meetings show on Today and Calendar,
the P1 blocks avoid them, and Find searches both. One sub-workflow, **DASH · util · outlook**, does every
Microsoft Graph call.

- **Delegated only:** the credential reads the mailbox and calendar of the person who signs in, never
  anyone else's. Do not add Application permissions to the app.
- **App registration** (Azure portal → App registrations, one app can serve every client):
  1. Supported account types: any organisation directory and personal Microsoft accounts.
  2. Redirect URI (Web): `https://n8n.<domain>/rest/oauth2-credential/callback`, one per client server.
  3. API permissions → Microsoft Graph → **Delegated**: `offline_access`, `User.Read`, `Mail.ReadWrite`,
     `Calendars.ReadWrite`. No `Mail.Send`: replies are only ever saved as drafts.
  4. Certificates & secrets → a client secret; keep its **Value**, not its ID.
- **In n8n:** create the credential **Microsoft Outlook account** (exact name, type Microsoft Outlook
  OAuth2 API):
  - Client ID and the secret Value from the app;
  - Authorization URL `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`;
  - Access Token URL `https://login.microsoftonline.com/common/oauth2/v2.0/token`;
  - custom scopes on: `openid offline_access User.Read Mail.ReadWrite Calendars.ReadWrite`.

  Then **Connect my account** with the client's mailbox. Some companies only allow apps an admin has
  approved; there, **STOP — human (the client's Microsoft admin)**: they approve the app for their
  organisation.

- **Without it:** create the credential anyway (it can stay unconnected). The Outlook steps then report
  "not connected" and everything else runs on Google as before.
- **Writes stay on Google:** new events (capture, Today actions) and the P1 blocks go to Google Calendar.
  A reply draft goes to the mailbox the email came from.

**Check:** Agents → Portals shows "Outlook" and "Calendar · Outlook" connected. Find → a word from a
recent Outlook email finds it.

### More than one mailbox

Install [ops/mailboxes](../mailboxes/README.md) on every server with `install_mailboxes.py`, after the
`ops/signals-intake` installer.

The client then adds their other Google and Microsoft accounts themselves, up to 10: Settings → **More email
accounts**. They need someone logged in to n8n to sign in each one.

**Check:** the added account shows **Connected**, and after the next scan its mail is in the inbox.

### Telegram (text and voice)

The owner talks to the same EA as the dashboard chat on Telegram, by text or voice note, and gets
Priority 1 email and the morning and evening summaries there, outside quiet hours.

- **DASH · Telegram** sends each message to `dash/assistant/ask`, the dashboard chat. It answers, saves
  preferences, re-plans and queues dashboard changes. Voice notes are transcribed on the server by
  whisper, so there is no key and no per-minute cost.
- **DASH · Telegram setup** is used by Settings → Telegram: it shows the bot, swaps it, and links or
  unlinks the chat. It keeps no execution data, because a token passes through it.
- **DASH · Telegram alerts** runs every 15 minutes.
- **Only one chat gets answers:** the linked one, in `settings.integrations.telegramChatId`.

On the server, start whisper once (CPU, about 1 GB of RAM while in use):

```bash
docker run -d --name whisper --restart unless-stopped --network dokploy-network --memory 2g \
  -v whisper-cache:/root/.cache/huggingface \
  -e WHISPER__MODEL=Systran/faster-whisper-small -e WHISPER__INFERENCE_DEVICE=cpu \
  fedirz/faster-whisper-server:latest-cpu
```

In n8n, the credential **Telegram bot** (type Telegram API) must exist; any token will do at first.

Then the client does the rest on the dashboard: **Settings → Telegram**. The steps are written there:

1. Make a bot with @BotFather.
2. Paste its token under **Change bot**.
3. Press **Link** and send the 6-digit code to the bot.

**Check:** a text and a voice note to the bot both get an answer. A voice note's answer starts with
🎙 and what was heard.

## Phase 8: verify and report

Run each and write down the result:

| Check           | How                                                                                | Pass                                                     |
| --------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Dashboard       | open `https://dashboard.<domain>`                                                  | Today loads, shows the owner's name                      |
| Settings        | Settings page                                                                      | Time zone and summary times as in the survey             |
| Prioritisation  | `tail ~/prio/watch.log`                                                            | a recent `done: Saved …` line                            |
| Calendar blocks | the owner's calendar                                                               | "🧭 … P1" blocks inside working hours, not over meetings |
| Chat            | "Ask your EA" → "What should I do first?"                                          | A one-line answer in the client's style                  |
| Skills          | `docker exec <openclaw> node dist/index.js skills info dashboard-mcp --agent main` | ✓ Ready                                                  |
| Coder           | chat → "change the chat title to My EA"                                            | A PR on GitHub against `<slug>`; close it after the test |
| Key profiles    | `… models auth list --agent main`                                                  | exactly one `litellm:` profile                           |

Final report to the human: what is live, the checks and their results, open items (the survey's
"to talk through" list, anything still waiting for the client), and which secrets to store or rotate.

---

## Known problems and fixes

| Symptom                                                    | Cause                                                  | Fix                                                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Server stops answering during a dashboard deploy           | 8 GB and no swap; the build eats the RAM               | add swap (phase 2) or use 16 GB; reboot from the Lightsail console if frozen                                                        |
| `openclaw.<domain>` 403 / "network error" in the chat      | `gateway.trustedProxies` holds an old Traefik IP       | set it to `docker inspect -f '{{(index .NetworkSettings.Networks "dokploy-network").IPAddress}}' dokploy-traefik`, restart OpenClaw |
| Chat or passes fail now and then with 401 "Key is blocked" | OpenClaw still holds an old key in its own store       | `models auth list --agent main`; `models auth logout <old id> --agent main --yes`; restart                                          |
| A pass "finished but no summary", nothing saved            | the save JSON was longer than the model's output limit | `maxTokens` 32000 in openclaw.json (the installer sets it)                                                                          |
| Bedrock 403                                                | the AWS role lacks the model                           | phase 5 policy                                                                                                                      |
| Chat "EA did not answer" after a restart                   | OpenClaw left dokploy-network                          | `docker network connect dokploy-network <openclaw>` (prio-watch.sh also does it)                                                    |
| Calendar blocks of one client deleted by another           | two servers on one calendar with the same marker       | each server has its own `SLUG` (the installer uses it as the marker)                                                                |
| "Google Calendar is not connected" in watch.log            | the OAuth credential expired or was never made         | phase 7                                                                                                                             |
| Survey import errors on a different form version           | columns named differently                              | the importer reads both `T1. Business name` and `T1 … [Business name]`; anything else is listed under "Could not map"               |
