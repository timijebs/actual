#!/usr/bin/env bash
# Follows the ":live" label (installed as guapwise-update): copies everything
# first, switches, and goes back to the build before when the new one won't run.
set -uo pipefail
APP_DIR=/opt/guapwise
IMAGE=ghcr.io/timijebs/actual-server:live
FAILED_FILE=$APP_DIR/update-failed
cd "$APP_DIR"

# One run at a time, and never while the nightly backup is running.
exec 9>/run/guapwise-update.lock
flock -n 9 || exit 0
systemctl is-active --quiet guapwise-backup.service && exit 0

# Only act once the compose file follows the live label.
grep -q "actual-server:live" docker-compose.yml || exit 0

if ! docker compose pull -q actual 2>/run/guapwise-pull.err; then
  echo "pull failed, will retry: $(head -c 300 /run/guapwise-pull.err)"
  exit 0
fi

new=$(docker image inspect "$IMAGE" --format '{{.Id}}')
cid=$(docker compose ps -q actual)
running=none
[ -n "$cid" ] && running=$(docker inspect "$cid" --format '{{.Image}}')

[ "$new" = "$running" ] && exit 0
if [ -f "$FAILED_FILE" ] && [ "$(cat "$FAILED_FILE")" = "$new" ]; then
  echo "live image $new failed before; waiting for a different one"
  exit 0
fi

echo "new live image $new (running $running): backing up first"
GUAPWISE_UPDATING=1 /usr/local/bin/guapwise-backup || { echo "backup failed, not updating; will retry"; exit 1; }

docker compose up -d actual
cid=$(docker compose ps -q actual)
for _ in $(seq 1 24); do
  sleep 5
  state=$(docker inspect "$cid" --format '{{.State.Health.Status}}' 2>/dev/null || echo none)
  [ "$state" = healthy ] && { echo "updated to $new, healthy"; rm -f "$FAILED_FILE"; docker image prune -f >/dev/null; exit 0; }
done

echo "new image did not become healthy in 2 minutes: going back to $running"
echo "$new" > "$FAILED_FILE"
if [ "$running" != none ]; then
  docker tag "$running" "$IMAGE"
  docker compose up -d actual
fi
exit 1
