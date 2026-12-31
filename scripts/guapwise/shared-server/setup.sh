#!/usr/bin/env bash
# Sets up the server that all GuapWise users share, on a fresh Ubuntu 24.04
# machine. NOT for a machine that holds somebody's own GuapWise server.
#   sudo bash setup.sh app.guapwise.eu
# Safe to run again: it keeps the data, the mail key and the invitation code.
set -euo pipefail

DOMAIN="${1:-}"
APP_DIR=/opt/guapwise
HERE=$(cd "$(dirname "$0")" && pwd)

[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
[[ "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Usage: sudo bash setup.sh <address>"; exit 1; }
if [ -f "$APP_DIR/docker-compose.yml" ] && ! grep -q shared.env "$APP_DIR/docker-compose.yml"; then
  echo "This machine already has a GuapWise server of somebody's own. Use another one."
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive

echo "== 1/7 Spare memory (2 GB of disk: the free machine has 1 GB of RAM)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
fi
grep -q ^/swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo vm.swappiness=20 > /etc/sysctl.d/99-swappiness.conf; sysctl -q -w vm.swappiness=20

echo "== 2/7 Programs, and Ubuntu's own security fixes every night"
apt-get update -y -qq
apt-get install -y -qq docker.io docker-compose-v2 curl ca-certificates iptables-persistent unattended-upgrades python3 bind9-dnsutils
systemctl enable --now docker

echo "== 3/7 Web ports 80 and 443"
for port in 80 443; do
  iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null && continue
  line=$(iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')
  if [ -n "$line" ]; then iptables -I INPUT "$line" -p tcp --dport "$port" -j ACCEPT
  else iptables -A INPUT -p tcp --dport "$port" -j ACCEPT; fi
done
netfilter-persistent save >/dev/null

echo "== 4/7 Settings in $APP_DIR"
mkdir -p "$APP_DIR/data" "$APP_DIR/backups"
chmod 700 "$APP_DIR/data" "$APP_DIR/backups"
if [ ! -f "$APP_DIR/shared.env" ]; then
  echo "Paste the Resend key for the sign-in emails. (Nothing shows while you type.)"
  IFS= read -rs -p "Key: " key </dev/tty; echo
  [ -n "$key" ] || { echo "No key, stopping here."; exit 1; }
  read -r -p "Invitation code for new people (empty: anyone may join): " invite </dev/tty
  read -r -p "How many people at most [30]: " places </dev/tty
  (
    umask 077
    printf 'GUAPWISE_SHARED=true\nGUAPWISE_MAIL_KEY=%s\nGUAPWISE_SHARED_INVITE=%s\nGUAPWISE_SHARED_PLACES=%s\n' \
      "$key" "$invite" "${places:-30}" > "$APP_DIR/shared.env"
  )
  unset key
fi
# No visit log: the privacy page says so
cat > "$APP_DIR/Caddyfile" <<CADDY
$DOMAIN {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy actual:5006
}
CADDY
cat > "$APP_DIR/docker-compose.yml" <<'COMPOSE'
services:
  actual:
    image: ghcr.io/timijebs/actual-server:live
    restart: unless-stopped
    env_file: ./shared.env
    volumes:
      - ./data:/data
    mem_limit: 600m
    logging: { options: { max-size: 5m, max-file: "3" } }
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:5006/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 60s
      timeout: 10s
      retries: 3
      start_period: 60s
  caddy:
    image: caddy:2
    restart: unless-stopped
    depends_on: [actual]
    ports: ["80:80", "443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
volumes:
  caddy_data:
  caddy_config:
COMPOSE

echo "== 5/7 Nightly copy, putting one back, and updates"
install -m 700 "$HERE/backup.sh" /usr/local/bin/guapwise-backup
install -m 700 "$HERE/restore.sh" /usr/local/bin/guapwise-restore
install -m 700 "$HERE/update.sh" /usr/local/bin/guapwise-update
timer() { # name, description, when
  cat > "/etc/systemd/system/$1.service" <<UNIT
[Unit]
Description=$2
Wants=network-online.target docker.service
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=/usr/local/bin/$1
UNIT
  cat > "/etc/systemd/system/$1.timer" <<UNIT
[Unit]
Description=$2
[Timer]
$3
[Install]
WantedBy=timers.target
UNIT
}
timer guapwise-backup "Nightly copy of the shared GuapWise server" $'OnCalendar=*-*-* 03:00:00 UTC\nPersistent=true\nRandomizedDelaySec=300'
timer guapwise-update "Follow the live GuapWise build" $'OnBootSec=3min\nOnUnitActiveSec=5min\nAccuracySec=30s'

echo "== 6/7 Download and start the app (about 300 MB). Nobody can reach it yet"
cd "$APP_DIR"
docker compose pull
docker compose up -d actual
inside() { # asks the app from within, without the address
  docker compose exec -T actual node -e \
    "fetch('http://localhost:5006/account/needs-bootstrap').then(r=>r.text()).then(console.log)" 2>/dev/null
}
answer=
for _ in $(seq 1 36); do
  answer=$(inside || true)
  [ -z "$answer" ] || break
  sleep 5
done
if ! grep -q '"shared"' <<<"$answer"; then
  if [ -n "$answer" ]; then echo "It runs, but not as a shared server: this build is too old. Run 'Go live' first."
  else echo "NOT YET: the app did not answer."; docker compose logs --tail 30; fi
  exit 2
fi
systemctl daemon-reload
systemctl enable --now guapwise-backup.timer guapwise-update.timer >/dev/null

echo "== 7/7 The address"
mine=$(curl -fsS -m 10 https://api.ipify.org)
zone=$(awk -F. '{print $(NF-1)"."$NF}' <<<"$DOMAIN")
# Asked where the record is kept, so an old answer still going round is no trouble
where() {
  local keeper
  keeper=$(dig +short NS "$zone" | head -1)
  [ -z "$keeper" ] || dig +short A "$DOMAIN" "@$keeper" | tail -1
}
if [ "$(where || true)" != "$mine" ]; then
  echo "The app is ready. Whatever is at $DOMAIN now goes on until you change this DNS record:"
  echo "    A   $DOMAIN   ->   $mine"
  echo "Waiting for it, up to an hour. You can also stop here (Ctrl+C) and run this again later."
  for _ in $(seq 1 360); do
    [ "$(where || true)" != "$mine" ] || break
    sleep 10
  done
  [ "$(where || true)" = "$mine" ] || { echo "No change seen. Run this again once the record is changed."; exit 1; }
fi
# Only now: a certificate can't be had before the address leads here
docker compose up -d
for _ in $(seq 1 36); do
  if curl -fsS -m 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/health" >/dev/null 2>&1; then
    echo "SUCCESS: https://$DOMAIN is up. Next: storage.sh, for copies outside this machine."
    exit 0
  fi
  sleep 5
done
echo "NOT YET: https://$DOMAIN/health did not answer."
docker compose logs --tail 30
exit 2
