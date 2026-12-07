#!/usr/bin/env python3
"""
Personal OS: installer for the OpenClaw prioritisation agent, the EA chat and the coder.

Run it ON THE CLIENT SERVER (Ubuntu, Dokploy, passwordless sudo for docker), from this folder:

    cp config.example.env config.env      # fill it in
    cp secrets.example.env secrets.env    # fill it in, then: chmod 600 secrets.env
    bash install.sh --check               # preflight only: finds containers, tests every key
    bash install.sh                       # install (safe to run again: it updates, never duplicates)
    bash install.sh --with-base           # also copy the base DASH system from SOURCE_N8N_URL

Steps: preflight → (base) → n8n agent workflows → Twenty fields → OpenClaw → watchers → verify.
Every step is idempotent. Secrets are never printed; they travel in memory or files with mode 600.
Standard library only (Python 3.10+).
"""
import argparse, json, os, re, secrets as pysecrets, subprocess, sys, time, urllib.error, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
OPS = os.path.dirname(HERE)
TEMPLATES = os.path.join(HERE, "templates")
GOLDEN = os.path.join(os.path.dirname(OPS), "replicate", "golden")  # ops/replicate/golden
AGENT_WORKFLOWS = {"DASH · Priorities": "dash-priorities.json", "DASH · Agent blocks": "dash-agent-blocks.json", "DASH · Assistant": "dash-assistant.json"}
TWENTY_FIELDS = [
    {"name": "agentPriority", "label": "Agent priority", "type": "SELECT", "icon": "IconFlag",
     "description": "Set by the prioritisation agent: P1 urgent+important, P2 important, P3 urgent not important, P4 neither",
     "options": [{"value": "P1", "label": "P1 · Do now", "color": "red", "position": 0}, {"value": "P2", "label": "P2 · Plan", "color": "orange", "position": 1},
                 {"value": "P3", "label": "P3 · Delegate", "color": "blue", "position": 2}, {"value": "P4", "label": "P4 · Drop", "color": "gray", "position": 3}]},
    {"name": "agentRank", "label": "Agent rank", "type": "NUMBER", "icon": "IconSortAscendingNumbers", "description": "Order of work across all open tasks (1 = first)"},
    {"name": "agentReason", "label": "Agent reason", "type": "TEXT", "icon": "IconBulb", "description": "One line on why the agent gave this priority"},
    {"name": "agentNextStep", "label": "Agent next step", "type": "TEXT", "icon": "IconArrowRight", "description": "The next concrete step the agent suggests"},
    {"name": "agentScoredAt", "label": "Agent scored at", "type": "DATE_TIME", "icon": "IconClock", "description": "When the agent last scored this task"},
]

# ── output ──────────────────────────────────────────────────────────────────
def say(msg): print(msg, flush=True)
def ok(msg): say(f"  ✓ {msg}")
def warn(msg): say(f"  ! {msg}")
class Stop(Exception): pass
def die(msg): raise Stop(msg)

# ── config ──────────────────────────────────────────────────────────────────
def load_env(path, into):
    if not os.path.exists(path):
        return into
    for raw in open(path, encoding="utf-8"):
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.strip().strip('"').strip("'")
        v = re.sub(r"\$\{(\w+)\}", lambda m: into.get(m.group(1), os.environ.get(m.group(1), "")), v)
        into[k.strip()] = v
    return into

def load_profile(c):
    """The client's survey, as `pnpm survey:import <csv> --agent-out <dir>` wrote it (PROFILE_DIR). Its
    time zone, working day and focus minutes win over config.env. Without one, a neutral sample (the
    example survey's "Jane Doe") fills the rules, and the installer says so."""
    d = c.get("PROFILE_DIR")
    if d:
        d = os.path.expanduser(d)
        for f in ("PROFILE.md", "ASSISTANT_PROFILE.md", "prio.env", "dashboard-settings.json", "survey-settings.json"):
            if not os.path.exists(os.path.join(d, f)):
                die(f"PROFILE_DIR {d} has no {f}: make it with  pnpm survey:import <survey.csv> --agent-out {d}")
        p = {}
        load_env(os.path.join(d, "prio.env"), p)
        for src, dst in (("PRIO_TZ", "TIMEZONE"), ("WORK_START", "WORK_START"), ("WORK_END", "WORK_END"), ("FOCUS_MINUTES", "FOCUS_MINUTES")):
            if p.get(src):
                c[dst] = p[src]
        c["PROFILE_DIR"] = d
    else:
        d = os.path.join(TEMPLATES, "sample-profile")
        c["_SAMPLE_PROFILE"] = True
    c["_PROFILE"] = open(os.path.join(d, "PROFILE.md"), encoding="utf-8").read()
    c["_ASSISTANT_PROFILE"] = open(os.path.join(d, "ASSISTANT_PROFILE.md"), encoding="utf-8").read()

def config():
    c = {}
    load_env(os.path.join(HERE, "config.env"), c)
    sec = os.path.join(HERE, "secrets.env")
    if os.path.exists(sec) and (os.stat(sec).st_mode & 0o077):
        die("secrets.env is readable by others: run  chmod 600 secrets.env")
    load_env(sec, c)
    for k in list(c):
        if os.environ.get(k):
            c[k] = os.environ[k]
    load_profile(c)
    need = ["OWNER_NAME", "SLUG", "DOMAIN", "TIMEZONE", "MODEL", "N8N_API_KEY", "LITELLM_KEY"]
    missing = [k for k in need if not c.get(k)]
    if missing:
        die("missing in config.env / secrets.env: " + ", ".join(missing))
    d = c["DOMAIN"]
    c.setdefault("N8N_URL", f"https://n8n.{d}")
    c.setdefault("TWENTY_URL", f"https://twenty.{d}")
    c.setdefault("LITELLM_URL", f"https://litellm.{d}")
    c.setdefault("WORK_START", "09:00"); c.setdefault("WORK_END", "18:00"); c.setdefault("FOCUS_MINUTES", "300")
    c.setdefault("MODEL_LABEL", c["MODEL"].split(".")[-1] + " via OpenClaw")
    c.setdefault("BLOCK_MARKER", c["SLUG"])
    c.setdefault("BLOCK_PREFIX", f"🧭 {c['OWNER_NAME']} P1 ·")
    c.setdefault("ENABLE_CODER", "1"); c.setdefault("GITHUB_REPO", "hafizmuhammadzeshan/exec-agent-demo")
    c.setdefault("BASE_BRANCH", "main"); c.setdefault("AUTO_MERGE", "0")
    c.setdefault("PRIO_DIR", os.path.expanduser("~/prio"))
    for k in ("N8N_URL", "TWENTY_URL", "LITELLM_URL"):
        c[k] = c[k].rstrip("/")
    c["DASH_BASE"] = c["N8N_URL"] + "/webhook/dash"
    return c

# ── shell / docker ──────────────────────────────────────────────────────────
def run(cmd, input=None, check=True):
    p = subprocess.run(cmd, input=input, capture_output=True, text=True, encoding="utf-8")
    if check and p.returncode != 0:
        die(f"command failed: {' '.join(cmd[:4])}… → {p.stderr.strip()[:300]}")
    return p.stdout

def docker(*args, input=None, check=True):
    return run(["sudo", "-n", "docker", *args], input=input, check=check)

def container_env(name, var):
    return docker("exec", name, "printenv", var, check=False).strip()

def find_container(explicit, must, avoid=()):
    names = docker("ps", "--format", "{{.Names}}").split()
    if explicit:
        if explicit not in names:
            die(f"container {explicit} is not running")
        return explicit
    hits = [n for n in names if all(m in n for m in must) and not any(a in n for a in avoid)]
    if len(hits) != 1:
        die(f"could not pick one container for {must} (found {hits or 'none'}); set it in config.env")
    return hits[0]

def write_root(path, content, mode="600", owner="1000:1000"):
    """Write a file inside the OpenClaw volume (root-owned path) as uid 1000, the container's node user."""
    run(["sudo", "-n", "mkdir", "-p", os.path.dirname(path)])
    run(["sudo", "-n", "tee", path], input=content)
    run(["sudo", "-n", "chmod", mode, path])
    run(["sudo", "-n", "chown", owner, path])
    run(["sudo", "-n", "chown", owner, os.path.dirname(path)])

def read_root(path):
    return run(["sudo", "-n", "cat", path], check=False)

# ── http ────────────────────────────────────────────────────────────────────
def http(method, url, headers=None, body=None, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    h = {"content-type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace")
            return r.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw[:300]}
    except Exception as e:
        return 0, {"error": str(e)[:300]}

class N8n:
    def __init__(self, url, key):
        self.url, self.h = url.rstrip("/") + "/api/v1", {"X-N8N-API-KEY": key}
    def call(self, method, path, body=None):
        st, d = http(method, self.url + path, self.h, body)
        if st >= 400 or st == 0:
            die(f"n8n {method} {path} → {st} {str(d)[:200]}")
        return d
    def all(self, path):
        out, cursor = [], None
        while True:
            d = self.call("GET", path + ("&" if "?" in path else "?") + "limit=100" + (f"&cursor={cursor}" if cursor else ""))
            out += d.get("data", [])
            cursor = d.get("nextCursor")
            if not cursor:
                return out

def dash(c, path, body=None, timeout=150):
    return http("POST", f"{c['DASH_BASE']}/{path}", {"X-Dashboard-Key": c["_DASH_KEY"]}, body or {}, timeout)

# ── steps ───────────────────────────────────────────────────────────────────
def preflight(c):
    say("1. Preflight")
    run(["sudo", "-n", "true"])
    docker("ps", "-q")
    # a dashboard build on a small box with no swap froze Dana's server twice (15 Oct 2026)
    mem = {l.split(":")[0]: int(l.split()[1]) for l in open("/proc/meminfo") if l.split(":")[0] in ("MemTotal", "SwapTotal")}
    ram_gb, swap_gb = mem.get("MemTotal", 0) / 1048576, mem.get("SwapTotal", 0) / 1048576
    if ram_gb < 12 and swap_gb < 2:
        warn(f"{ram_gb:.0f} GB RAM and no swap: a dashboard build can freeze this server. Add swap first: "
             "sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile "
             "&& echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab   (or use a 16 GB server)")
    else:
        ok(f"memory: {ram_gb:.0f} GB RAM, {swap_gb:.0f} GB swap")
    c["_OC"] = find_container(c.get("OPENCLAW_CONTAINER"), ["openclaw"], ["init", "db"])
    c["_N8N_C"] = find_container(c.get("N8N_CONTAINER"), ["n8n"], ["db", "runner"])
    c["_DASH_C"] = find_container(c.get("DASHBOARD_CONTAINER"), ["dashboard"])
    ok(f"containers: openclaw={c['_OC']}  n8n={c['_N8N_C']}  dashboard={c['_DASH_C']}")
    c["_DASH_KEY"] = container_env(c["_DASH_C"], "DASHBOARD_API_KEY") or die("dashboard has no DASHBOARD_API_KEY")
    c["_GW_TOKEN"] = container_env(c["_OC"], "OPENCLAW_GATEWAY_TOKEN") or die("openclaw has no OPENCLAW_GATEWAY_TOKEN")
    ok("read the dashboard key and the OpenClaw gateway token from the containers")
    mounts = json.loads(docker("inspect", "-f", "{{json .Mounts}}", c["_OC"]))
    vol = next((m["Source"] for m in mounts if m.get("Destination") == "/home/node/.openclaw"), None) or die("openclaw has no /home/node/.openclaw volume")
    c["_VOL"] = vol
    ok(f"openclaw data volume: {vol}")
    c["_N8N"] = N8n(c["N8N_URL"], c["N8N_API_KEY"])
    c["_N8N"].call("GET", "/workflows?limit=1")
    ok(f"n8n API answers at {c['N8N_URL']}")
    st, d = dash(c, "settings/get")
    ok("dashboard key works against n8n") if st == 200 else warn(f"dash/settings/get → {st} (the base DASH system may be missing; use --with-base)")
    st, d = http("POST", c["LITELLM_URL"] + "/v1/chat/completions", {"Authorization": "Bearer " + c["LITELLM_KEY"]},
                 {"model": c["MODEL"], "max_tokens": 8, "messages": [{"role": "user", "content": "Reply: ok"}]})
    if st != 200:
        die(f"LiteLLM model {c['MODEL']} did not answer ({st}): {str(d)[:200]} — check MODEL / the key / the AWS role")
    ok(f"LiteLLM answers with {c['MODEL']}")
    if c["ENABLE_CODER"] == "1":
        if not c.get("GITHUB_TOKEN"):
            die("ENABLE_CODER=1 needs GITHUB_TOKEN in secrets.env (or set ENABLE_CODER=0)")
        st, d = http("GET", f"https://api.github.com/repos/{c['GITHUB_REPO']}", {"Authorization": "Bearer " + c["GITHUB_TOKEN"], "accept": "application/vnd.github+json"})
        if st != 200 or not (d.get("permissions") or {}).get("push"):
            die(f"GitHub token cannot push to {c['GITHUB_REPO']} ({st})")
        ok(f"GitHub token can push to {c['GITHUB_REPO']}")
    tr = docker("inspect", "-f", '{{(index .NetworkSettings.Networks "dokploy-network").IPAddress}}', "dokploy-traefik", check=False).strip()
    c["_TRAEFIK"] = tr or None
    ok(f"traefik on dokploy-network: {tr or 'not found (trustedProxies left as is)'}")

def creds_by_name(n8n):
    return {x["name"]: x["id"] for x in n8n.all("/credentials")}

def upsert_credential(n8n, name, ctype, data, existing):
    if name in existing:
        return existing[name], False
    d = n8n.call("POST", "/credentials", {"name": name, "type": ctype, "data": data})
    existing[name] = d["id"]
    return d["id"], True

def remap_workflow(w, cred_ids, table_ids, replacements):
    w = json.loads(json.dumps(w))
    for n in w["nodes"]:
        n["id"] = str(uuid.uuid4())
        if "webhookId" in n:
            n["webhookId"] = str(uuid.uuid4())
        for k, v in (n.get("credentials") or {}).items():
            if v.get("name") in cred_ids:
                v["id"] = cred_ids[v["name"]]
        dt = (n.get("parameters") or {}).get("dataTableId")
        if isinstance(dt, dict) and dt.get("cachedResultName") in table_ids:
            dt["value"] = table_ids[dt["cachedResultName"]]
    s = json.dumps(w, ensure_ascii=False)
    for a, b in replacements:
        s = s.replace(a, b)
    return json.loads(s)

def put_or_create(n8n, w, existing_by_name, activate=True):
    body = {"name": w["name"], "nodes": w["nodes"], "connections": w["connections"], "settings": {"executionOrder": "v1"}}
    if w["name"] in existing_by_name:
        wid = existing_by_name[w["name"]]
        # keep what the workflow has stored (last run, the coder's request queue…) across the update
        old = n8n.call("GET", f"/workflows/{wid}")
        if old.get("staticData"):
            st, d = http("PUT", f"{n8n.url}/workflows/{wid}", n8n.h, dict(body, staticData=old["staticData"]))
            if st >= 400:
                n8n.call("PUT", f"/workflows/{wid}", body)
        else:
            n8n.call("PUT", f"/workflows/{wid}", body)
        verb = "updated"
    else:
        wid = n8n.call("POST", "/workflows", body)["id"]
        verb = "created"
    if activate:
        n8n.call("POST", f"/workflows/{wid}/activate")
    return wid, verb

def step_base(c):
    """Copy the base DASH system (workflows, data tables, config rows) from another deployment's n8n."""
    say("2. Base DASH system (from " + c.get("SOURCE_N8N_URL", "?") + ")")
    if not c.get("SOURCE_N8N_URL") or not c.get("SOURCE_N8N_API_KEY"):
        die("--with-base needs SOURCE_N8N_URL (config.env) and SOURCE_N8N_API_KEY (secrets.env)")
    src, dst = N8n(c["SOURCE_N8N_URL"], c["SOURCE_N8N_API_KEY"]), c["_N8N"]
    src_host = re.sub(r"^https?://n8n\.", "", c["SOURCE_N8N_URL"].rstrip("/"))
    if c.get("_DRY"):
        return base_plan(c, src, dst, src_host)
    # data tables: create the missing ones with the same columns
    s_tables, d_tables = src.all("/data-tables"), {t["name"]: t["id"] for t in dst.all("/data-tables")}
    made = 0
    for t in s_tables:
        if t["name"] not in d_tables:
            cols = [{"name": col["name"], "type": col["type"]} for col in t.get("columns", [])]
            d_tables[t["name"]] = dst.call("POST", "/data-tables", {"name": t["name"], "columns": cols})["id"]
            made += 1
    ok(f"data tables: {len(s_tables)} on the source, {made} created")
    table_map = {t["id"]: d_tables[t["name"]] for t in s_tables}
    have = base_credentials(c, dst)
    # workflows: pass 1 create/update, pass 2 rewrite workflow-id references, then activate
    s_wfs = [w for w in src.all("/workflows") if w.get("active") and w["name"].startswith("DASH · ") and w["name"] not in AGENT_WORKFLOWS]
    full = [src.call("GET", f"/workflows/{w['id']}") for w in s_wfs]
    install_base_workflows(c, dst, full, have, d_tables, [(src_host, c["DOMAIN"])] + list(table_map.items()))
    # config rows, only into empty tables (the client may already have their own)
    def rows(cli, tid):
        return cli.call("GET", f"/data-tables/{tid}/rows?limit=200").get("data", [])
    s_ids = {t["name"]: t["id"] for t in s_tables}
    for name in ("dash_settings", "dash_survey", "dash_team", "dash_focus_map", "dash_rules_learned"):
        if name not in s_ids or rows(dst, d_tables[name]):
            continue
        data = []
        for r in rows(src, s_ids[name]):
            x = {k: v for k, v in r.items() if k not in ("id", "createdAt", "updatedAt")}
            if name == "dash_team":
                x["twenty_member_id"] = None
            if name == "dash_settings" and x.get("key") == "main":
                v = json.loads(x["value_json"])
                v.setdefault("integrations", {})["twentyUrl"] = c["TWENTY_URL"]
                v["timezone"] = c["TIMEZONE"]
                x["value_json"] = json.dumps(v)
            data.append(x)
        if data:
            dst.call("POST", f"/data-tables/{d_tables[name]}/rows", {"data": data, "returnType": "count"})
            ok(f"{name}: {len(data)} rows copied")

def base_credentials(c, dst):
    """The credentials the base workflows need that we can make ourselves; the OAuth ones the client connects."""
    have = creds_by_name(dst)
    creatable = {
        "Dashboard API Key": ("httpHeaderAuth", {"name": "X-Dashboard-Key", "value": c["_DASH_KEY"]}),
        "Dashboard LiteLLM": ("httpBearerAuth", {"token": c["LITELLM_KEY"]}),
        "Dashboard LiteLLM spend (read)": ("httpBearerAuth", {"token": c["LITELLM_KEY"]}),
        "Dashboard n8n API": ("httpHeaderAuth", {"name": "X-N8N-API-KEY", "value": c["N8N_API_KEY"]}),
    }
    if c.get("TWENTY_API_KEY"):
        creatable["Dashboard Twenty"] = ("httpBearerAuth", {"token": c["TWENTY_API_KEY"]})
    for name, (ctype, data) in creatable.items():
        _, created = upsert_credential(dst, name, ctype, data, have)
        ok(f"credential {name}: {'created' if created else 'already there'}")
    for name in ("Dashboard Twenty", "Gmail account", "Google Calendar account"):
        if name not in have:
            warn(f"credential '{name}' is missing: create it in n8n (same name), then re-run with --with-base")
    if "Telegram bot" not in have:
        warn("credential 'Telegram bot' (Telegram API) is missing: create it in n8n with any bot token, the "
             "client swaps it in Settings → Telegram (see PLAYBOOK, Telegram), then re-run with --with-base")
    if "Microsoft Outlook account" not in have:
        warn("credential 'Microsoft Outlook account' is missing: create it in n8n even if the client has no "
             "Outlook (it can stay unconnected; see PLAYBOOK, Outlook), then re-run with --with-base")
    return have

def install_base_workflows(c, dst, workflows, have, d_tables, repl):
    """Create or update the base workflows on the target: pass 1 creates them (inactive), pass 2 rewrites
    references between them to the new ids, then they are activated."""
    d_by_name = {w["name"]: w["id"] for w in dst.all("/workflows")}
    wf_map, out = {}, {}
    for full in workflows:
        mw = remap_workflow(full, have, d_tables, repl)
        wid, _ = put_or_create(dst, mw, d_by_name, activate=False)
        if full.get("id"):
            wf_map[full["id"]] = wid
        out[wid] = mw
        d_by_name[full["name"]] = wid
    for wid, mw in out.items():
        s = json.dumps(mw, ensure_ascii=False)
        for old, new in wf_map.items():
            s = s.replace(old, new)
        mw = json.loads(s)
        dst.call("PUT", f"/workflows/{wid}", {"name": mw["name"], "nodes": mw["nodes"], "connections": mw["connections"], "settings": {"executionOrder": "v1"}})
    failed = []
    for wid, mw in out.items():
        st, _ = http("POST", f"{dst.url}/workflows/{wid}/activate", dst.h)
        if st != 200:
            failed.append(mw["name"])
    ok(f"workflows: {len(out)} installed and activated" + (f" — could not activate: {failed} (usually a missing credential)" if failed else ""))

def step_base_golden(c):
    """The base DASH system from the golden export in the repo (ops/replicate/golden): the workflows, the
    data tables (empty) and a neutral settings row. No other server is touched and no one's data travels."""
    say("2. Base DASH system (from the golden export in the repo)")
    if not os.path.exists(os.path.join(GOLDEN, "n8n", "tables.json")):
        die(f"no golden export at {GOLDEN}: pull the repo, or make one with ops/replicate/tools/export_golden.py")
    dst = c["_N8N"]
    src = json.load(open(os.path.join(GOLDEN, "source.json"), encoding="utf-8"))
    tables = json.load(open(os.path.join(GOLDEN, "n8n", "tables.json"), encoding="utf-8"))
    d_tables = {t["name"]: t["id"] for t in dst.all("/data-tables")}
    if c.get("_DRY"):
        wfs = sorted(os.listdir(os.path.join(GOLDEN, "n8n", "workflows")))
        ok(f"golden from n8n {src.get('n8nVersion')} ({src.get('exportedAt')}): {len(wfs)} workflows, {len(tables)} tables")
        ok(f"would create {len([t for t in tables if t['name'] not in d_tables])} tables; "
           f"{len([w for w in wfs])} workflows would be created or updated")
        return
    made = 0
    for t in tables:
        if t["name"] not in d_tables:
            d_tables[t["name"]] = dst.call("POST", "/data-tables", {"name": t["name"], "columns": t["columns"]})["id"]
            made += 1
    ok(f"data tables: {len(tables)} in the golden export, {made} created")
    table_map = {t["sourceId"]: d_tables[t["name"]] for t in tables}
    have = base_credentials(c, dst)
    workflows = []
    for f in sorted(os.listdir(os.path.join(GOLDEN, "n8n", "workflows"))):
        text = open(os.path.join(GOLDEN, "n8n", "workflows", f), encoding="utf-8").read()
        workflows.append(json.loads(text.replace("{{DOMAIN}}", c["DOMAIN"])))
    install_base_workflows(c, dst, workflows, have, d_tables, list(table_map.items()))
    seed = json.load(open(os.path.join(GOLDEN, "n8n", "seed.json"), encoding="utf-8"))
    for name, rows in seed.items():
        tid = d_tables.get(name)
        if not tid or dst.call("GET", f"/data-tables/{tid}/rows?limit=1").get("data"):
            continue
        data = json.loads(json.dumps(rows).replace("{{DOMAIN}}", c["DOMAIN"]).replace("{{TIMEZONE}}", c["TIMEZONE"]))
        dst.call("POST", f"/data-tables/{tid}/rows", {"data": data, "returnType": "count"})
        ok(f"{name}: {len(data)} starting row(s)")

def base_plan(c, src, dst, src_host):
    """--with-base --dry-run: what would be copied, and whether the remapping leaves anything behind. Writes nothing."""
    s_tables, d_tables = src.all("/data-tables"), {t["name"]: t["id"] for t in dst.all("/data-tables")}
    new_tables = [t["name"] for t in s_tables if t["name"] not in d_tables]
    ok(f"data tables: {len(s_tables)} on the source; would create {len(new_tables)}: {new_tables[:8]}")
    have = creds_by_name(dst)
    s_wfs = [w for w in src.all("/workflows") if w.get("active") and w["name"].startswith("DASH · ") and w["name"] not in AGENT_WORKFLOWS]
    d_by_name = {w["name"]: w["id"] for w in dst.all("/workflows")}
    upd = [w["name"] for w in s_wfs if w["name"] in d_by_name]
    ok(f"workflows: {len(s_wfs)} to copy — {len(upd)} would update, {len(s_wfs) - len(upd)} would be created")
    # validate the remapping on the real JSON (tables mapped to a placeholder where the target lacks them)
    table_map = {t["id"]: d_tables.get(t["name"], "NEWTABLE_" + t["name"]) for t in s_tables}
    src_ids = {w["id"] for w in src.all("/workflows")}
    copied_ids = {w["id"] for w in s_wfs}
    problems, missing_creds = [], set()
    for w in s_wfs:
        full = src.call("GET", f"/workflows/{w['id']}")
        for n in full["nodes"]:
            for v in (n.get("credentials") or {}).values():
                if v.get("name") not in have:
                    missing_creds.add(v.get("name"))
        mw = remap_workflow(full, have, {**d_tables, **{t["name"]: table_map[t["id"]] for t in s_tables}}, [(src_host, c["DOMAIN"])] + list(table_map.items()))
        txt = json.dumps(mw, ensure_ascii=False)
        if src_host in txt:
            problems.append(f"{w['name']}: still mentions {src_host}")
        for old in table_map:
            if old in txt:
                problems.append(f"{w['name']}: still has source table id {old}")
        for wid in src_ids - copied_ids:
            if wid in txt:
                problems.append(f"{w['name']}: refers to source workflow {wid}, which is not copied")
    (ok if not missing_creds else warn)(f"credentials the workflows use that the target lacks: {sorted(missing_creds) or 'none'}"
                                        + (" (the installer creates the Dashboard ones; Gmail/Calendar/Twenty you add)" if missing_creds else ""))
    if problems:
        for p in problems[:12]:
            warn(p)
        warn(f"{len(problems)} remapping problem(s): fix them before a real --with-base run")
    else:
        ok("remapping check: no source hostnames, table ids or uncopied workflow ids would remain")

def step_agent_workflows(c):
    say("3. n8n: the agent's workflows")
    n8n = c["_N8N"]
    have = creds_by_name(n8n)
    _, created = upsert_credential(n8n, "OpenClaw gateway", "httpHeaderAuth", {"name": "Authorization", "value": "Bearer " + c["_GW_TOKEN"]}, have)
    ok(f"credential OpenClaw gateway: {'created' if created else 'already there'}")
    tables = {t["name"]: t["id"] for t in n8n.all("/data-tables")}
    by_name = {w["name"]: w["id"] for w in n8n.all("/workflows")}
    marker, prefix = c["BLOCK_MARKER"], c["BLOCK_PREFIX"]
    repl = [("workshop-openclaw-nlmydf-openclaw-1", c["_OC"]), ("n8n.example.com", c["N8N_URL"].split("//")[-1]),
            # Agent blocks asks the Outlook util for meetings (a missing util just reads as "not connected")
            ("{{UTIL_OUTLOOK_ID}}", by_name.get("DASH · util · outlook", ""))]
    if "DASH · util · outlook" not in by_name:
        warn("DASH · util · outlook is not installed (run --with-base): the P1 blocks only avoid Google meetings")
    if marker != "1":
        repl += [("agentBlock==='1'", f"agentBlock==='{marker}'"), ("agentBlock:'1'", f"agentBlock:'{marker}'"),
                 ("const MARK='1';", f"const MARK='{marker}';"),
                 ("'🧭 P1 · '", "'" + prefix + " '"), ("Placed by Alex\\\\'s EA", f"Placed by {c['OWNER_NAME']}\\\\'s EA")]
    for name, f in AGENT_WORKFLOWS.items():
        w = json.load(open(os.path.join(OPS, "n8n", f), encoding="utf-8"))
        missing = [v["name"] for n in w["nodes"] for v in (n.get("credentials") or {}).values() if v["name"] not in have]
        if missing:
            die(f"{name} needs n8n credentials that don't exist yet: {sorted(set(missing))}")
        mw = remap_workflow(w, have, tables, repl)
        wid, verb = put_or_create(n8n, mw, by_name)
        ok(f"{name}: {verb} and active ({wid})")
    st, d = dash(c, "priorities/list")
    ok("dash/priorities/list answers") if st == 200 and (d or {}).get("ok") else die(f"priorities/list → {st} {str(d)[:200]}")

def step_twenty(c):
    say("4. Twenty: the five agent fields")
    n8n = c["_N8N"]
    tasks_wf = next((w for w in n8n.all("/workflows") if w["name"] == "DASH · Tasks"), None) or die("DASH · Tasks not found (base system missing?)")
    full = n8n.call("GET", f"/workflows/{tasks_wf['id']}")
    N = {n["name"]: n for n in full["nodes"]}
    dash_cred = N["WH tasks/list"]["credentials"]["httpHeaderAuth"]
    tw_cred = N["Fetch Twenty Tasks"]["credentials"]["httpBearerAuth"]
    path = "tmp-install-" + uuid.uuid4().hex[:10]
    T = c["TWENTY_URL"]
    def http_node(name, pos, method, url, body_expr=None):
        p = {"method": method, "url": url, "authentication": "genericCredentialType", "genericAuthType": "httpBearerAuth", "options": {}}
        if body_expr:
            p.update({"sendBody": True, "specifyBody": "json", "jsonBody": body_expr})
        return {"id": str(uuid.uuid4()), "name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
                "parameters": p, "credentials": {"httpBearerAuth": tw_cred}, "onError": "continueRegularOutput"}
    code = lambda name, pos, js: {"id": str(uuid.uuid4()), "name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos, "parameters": {"jsCode": js}}
    nodes = [
        {"id": str(uuid.uuid4()), "name": "WH", "type": "n8n-nodes-base.webhook", "typeVersion": 2.1, "position": [0, 0], "webhookId": str(uuid.uuid4()),
         "parameters": {"httpMethod": "POST", "path": path, "authentication": "headerAuth", "responseMode": "lastNode", "options": {}}, "credentials": {"httpHeaderAuth": dash_cred}},
        http_node("Objects", [220, 0], "GET", T + "/rest/metadata/objects?limit=200"),
        code("Build", [440, 0], "const d=$input.first().json; const list=Array.isArray(d.data)?d.data:((d.data||{}).objects||[]);\n"
             "const task=list.find(o=>o.nameSingular==='task'); if(!task) return [{json:{error:'no task object: '+JSON.stringify(d).slice(0,200)}}];\n"
             "const have=new Set((task.fields||[]).map(f=>f.name));\n"
             f"const F={json.dumps(TWENTY_FIELDS)};\n"
             "const todo=F.filter(f=>!have.has(f.name)).map(f=>({json:Object.assign({},f,{objectMetadataId:task.id})}));\n"
             "return todo.length?todo:[{json:{skip:true}}];"),
        http_node("Create", [660, 0], "POST", T + "/rest/metadata/fields", "={{ $json.skip ? '{}' : JSON.stringify($json) }}"),
        code("Done", [880, 0], "const b=$('Build').all().map(i=>i.json); const r=$input.all().map(i=>i.json);\n"
             "return [{json:{results:b.map((x,i)=>x.skip?{field:'(all five already present)',ok:true,error:null}:({field:x.name||x.error,ok:!(r[i]&&r[i].error)&&!x.error,error:(r[i]&&r[i].error)?String(r[i].error.message||r[i].error).slice(0,160):(x.error||null)}))}}];"),
    ]
    conn = {"WH": {"main": [[{"node": "Objects", "type": "main", "index": 0}]]}, "Objects": {"main": [[{"node": "Build", "type": "main", "index": 0}]]},
            "Build": {"main": [[{"node": "Create", "type": "main", "index": 0}]]}, "Create": {"main": [[{"node": "Done", "type": "main", "index": 0}]]}}
    wid = n8n.call("POST", "/workflows", {"name": "TMP · install twenty fields", "nodes": nodes, "connections": conn, "settings": {"executionOrder": "v1"}})["id"]
    try:
        n8n.call("POST", f"/workflows/{wid}/activate")
        time.sleep(2)
        st, d = http("POST", f"{c['N8N_URL']}/webhook/{path}", {"X-Dashboard-Key": c["_DASH_KEY"]}, {}, 120)
        res = (d or {}).get("results") or []
        if st != 200 or not res:
            die(f"twenty fields: {st} {str(d)[:200]}")
        for r in res:
            (ok if r["ok"] else warn)(f"{r['field']}: {'ok' if r['ok'] else r['error']}")
        if not all(r["ok"] for r in res):
            die("some Twenty fields failed (is the 'Dashboard Twenty' credential an admin API key?)")
    finally:
        http("DELETE", f"{n8n.url}/workflows/{wid}", n8n.h)

def render(text, c):
    # the profiles first: they may themselves mention the owner
    for k, v in (("{{PROFILE}}", c.get("_PROFILE", "")), ("{{ASSISTANT_PROFILE}}", c.get("_ASSISTANT_PROFILE", "")),
                 ("{{OWNER}}", c["OWNER_NAME"]), ("{{CONTAINER}}", c.get("_OC", "")),
                 ("{{TIMEZONE}}", c["TIMEZONE"]), ("{{WORK_START}}", c["WORK_START"]),
                 ("{{WORK_END}}", c["WORK_END"]), ("{{FOCUS_MINUTES}}", str(c["FOCUS_MINUTES"]))):
        text = text.replace(k, v)
    return text

def step_profile(c):
    """The client's survey into the engine (team, then survey: delegates are checked against the team)
    and the dashboard settings (time zone, quiet hours, summary windows)."""
    say("4b. Client profile (from the survey)")
    d = c["PROFILE_DIR"]
    settings = json.load(open(os.path.join(d, "survey-settings.json"), encoding="utf-8"))
    base = {"tz": settings["tenant"]["timezone"], "focus": "everything"}
    team_file = os.path.join(d, "team.json")
    members = json.load(open(team_file, encoding="utf-8")).get("members", []) if os.path.exists(team_file) else []
    if members:
        st, r = dash(c, "team/set", dict(base, members=members))
        if st != 200 or not (r or {}).get("ok"):
            die(f"team/set → {st}: {str(r)[:200]}")
        ok(f"team: {len(members)} people")
    else:
        warn("no team.json: the delegates must already be in the engine's team list")
    st, r = dash(c, "survey/import", dict(base, settings=settings))
    if st != 200 or not (r or {}).get("ok"):
        die(f"survey/import → {st}: {str(r)[:300]}")
    data = r.get("data") or {}
    ok(f"survey loaded, version {data.get('version')}")
    for w in data.get("warnings") or []:
        warn(f"engine: {w}")
    patch = json.load(open(os.path.join(d, "dashboard-settings.json"), encoding="utf-8"))
    st, r = dash(c, "settings/update", {"patch": patch})
    if st != 200 or not (r or {}).get("ok"):
        die(f"settings/update → {st}: {str(r)[:200]}")
    ok(f"dashboard settings: time zone {patch['timezone']}, quiet {patch['quietHours']['start']}–{patch['quietHours']['end']}, "
       f"summaries {', '.join(w.split('-')[0] for w in patch['schedules']['needsYou']['windows'])}")

def step_openclaw(c):
    say("5. OpenClaw: config, three agents, rules and scripts")
    V, OC = c["_VOL"], c["_OC"]
    ts = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    os.makedirs(os.path.expanduser("~/backups"), exist_ok=True)
    run(["sudo", "-n", "tar", "czf", os.path.expanduser(f"~/backups/openclaw-data-{ts}.tgz"), "-C", V, "openclaw.json", "workspace"], check=False)
    ok(f"backup: ~/backups/openclaw-data-{ts}.tgz")
    docker("network", "connect", "dokploy-network", OC, check=False)
    cfg = json.loads(read_root(f"{V}/openclaw.json") or "{}")
    M = c["MODEL"]
    cfg.setdefault("plugins", {}).setdefault("entries", {}).setdefault("litellm", {})["enabled"] = True
    cfg.setdefault("models", {})["mode"] = "merge"
    cfg["models"].setdefault("providers", {})["litellm"] = {
        "baseUrl": c["LITELLM_URL"], "api": "openai-completions", "apiKey": c["LITELLM_KEY"],
        "models": [{"id": M, "name": M, "reasoning": False, "input": ["text"], "contextWindow": 200000, "maxTokens": 32000}]}
    ag = cfg.setdefault("agents", {})
    de = ag.setdefault("defaults", {})
    de["model"] = {"primary": "litellm/" + M, "fallbacks": []}
    de["models"] = {"litellm/" + M: {"alias": "EA model"}}
    de["heartbeat"] = {"every": "0m"}
    pol = {"allow": ["litellm/" + M]}
    en = ag.setdefault("entries", {})
    en.setdefault("main", {}).update({"workspace": "/home/node/.openclaw/workspace", "modelPolicy": pol})
    en["assistant"] = {"name": f"{c['OWNER_NAME']}'s EA (dashboard chat)", "workspace": "/home/node/.openclaw/workspace-assistant",
                       "model": {"primary": "litellm/" + M, "fallbacks": []}, "modelPolicy": pol, "skills": [], "tools": {"deny": ["*"]}}
    en["coder"] = {"name": f"{c['OWNER_NAME']}'s EA (coder)", "workspace": "/home/node/.openclaw/workspace-coder",
                   "model": {"primary": "litellm/" + M, "fallbacks": []}, "modelPolicy": pol, "skills": [],
                   "tools": {"deny": ["browser", "canvas", "nodes", "cron", "gateway", "sessions_send", "sessions_spawn", "message", "whatsapp", "telegram", "slack", "discord"]}}
    gw = cfg.setdefault("gateway", {})
    if c.get("_TRAEFIK"):
        gw["trustedProxies"] = [c["_TRAEFIK"]]
    gw.setdefault("http", {}).setdefault("endpoints", {})["chatCompletions"] = {"enabled": True}
    # skills from the repo's skills/ folder (skills-sync.sh keeps the clone fresh); watched, no restart
    load = cfg.setdefault("skills", {}).setdefault("load", {})
    load["extraDirs"] = sorted(set(load.get("extraDirs", [])) | {"/home/node/.openclaw/skills-src/skills"})
    load["watch"] = True
    write_root(f"{V}/openclaw.json", json.dumps(cfg, indent=2))
    # the dashboard-mcp skill reads the dashboard's MCP endpoint with its key, kept out of the repo
    mcp_key = container_env(c["_DASH_C"], "MCP_API_KEY")
    if mcp_key and len(mcp_key) >= 32:
        write_root(f"{V}/mcp.env", f"DASH_MCP_URL=https://dashboard.{c['DOMAIN']}/api/mcp\nDASH_MCP_KEY={mcp_key}\n")
        ok("mcp.env: the dashboard-mcp skill can read the dashboard")
    else:
        warn("the dashboard has no MCP_API_KEY (32+ chars): set it in Dokploy → Dashboard → Environment and re-run, "
             "or the dashboard-mcp skill stays unconfigured")
    ok(f"openclaw.json: model {M}, agents main/assistant/coder, chat endpoint on, heartbeat off")
    tpl = lambda f: render(open(os.path.join(TEMPLATES, f), encoding="utf-8").read(), c)
    rules = render(open(c["RULES_FILE"], encoding="utf-8").read(), c) if c.get("RULES_FILE") else tpl("PRIORITIES.md")
    W, WA, WC = f"{V}/workspace", f"{V}/workspace-assistant", f"{V}/workspace-coder"
    identity = lambda title, emoji: f"# IDENTITY.md\n\n- **Name:** {title}\n- **Emoji:** {emoji}\n"
    write_root(f"{W}/PRIORITIES.md", rules)
    write_root(f"{W}/IDENTITY.md", identity(f"{c['OWNER_NAME']}'s EA", "🧭") + "\nMy main job: keep every open task in the right priority (P1-P4) and order. See `PRIORITIES.md`.\n")
    write_root(f"{W}/scripts/prio.mjs", open(os.path.join(OPS, "openclaw", "prio.mjs"), encoding="utf-8").read(), mode="700")
    agents_md = read_root(f"{W}/AGENTS.md")
    if "Prioritisation passes" not in agents_md:
        write_root(f"{W}/AGENTS.md", (agents_md or "# AGENTS.md\n") + tpl("main-AGENTS-section.md"))
    if read_root(f"{W}/BOOTSTRAP.md"):
        run(["sudo", "-n", "mv", f"{W}/BOOTSTRAP.md", f"{W}/BOOTSTRAP.done.md"], check=False)
    write_root(f"{WA}/AGENTS.md", tpl("assistant-AGENTS.md"))
    write_root(f"{WA}/PRIORITIES.md", rules)
    write_root(f"{WA}/IDENTITY.md", identity(f"{c['OWNER_NAME']}'s EA", "🧭"))
    write_root(f"{WC}/AGENTS.md", tpl("coder-AGENTS.md"))
    write_root(f"{WC}/IDENTITY.md", identity(f"{c['OWNER_NAME']}'s EA (coder)", "🛠️"))
    write_root(f"{WC}/scripts/coder.mjs", open(os.path.join(OPS, "openclaw", "coder.mjs"), encoding="utf-8").read(), mode="700")
    prio_env = "\n".join([f"DASH_BASE={c['DASH_BASE']}", f"DASH_KEY={c['_DASH_KEY']}", f"OWNER_NAME={c['OWNER_NAME']}", f"PRIO_TZ={c['TIMEZONE']}",
                          f"WORK_START={c['WORK_START']}", f"WORK_END={c['WORK_END']}", f"FOCUS_MINUTES={c['FOCUS_MINUTES']}",
                          f"BLOCK_PREFIX={c['BLOCK_PREFIX']}", f"MODEL_LABEL={c['MODEL_LABEL']}"]) + "\n"
    write_root(f"{V}/prio.env", prio_env)
    if c["ENABLE_CODER"] == "1":
        write_root(f"{V}/coder.env", f"GITHUB_TOKEN={c['GITHUB_TOKEN']}\nGITHUB_REPO={c['GITHUB_REPO']}\n"
                                      f"BASE_BRANCH={c['BASE_BRANCH']}\nAUTO_MERGE={c['AUTO_MERGE']}\n")
    ok("workspaces, rules, scripts, prio.env" + (" and coder.env" if c["ENABLE_CODER"] == "1" else ""))
    docker("restart", OC)
    for _ in range(40):
        if docker("inspect", "-f", "{{.State.Health.Status}}", OC, check=False).strip() == "healthy":
            break
        time.sleep(5)
    else:
        die("openclaw did not become healthy after the restart (see: docker logs " + OC + ")")
    docker("network", "connect", "dokploy-network", OC, check=False)
    ok("openclaw restarted and healthy")
    if c["ENABLE_CODER"] == "1":
        repo = c["GITHUB_REPO"]
        script = ("set -e\n"
                  "git config --global credential.helper '!f() { echo username=x-access-token; echo password=$(sed -n s/^GITHUB_TOKEN=//p /home/node/.openclaw/coder.env); }; f'\n"
                  f"git config --global user.name \"{c['OWNER_NAME']} EA (OpenClaw)\"\n"
                  "git config --global user.email openclaw-ea@users.noreply.github.com\n"
                  "cd /home/node/.openclaw/workspace-coder\n"
                  f"[ -d repo/.git ] || git clone -q https://github.com/{repo}.git repo\n"
                  f"git -C repo fetch -q origin && git -C repo log --oneline -1 origin/{c['BASE_BRANCH']}\n")
        out = docker("exec", "-i", OC, "sh", input=script)
        ok("coder repo ready: " + out.strip())
    for s in (f"{W}/scripts/prio.mjs", f"{WC}/scripts/coder.mjs"):
        docker("exec", OC, "node", "--check", s.replace(V, "/home/node/.openclaw"))
    ok("scripts pass node --check")

def step_watchers(c):
    say("6. Watchers (host cron)")
    d = c["PRIO_DIR"]
    os.makedirs(d, exist_ok=True)
    names = ["prio-watch.sh"] + (["coder-watch.sh"] if c["ENABLE_CODER"] == "1" else [])
    for f in names:
        p = os.path.join(d, f)
        open(p, "w", encoding="utf-8", newline="\n").write(render(open(os.path.join(TEMPLATES, f), encoding="utf-8").read(), c))
        os.chmod(p, 0o700)
        run(["bash", "-n", p])
    # the agents' skills, synced from the repo's skills/ folder (needs the coder's GitHub token for git)
    skills = c["ENABLE_CODER"] == "1" and c.get("SKILLS", "1") == "1"
    if skills:
        p = os.path.join(d, "skills-sync.sh")
        open(p, "w", encoding="utf-8", newline="\n").write(open(os.path.join(OPS, "skills-sync.sh"), encoding="utf-8").read())
        os.chmod(p, 0o755)
        run(["bash", "-n", p])
        names.append("skills-sync.sh")
    cur = run(["crontab", "-l"], check=False)
    keep = [l for l in cur.splitlines() if not any(n in l for n in ("prio-watch.sh", "coder-watch.sh", "skills-sync.sh"))]
    keep.append(f"*/5 * * * * {d}/prio-watch.sh")
    if c["ENABLE_CODER"] == "1":
        keep.append(f"* * * * * {d}/coder-watch.sh")
    if skills:
        keep.append(f"*/5 * * * * OPENCLAW_CONTAINER={c['_OC']} SKILLS_BRANCH={c['BASE_BRANCH']} {d}/skills-sync.sh")
    run(["crontab", "-"], input="\n".join(keep) + "\n")
    if skills:
        run(["env", f"OPENCLAW_CONTAINER={c['_OC']}", f"SKILLS_BRANCH={c['BASE_BRANCH']}", os.path.join(d, "skills-sync.sh")], check=False)
    ok("cron: " + ", ".join(names))

def step_verify(c, run_pass=True):
    say("7. Verify")
    st, d = dash(c, "priorities/list")
    ok(f"priorities/list: {((d or {}).get('data') or {}).get('counts')}") if st == 200 else die(f"priorities/list → {st}")
    st, d = dash(c, "assistant/ask", {"sessionId": "install-check", "message": "In one sentence, what can you help me with?"}, 180)
    reply = ((d or {}).get("data") or {}).get("reply")
    ok(f"chat answers: {reply[:120]}") if st == 200 and reply else die(f"assistant/ask → {st} {str(d)[:200]}")
    from datetime import datetime
    from zoneinfo import ZoneInfo
    today = datetime.now(ZoneInfo(c["TIMEZONE"])).strftime("%Y-%m-%d")  # the owner's date, not the server's
    st, d = dash(c, "blocks/sync", {"date": today, "list": True, "tz": c["TIMEZONE"]})
    ok("calendar blocks endpoint answers") if st == 200 and (d or {}).get("ok") else warn(f"blocks/sync → {st} {str(d)[:160]} (is the Google Calendar credential connected?)")
    # OpenClaw keeps its own store of provider keys and rotates through them; an old, blocked LiteLLM key
    # left there gives intermittent 401s (Alex and Dana, 16 Oct 2026). Only the current key may remain.
    profiles = [l.split()[1] for l in docker("exec", c["_OC"], "node", "dist/index.js", "models", "auth", "list", "--agent", "main", check=False).splitlines()
                if l.startswith("- litellm:")]
    if len(profiles) > 1:
        warn(f"OpenClaw has {len(profiles)} LiteLLM key profiles {profiles}: remove the stale ones with "
             f"docker exec {c['_OC']} node dist/index.js models auth logout <profileId> --agent main --yes, then restart it")
    else:
        ok(f"OpenClaw key profiles: {profiles or 'from openclaw.json'}")
    if run_pass:
        say("  … running one prioritisation pass (about a minute)")
        dash(c, "priorities/replan", {"by": "installer"})  # so the watcher runs a pass even if nothing changed
        out = run([os.path.join(c["PRIO_DIR"], "prio-watch.sh")], check=False)
        log = run(["tail", "-n", "4", os.path.join(c["PRIO_DIR"], "watch.log")], check=False)
        ok("watch.log:\n    " + "\n    ".join(l[:220] for l in log.splitlines()))
    say("\nDone. Open the dashboard: Today → Priority 1 today, Tasks → P1–P4, the chat (Ask your EA).")

def main():
    ap = argparse.ArgumentParser(description="Install the OpenClaw prioritisation agent on this server")
    ap.add_argument("--check", action="store_true", help="preflight only")
    ap.add_argument("--with-base", action="store_true", help="also install the base DASH system: from the golden export in the repo, or from SOURCE_N8N_URL when set")
    ap.add_argument("--skip", default="", help="comma-separated steps to skip: agent,twenty,profile,openclaw,watchers,verify")
    ap.add_argument("--no-pass", action="store_true", help="verify without running a prioritisation pass")
    ap.add_argument("--dry-run", action="store_true", help="with --with-base: show the plan and check the remapping, write nothing")
    a = ap.parse_args()
    skip = set(filter(None, a.skip.split(",")))
    try:
        if os.geteuid() == 0:
            die("run this as the normal server user (e.g. ubuntu) with passwordless sudo, not as root: the cron jobs belong to that user")
        c = config()
        say(f"Personal OS installer · owner {c['OWNER_NAME']} · {c['DOMAIN']} · model {c['MODEL']}\n")
        preflight(c)
        if a.check:
            say("\nPreflight passed. Run without --check to install.")
            return 0
        if a.with_base:
            c["_DRY"] = a.dry_run
            step_base(c) if c.get("SOURCE_N8N_URL") else step_base_golden(c)
            if a.dry_run:
                say("\nDry run: nothing was written.")
                return 0
        if "agent" not in skip: step_agent_workflows(c)
        if "twenty" not in skip: step_twenty(c)
        if "profile" not in skip:
            if c.get("PROFILE_DIR"):
                step_profile(c)
            else:
                warn("no PROFILE_DIR: the agent's rules use the neutral sample profile (Jane Doe). "
                     "Make the client's with  pnpm survey:import <survey.csv> --agent-out <dir>  and set PROFILE_DIR")
        if "openclaw" not in skip: step_openclaw(c)
        if "watchers" not in skip: step_watchers(c)
        if "verify" not in skip: step_verify(c, run_pass=not a.no_pass)
        return 0
    except Stop as e:
        say(f"\n✗ Stopped: {e}")
        return 1

if __name__ == "__main__":
    sys.exit(main())
