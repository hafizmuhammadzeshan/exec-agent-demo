#!/usr/bin/env python3
"""Print the Environment block for every Dokploy service of a new client, with fresh random secrets.

    python3 ops/replicate/tools/gen_env.py --domain client.example.com --owner "Sara" --branch sara > sara.env.txt

Paste each section into Dokploy → the service → Environment. Keep the output file private (it holds
every secret of the new server) and delete it once the services are saved; Dokploy keeps the values.
Versions are the ones Alex's and Dana's servers run (Oct 2026).
"""
import argparse, json, os, secrets, string

HERE = os.path.dirname(os.path.abspath(__file__))
SERVICES = os.path.join(os.path.dirname(HERE), "services")


def pw(n=24):
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(n))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--domain", required=True, help="the client's base domain, e.g. client.example.com")
    ap.add_argument("--owner", required=True, help="the name the dashboard shows, e.g. Sara")
    ap.add_argument("--branch", default="main", help="the dashboard's git branch (one per client: its own name)")
    ap.add_argument("--whatsapp", action="store_true", help="include WAHA")
    a = ap.parse_args()
    d = a.domain
    dash_key, waha_key, mcp_key = secrets.token_hex(24), secrets.token_hex(24), secrets.token_hex(32)
    values = {
        "n8n": {
            "N8N_HOST": f"n8n.{d}", "N8N_PORT": "5678", "N8N_PROTOCOL": "https", "N8N_SECURE_COOKIE": "true",
            "N8N_ENCRYPTION_KEY": secrets.token_hex(24), "N8N_DB_PASSWORD": pw(),
        },
        "twenty": {
            "TWENTY_VERSION": "v2.44.0", "TWENTY_SERVER_URL": f"https://twenty.{d}",
            "TWENTY_ENCRYPTION_KEY": secrets.token_hex(32), "TWENTY_APP_SECRET": secrets.token_hex(32),
            "TWENTY_DB_PASSWORD": pw(),
        },
        "litellm": {
            "LITELLM_VERSION": "main-stable", "LITELLM_UI_USERNAME": "admin", "LITELLM_UI_PASSWORD": pw(20),
            "LITELLM_MASTER_KEY": "sk-" + secrets.token_hex(24), "LITELLM_SALT_KEY": "sk-" + secrets.token_hex(24),
            "LITELLM_DB_PASSWORD": pw(),
        },
        "openclaw": {"OPENCLAW_VERSION": "latest", "OPENCLAW_GATEWAY_TOKEN": secrets.token_hex(32)},
        "waha": {
            "WAHA_VERSION": "latest", "WAHA_ENGINE": "WEBJS", "WAHA_BASE_URL": f"https://waha.{d}",
            "WAHA_API_KEY": waha_key, "WAHA_DASHBOARD_PASSWORD": pw(20),
        },
        "dashboard": {
            "N8N_BASE_URL": f"https://n8n.{d}/webhook", "DASHBOARD_API_KEY": dash_key,
            "NEXT_PUBLIC_TWENTY_URL": f"https://twenty.{d}", "MCP_API_KEY": mcp_key,
            "WAHA_BASE_URL": f"https://waha.{d}" if a.whatsapp else "", "WAHA_API_KEY": waha_key if a.whatsapp else "",
            "WAHA_SESSION": "default" if a.whatsapp else "", "WAHA_WEBHOOK_URL": f"https://dashboard.{d}/api/whatsapp/webhook" if a.whatsapp else "",
            "WAHA_WEBHOOK_SECRET": secrets.token_hex(24) if a.whatsapp else "",
            "DASHBOARD_UNLOCK_PASSWORD": pw(16),
        },
    }
    print(f"# Dokploy environment for {a.owner} ({d}). PRIVATE: every secret of this server. Delete after use.\n")
    for name in ("n8n", "twenty", "litellm", "openclaw", "waha", "dashboard"):
        if name == "waha" and not a.whatsapp:
            continue
        meta = json.load(open(os.path.join(SERVICES, name, "service.json"), encoding="utf-8"))
        print(f"## {meta['name']}  →  Dokploy → {meta['name']} → Environment")
        for host in meta.get("domains", []):
            print(f"#   domain: {host['host'].replace('{{DOMAIN}}', d)}  (port {host['port']}{', service ' + host['serviceName'] if host.get('serviceName') else ''})")
        for k in meta["envNames"]:
            v = values[name].get(k)
            if v is None:
                v = ""
                print(f"# {k}: set by hand (not used by the standard setup)")
            print(f"{k}={v}")
        if name == "dashboard":
            print(f"# build arg (Dokploy → Dashboard → Build): OWNER_NAME={a.owner}")
            print(f"# branch: {a.branch}  (create it on GitHub from main first)")
        print()
    print("## Keep for the installer (secrets.env / config.env)")
    print(f"# DASHBOARD_API_KEY={dash_key}   (the installer reads it from the dashboard container itself)")
    print(f"# LITELLM master key above: use it once in the LiteLLM UI to make the agent's own key (with a budget)")


if __name__ == "__main__":
    main()
