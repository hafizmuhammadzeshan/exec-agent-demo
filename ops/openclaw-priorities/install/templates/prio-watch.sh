#!/bin/bash
# the owner's Personal OS — wakes the OpenClaw agent for a prioritisation pass when something changed
# (new or changed task, new sorted email, calendar change, a preference, or "replan" from the dashboard
# chat) or hourly in working hours. Runs every 5 min from the ubuntu crontab; costs no tokens when
# nothing changed (prio.mjs tick answers SKIP). A pass that ends without saving is retried once at once,
# then the calendar blocks are re-planned from what was saved.
set -u
C={{CONTAINER}}
LOG=/home/ubuntu/prio/watch.log
exec 9>/home/ubuntu/prio/watch.lock
flock -n 9 || exit 0
ts() { date -u +%FT%TZ; }
saved_at() { sudo docker exec $C cat /home/node/.openclaw/prio-state.json < /dev/null 2>/dev/null | python3 -c "import sys,json;print(json.load(sys.stdin).get('lastPassAt',''))" 2>/dev/null; }
pass() { sudo docker exec $C node dist/index.js agent --agent main --session-id "prio-$(date +%s%N)" \
  --message "$1" --timeout 300 < /dev/null 2>&1 | tail -3 | tr '\n' ' ' | cut -c1-400; }

[ "$(sudo docker inspect -f '{{.State.Running}}' $C 2>/dev/null)" = true ] || { echo "$(ts) openclaw not running" >> $LOG; exit 0; }
# keep OpenClaw on the network n8n and Traefik use (a Dokploy redeploy drops it); the dashboard chat needs it
sudo docker network connect dokploy-network $C 2>/dev/null || true
T=$(sudo docker exec $C node /home/node/.openclaw/workspace/scripts/prio.mjs tick < /dev/null 2>&1 | tail -1)
case "$T" in
  RUN*)
    WHY=${T#RUN }
    echo "$(ts) run: $WHY" >> $LOG
    BEFORE=$(saved_at)
    OUT=$(pass "Prioritisation pass. Trigger: $WHY. Follow PRIORITIES.md.")
    echo "$(ts) done: $OUT" >> $LOG
    if [ "$(saved_at)" = "$BEFORE" ]; then
      echo "$(ts) not saved — retrying once" >> $LOG
      OUT=$(pass "Prioritisation pass (retry: the last pass ended without saving). Run node scripts/prio.mjs context, decide every open task, and you MUST finish by running node scripts/prio.mjs save with the JSON. Follow PRIORITIES.md.")
      echo "$(ts) retry: $OUT" >> $LOG
      [ "$(saved_at)" = "$BEFORE" ] && echo "$(ts) retry did not save either; the next tick tries again after 15 min" >> $LOG
    fi
    BL=$(sudo docker exec $C node /home/node/.openclaw/workspace/scripts/prio.mjs blocks < /dev/null 2>&1 | tail -1 | cut -c1-500)
    echo "$(ts) blocks: $BL" >> $LOG ;;
  SKIP*) : ;;
  *) echo "$(ts) tick error: $T" >> $LOG ;;
esac
# keep the log small
tail -n 500 $LOG > $LOG.tmp 2>/dev/null && mv $LOG.tmp $LOG
