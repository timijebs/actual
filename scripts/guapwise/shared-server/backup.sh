#!/usr/bin/env bash
# Nightly copy of everything on the shared server (installed as guapwise-backup).
# The app pauses for a few seconds, so no database is caught halfway a change.
# Copies are kept for 14 days, here and in Oracle's storage: that is what the
# privacy page promises, so don't keep them longer.
set -euo pipefail
umask 077
APP_DIR="${GUAPWISE_DIR:-/opt/guapwise}"
DAYS=14
cd "$APP_DIR"
# shellcheck source=/dev/null
[ ! -f backup.env ] || . ./backup.env # BUCKET, NAMESPACE, REGION
mkdir -p backups

# Not while a copy is put back or an update runs (the update makes its own)
if [ -z "${GUAPWISE_UPDATING:-}" ]; then
  exec 9>"${GUAPWISE_LOCK:-/run/guapwise-update.lock}"
  flock -w 600 9 || { echo "Something else is busy with the server."; exit 1; }
fi

name="guapwise-shared-$(date -u +%Y-%m-%d_%H%M%S).tar.gz"

trap 'docker compose start actual >/dev/null 2>&1 || true' EXIT
docker compose stop actual >/dev/null
tar -czf "backups/$name.part" data
docker compose start actual >/dev/null
trap - EXIT
# A copy that can't be read is no copy
tar -tzf "backups/$name.part" >/dev/null
mv "backups/$name.part" "backups/$name"

oldest="guapwise-shared-$(date -u -d "$DAYS days ago" +%Y-%m-%d)"
for file in backups/guapwise-shared-*.tar.gz; do
  if [[ "$(basename "$file")" < "$oldest" ]]; then rm -f "$file"; fi
done
rm -f backups/*.part

if [ -n "${BUCKET:-}" ]; then
  oci_storage() {
    oci --auth instance_principal --region "$REGION" os object "$@" \
      --namespace-name "$NAMESPACE" --bucket-name "$BUCKET"
  }
  oci_storage put --file "backups/$name" --name "$name" --force >/dev/null
  oci_storage list --prefix guapwise-shared- --all --query 'data[].name' |
    python3 -c 'import json,sys; [print(n) for n in json.load(sys.stdin) if n < sys.argv[1]]' "$oldest" |
    while read -r old; do oci_storage delete --object-name "$old" --force >/dev/null; done
  where="here and in $BUCKET"
else
  where="on this machine only"
fi
echo "backup ok: $name ($(du -h "backups/$name" | cut -f1)), $where"
