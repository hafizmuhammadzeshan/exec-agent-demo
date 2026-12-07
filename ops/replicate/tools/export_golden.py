#!/usr/bin/env python3
"""Export the "golden" base DASH system from a working server, without its data or secrets.

Run ON the source server (Python 3 stdlib, passwordless sudo for docker):

    python3 export_golden.py --out /tmp/golden          # then copy /tmp/golden into ops/replicate/golden

What it writes:
  n8n/workflows/<name>.json  every active "DASH · …" workflow except the agent ones the installer ships
                             itself; staticData and pinData removed; the source domain replaced by
                             {{DOMAIN}}
  n8n/tables.json            every dash_* data table: name, its source id (for remapping) and columns —
                             no rows
  n8n/seed.json              the config rows a new server starts with: a neutral settings row, and empty
                             lock and engine state
  n8n/credentials.json       the credential names and types the workflows use — never their data
  source.json                where and when it came from

It refuses to finish if anything that looks like a key, token or a source-specific email is left.
"""
import argparse, json, os, re, subprocess, sys, time

AGENT_WORKFLOWS = {"DASH · Priorities", "DASH · Agent blocks", "DASH · Assistant"}
SECRET = re.compile(r"sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|xox[bp]-[A-Za-z0-9-]{10,}")


def sh(cmd, input=None):
    r = subprocess.run(cmd, input=input, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"failed: {' '.join(cmd)}\n{r.stderr.strip()[:400]}")
    return r.stdout


def container(pattern):
    names = sh(["sudo", "-n", "docker", "ps", "--format", "{{.Names}}"]).split()
    hits = [n for n in names if re.search(pattern, n)]
    if len(hits) != 1:
        sys.exit(f"need exactly one container matching {pattern}, found {hits}")
    return hits[0]


def psql(db, sql):
    user = sh(["sudo", "-n", "docker", "exec", db, "printenv", "POSTGRES_USER"]).strip()
    name = sh(["sudo", "-n", "docker", "exec", db, "printenv", "POSTGRES_DB"]).strip()
    out = sh(["sudo", "-n", "docker", "exec", "-i", db, "psql", "-U", user, "-d", name, "-At", "-c", sql])
    return [l for l in out.splitlines() if l]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--source-domain", help="e.g. example.com (default: read from the n8n URL)")
    a = ap.parse_args()
    n8n, db = container(r"n8n-[a-z0-9]+-n8n-1$"), container(r"n8n-[a-z0-9]+-n8n-db-1$")
    domain = a.source_domain
    if not domain:
        host = sh(["sudo", "-n", "docker", "exec", n8n, "printenv", "WEBHOOK_URL"]).strip() or \
               sh(["sudo", "-n", "docker", "exec", n8n, "printenv", "N8N_HOST"]).strip()
        domain = re.sub(r"^(https?://)?n8n\.", "", host).strip("/")
    if not domain or "." not in domain:
        sys.exit("could not tell the source domain; pass --source-domain")
    os.makedirs(f"{a.out}/n8n/workflows", exist_ok=True)

    # workflows ------------------------------------------------------------------------------
    sh(["sudo", "-n", "docker", "exec", n8n, "sh", "-c",
        "rm -rf /tmp/golden-x && mkdir -p /tmp/golden-x && n8n export:workflow --all --separate --output=/tmp/golden-x/ >/dev/null 2>&1"])
    tmp = f"/tmp/golden-x-{os.getpid()}"
    sh(["sudo", "-n", "docker", "cp", f"{n8n}:/tmp/golden-x", tmp])
    sh(["sudo", "-n", "chown", "-R", str(os.getuid()), tmp])
    creds, kept = {}, []
    for f in sorted(os.listdir(tmp)):
        w = json.load(open(os.path.join(tmp, f), encoding="utf-8"))
        name = w.get("name", "")
        if not name.startswith("DASH · ") or name in AGENT_WORKFLOWS or not w.get("active"):
            continue
        out = {k: w[k] for k in ("id", "name", "nodes", "connections", "settings") if k in w}
        out["settings"] = {"executionOrder": (w.get("settings") or {}).get("executionOrder", "v1")}
        for n in out["nodes"]:
            for t, v in (n.get("credentials") or {}).items():
                creds[v.get("name")] = t
        s = json.dumps(out, ensure_ascii=False, indent=2).replace(domain, "{{DOMAIN}}")
        fn = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") + ".json"
        open(f"{a.out}/n8n/workflows/{fn}", "w", encoding="utf-8").write(s + "\n")
        kept.append(name)
    sh(["rm", "-rf", tmp])

    # tables (schema only) -------------------------------------------------------------------------
    tables = []
    for line in psql(db, "select id, name from data_table where name like 'dash\\_%' order by name"):
        tid, name = line.split("|", 1)
        cols = []
        for c in psql(db, f"select name, type from data_table_column where \"dataTableId\"='{tid}' order by index"):
            cn, ct = c.split("|", 1)
            cols.append({"name": cn, "type": ct})
        tables.append({"name": name, "sourceId": tid, "columns": cols})
    json.dump(tables, open(f"{a.out}/n8n/tables.json", "w"), indent=2)

    # seed rows: neutral config only, never the source's data ------------------------------------
    seed = {
        "dash_settings": [{"key": "main", "value_json": json.dumps({
            "integrations": {"twentyUrl": "https://twenty.{{DOMAIN}}", "notifyEmail": ""},
            "theme": "auto", "timezone": "{{TIMEZONE}}", "hideSensitive": False, "locked": False,
            "quietHours": {"start": "18:30", "end": "09:00"},
            "notifications": {"devices": [], "telegram": False},
            "autonomy": {"emailDrafts": "propose", "calendarProposals": "ask", "filingCaptures": "ask",
                         "taskChanges": "ask", "bills": "ask", "memoryWrites": "ask"},
            "schedules": {"needsYou": {"windows": ["09:00-09:30", "13:00-13:30", "18:00-18:30"], "respectQuietHours": True}},
            "security": {"lockAfterMin": 15, "lockOnPutDown": True},
            "taskWindowDays": 90, "keepRecentFilesDays": 14, "stopListeningAfterSec": 60, "searchResults": 50,
            "eaCalendarId": None, "assistant": {"canAct": False}})}],
        "dash_lock_state": [{"key": "current", "agents_paused": False, "locked_at": "", "reason": "",
                             "workflows": "[]", "unlocked_at": "", "resumed_at": ""}],
    }
    json.dump(seed, open(f"{a.out}/n8n/seed.json", "w"), indent=2)
    json.dump([{"name": k, "type": v} for k, v in sorted(creds.items())],
              open(f"{a.out}/n8n/credentials.json", "w"), indent=2)
    version = sh(["sudo", "-n", "docker", "exec", n8n, "n8n", "--version"]).strip()
    json.dump({"exportedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sourceDomain": "{{DOMAIN}}",
               "n8nVersion": version, "workflows": kept, "tables": len(tables)},
              open(f"{a.out}/source.json", "w"), indent=2)

    # the safety net: nothing secret or source-specific may be left -------------------------------
    problems = []
    for root, _, files in os.walk(a.out):
        for f in files:
            text = open(os.path.join(root, f), encoding="utf-8").read()
            for m in SECRET.findall(text):
                problems.append(f"{f}: looks like a secret ({m[:6]}…)")
            if domain in text:
                problems.append(f"{f}: still mentions {domain}")
    if problems:
        sys.exit("refusing: " + "; ".join(problems[:10]))
    print(f"golden export: {len(kept)} workflows, {len(tables)} tables, {len(creds)} credential names, n8n {version}")
    print(f"written to {a.out}; source domain {domain} replaced by {{{{DOMAIN}}}}")


if __name__ == "__main__":
    main()
