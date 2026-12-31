#!/usr/bin/env bash
# Puts a copy back (installed as guapwise-restore).
#   sudo guapwise-restore                 lists the copies
#   sudo guapwise-restore <file.tar.gz>   puts that one back
# A copy that is not on this machine is fetched from Oracle's storage, so this
# also fills a new machine (see README.md).
# What is there now is kept beside it, and comes back when the copy won't run.
set -euo pipefail
umask 077
APP_DIR="${GUAPWISE_DIR:-/opt/guapwise}"
cd "$APP_DIR"
# shellcheck source=/dev/null
[ ! -f backup.env ] || . ./backup.env # BUCKET, NAMESPACE, REGION
oci_storage() {
  oci --auth instance_principal --region "$REGION" os object "$@" \
    --namespace-name "$NAMESPACE" --bucket-name "$BUCKET"
}
copy="${1:-}"
if [ -z "$copy" ]; then
  echo "On this machine:"
  ls -1sh backups/guapwise-shared-*.tar.gz 2>/dev/null || echo "  none"
  if [ -n "${BUCKET:-}" ]; then
    echo "In Oracle's storage:"
    oci_storage list --prefix guapwise-shared- --all --query 'data[].name'
  fi
  echo "Run again with the one to put back."
  exit 0
fi
[ -f "$copy" ] || copy="backups/$copy"
if [ ! -f "$copy" ] && [ -n "${BUCKET:-}" ]; then
  oci_storage get --name "$(basename "$copy")" --file "$copy.part" && mv "$copy.part" "$copy"
fi
[ -f "$copy" ] || { echo "No such copy: $1"; exit 1; }

# Not while an update or a backup is running
exec 9>"${GUAPWISE_LOCK:-/run/guapwise-update.lock}"
flock -w 120 9 || { echo "An update is running; try again in a few minutes."; exit 1; }

fresh=$(mktemp -d restore.XXXXXX)
trap 'rm -rf "$fresh"' EXIT
tar -xzf "$copy" -C "$fresh"
[ -f "$fresh/data/server-files/account.sqlite" ] || { echo "That is not a GuapWise copy."; exit 1; }

kept="data.before-restore-$(date -u +%Y-%m-%d_%H%M%S)"
docker compose stop actual >/dev/null
# Who deleted their account after this copy was made stays deleted
gone=server-files/deleted-accounts.txt
[ ! -f "data/$gone" ] || cat "data/$gone" >> "$fresh/data/$gone"
mv data "$kept"
mv "$fresh/data" data
docker compose start actual >/dev/null

healthy() {
  docker compose exec -T actual node -e \
    "fetch('http://localhost:5006/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
}
for _ in $(seq 1 "${GUAPWISE_TRIES:-30}"); do
  if healthy 2>/dev/null; then
    echo "Restored $(basename "$copy"). What was there before is in $APP_DIR/$kept:"
    echo "delete that folder within 14 days, once all is well."
    exit 0
  fi
  sleep 2
done

echo "The server does not start with that copy: putting back what was there."
docker compose stop actual >/dev/null
mv data "data.failed-restore-$(date -u +%Y-%m-%d_%H%M%S)"
mv "$kept" data
docker compose start actual >/dev/null
exit 1
