#!/bin/bash
# Alex's Personal OS — works the dashboard chat's change requests, one at a time: the OpenClaw "coder"
# agent makes the change on a branch and opens a pull request. Every minute from the ubuntu crontab; also
# reads GitHub's checks for pushed requests (with AUTO_MERGE=1 a small change then merges itself), runs an
# Undo the owner pressed, and keeps a dashboard's own branch up to date with main. Costs nothing when the
# queue is empty.
set -u
C=workshop-openclaw-nlmydf-openclaw-1
S=/home/node/.openclaw/workspace-coder/scripts/coder.mjs
LOG=/home/ubuntu/prio/coder.log
exec 9>/home/ubuntu/prio/coder.lock
flock -n 9 || exit 0
ts() { date -u +%FT%TZ; }
[ "$(sudo docker inspect -f '{{.State.Running}}' $C 2>/dev/null)" = true ] || exit 0
NEXT=$(sudo docker exec $C node $S next < /dev/null 2>&1 | tail -1)
case "$NEXT" in
  cr*)
    echo "$(ts) start $NEXT" >> $LOG
    OUT=$(sudo docker exec $C node dist/index.js agent --agent coder --session-id "coder-$NEXT-$(date +%s)" \
      --message "Change request $NEXT. Follow AGENTS.md: begin with node scripts/coder.mjs start $NEXT" \
      --timeout 1200 < /dev/null 2>&1 | tail -3 | tr '\n' ' ' | cut -c1-400)
    echo "$(ts) done $NEXT: $OUT" >> $LOG
    sudo docker exec $C node $S settle "$NEXT" < /dev/null >> $LOG 2>&1 ;;
  "undo cr"*)
    echo "$(ts) $NEXT" >> $LOG
    sudo docker exec $C node $S undo "${NEXT#undo }" < /dev/null >> $LOG 2>&1 ;;
  NONE) : ;;
  *) echo "$(ts) next error: $NEXT" >> $LOG ;;
esac
CI=$(sudo docker exec $C node $S ci < /dev/null 2>&1 | tail -3)
[ -n "$CI" ] && echo "$(ts) ci: $CI" >> $LOG
SYNC=$(sudo docker exec $C node $S sync < /dev/null 2>&1 | tail -2)
[ -n "$SYNC" ] && echo "$(ts) $SYNC" >> $LOG
tail -n 500 $LOG > $LOG.tmp 2>/dev/null && mv $LOG.tmp $LOG
