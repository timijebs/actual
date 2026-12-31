#!/usr/bin/env bash
# Lets the nightly copy also go to Oracle's storage, outside this machine.
#   sudo bash storage.sh <bucket> <namespace> <region>
# First allow this machine to use that bucket: see README.md. No key or
# password is needed or kept here. Safe to run again.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
[ $# = 3 ] || { echo "Usage: sudo bash storage.sh <bucket> <namespace> <region>"; exit 1; }
for value in "$@"; do
  [[ "$value" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "Not a name: $value"; exit 1; }
done
export DEBIAN_FRONTEND=noninteractive

echo "== 1/3 Oracle's own tool, in a folder of its own"
apt-get install -y -qq python3-venv >/dev/null
if [ ! -x /opt/oci-cli/bin/oci ]; then
  python3 -m venv /opt/oci-cli
  /opt/oci-cli/bin/pip install --quiet --no-cache-dir oci-cli
fi
ln -sf /opt/oci-cli/bin/oci /usr/local/bin/oci

echo "== 2/3 May this machine use the bucket?"
oci --auth instance_principal --region "$3" os object list \
  --namespace-name "$2" --bucket-name "$1" --limit 1 >/dev/null

echo "== 3/3 A first copy"
printf 'BUCKET=%s\nNAMESPACE=%s\nREGION=%s\n' "$1" "$2" "$3" > /opt/guapwise/backup.env
/usr/local/bin/guapwise-backup
echo "SUCCESS. Now try putting one back: sudo guapwise-restore"
