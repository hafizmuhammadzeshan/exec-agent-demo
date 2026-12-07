# OpenClaw skills

Skills for the owner's OpenClaw agents, kept in GitHub. Each folder is one skill: a `SKILL.md`
(frontmatter `name` and `description`, then instructions) plus any helper scripts it needs.

| Skill                                     | What it does                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`dashboard-mcp`](dashboard-mcp/SKILL.md) | Reads the dashboard (priorities, day, calendar, tasks, email, search) through its read-only MCP server |

## How a server gets them

`ops/openclaw-priorities/skills-sync.sh` runs every 5 minutes from the ubuntu crontab:

1. It keeps a clone of this repo inside the OpenClaw volume (`/home/node/.openclaw/skills-src`).
2. It runs `git pull` on `main`.

OpenClaw loads this folder through `skills.load.extraDirs` and watches it. So a skill merged to `main`
reaches the agents within about 5 minutes, with no restart. New sessions pick it up.

The agents that see these skills are those without their own skills list. On Alex's and Dana's
servers that is `main`; the chat agent `assistant` and the `coder` have `skills: []`.

## Secrets

Never put a key in this folder. A skill that needs one reads it from a file in the OpenClaw volume.
For example, `dashboard-mcp` reads `/home/node/.openclaw/mcp.env`:

```
DASH_MCP_URL=https://dashboard.<owner>.example.com/api/mcp
DASH_MCP_KEY=<the dashboard's MCP_API_KEY>
```

## Adding a skill

1. Create `skills/<name>/SKILL.md`. Use a lowercase, hyphenated `name` that matches the folder, and a
   one-line `description` under 160 characters.
2. Put helper scripts under `skills/<name>/scripts/` and refer to them as `{baseDir}/scripts/...`.
3. Open a pull request and merge it.

The next sync installs it.
