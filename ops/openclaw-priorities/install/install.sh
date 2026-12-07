#!/bin/bash
# Personal OS: installs the OpenClaw prioritisation agent, the EA chat and the coder on this server.
# Usage (as the normal server user, e.g. ubuntu, with passwordless sudo):
#   bash install.sh --check        preflight only
#   bash install.sh                install / update (safe to re-run)
#   bash install.sh --with-base    also copy the base DASH system from SOURCE_N8N_URL
# See README.md in this folder.
set -euo pipefail
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo "python3 is required"; exit 1; }
[ -f config.env ] || { echo "config.env is missing: cp config.example.env config.env and fill it in"; exit 1; }
[ -f secrets.env ] || { echo "secrets.env is missing: cp secrets.example.env secrets.env, fill it in, chmod 600 secrets.env"; exit 1; }
exec python3 install.py "$@"
