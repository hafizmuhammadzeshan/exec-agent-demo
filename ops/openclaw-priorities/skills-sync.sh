#!/bin/bash
# Keeps the OpenClaw agents' skills in step with GitHub: a sparse clone of this repo's skills/ folder
# lives in the OpenClaw volume (/home/node/.openclaw/skills-src), and OpenClaw loads it through
# skills.load.extraDirs (watched, so no restart). Every 5 minutes from the ubuntu crontab. Git inside
# the container already has the coder's GitHub token (credential helper).
set -u
C=${OPENCLAW_CONTAINER:-$(sudo docker ps --format '{{.Names}}' | grep -E 'openclaw-1$' | head -1)}
REPO=${SKILLS_REPO:-hafizmuhammadzeshan/exec-agent-demo}
BRANCH=${SKILLS_BRANCH:-main}
DIR=/home/node/.openclaw/skills-src
LOG=/home/ubuntu/prio/skills.log
ts() { date -u +%FT%TZ; }
[ -n "$C" ] && [ "$(sudo docker inspect -f '{{.State.Running}}' "$C" 2>/dev/null)" = true ] || exit 0
x() { sudo docker exec "$C" "$@" < /dev/null; }
if ! x test -d $DIR/.git; then
  OUT=$(x git clone -q --depth 1 --branch "$BRANCH" --filter=blob:none --sparse "https://github.com/$REPO.git" $DIR 2>&1 &&
    x git -C $DIR sparse-checkout set skills 2>&1)
  echo "$(ts) clone $REPO@$BRANCH: ${OUT:-ok}" >> $LOG
  exit 0
fi
BEFORE=$(x git -C $DIR rev-parse --short HEAD 2>/dev/null)
OUT=$(x git -C $DIR pull -q --ff-only origin "$BRANCH" 2>&1) || echo "$(ts) pull failed: $OUT" >> $LOG
AFTER=$(x git -C $DIR rev-parse --short HEAD 2>/dev/null)
[ "$BEFORE" != "$AFTER" ] && echo "$(ts) skills updated $BEFORE -> $AFTER" >> $LOG
tail -n 200 $LOG > $LOG.tmp 2>/dev/null && mv $LOG.tmp $LOG
exit 0
