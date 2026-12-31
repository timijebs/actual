#!/usr/bin/env bash
# Sets up your own GuapWise server on a fresh Ubuntu 22.04/24.04 machine.
# Run on the server:  sudo bash setup-own-server.sh <your-address>
#   e.g.  sudo bash setup-own-server.sh mybudget.duckdns.org
# Optional: IMAGE=ghcr.io/<owner>/actual-server:latest sudo -E bash setup-own-server.sh <address>
# Safe to run again: every step checks what is already done. Your data lives in
# /opt/guapwise/data and is never deleted by this script.
set -euo pipefail

DOMAIN="${1:-}"
IMAGE="${IMAGE:-ghcr.io/timijebs/actual-server:latest}"
APP_DIR=/opt/guapwise

[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "Usage: sudo bash setup-own-server.sh <your-address>   (for example mybudget.duckdns.org)"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "== 1/7 Check that your address points at this machine"
MYIP=$(curl -fsS -m 10 https://api.ipify.org || true)
GOT=$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)
echo "  $DOMAIN -> ${GOT:-nothing}   (this machine: ${MYIP:-unknown})"
if [ -n "$MYIP" ] && [ "$GOT" != "$MYIP" ]; then
  echo "The address does not point at this machine yet. Fix the DNS record, wait a few minutes, run again."
  echo "(Asking for an HTTPS certificate too early can get you blocked for an hour, so I stop here.)"
  exit 1
fi

echo "== 2/7 Spare memory (2 GB of disk used as swap: small free servers have 1 GB of RAM)"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
fi
grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=20' > /etc/sysctl.d/99-swappiness.conf; sysctl -q -w vm.swappiness=20

echo "== 3/7 Programs (Docker runs the app and Caddy; iptables-persistent keeps firewall rules after a reboot)"
apt-get update -y -qq
# unattended-upgrades installs Ubuntu's own security fixes by itself
apt-get install -y -qq docker.io docker-compose-v2 curl ca-certificates iptables-persistent unattended-upgrades
systemctl enable --now docker

echo "== 4/7 Open web ports 80 and 443 on the machine itself"
for port in 80 443; do
  if ! iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    line=$(iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')
    if [ -n "$line" ]; then iptables -I INPUT "$line" -p tcp --dport "$port" -j ACCEPT
    else iptables -A INPUT -p tcp --dport "$port" -j ACCEPT; fi
  fi
done
netfilter-persistent save >/dev/null

echo "== 5/7 App files in $APP_DIR"
mkdir -p "$APP_DIR/data" "$APP_DIR/backups"
# Your budget and bank keys are in here: nobody but root may look
chmod 700 "$APP_DIR/data" "$APP_DIR/backups"
cat > "$APP_DIR/Caddyfile" <<CADDY
$DOMAIN {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy actual:5006
}
CADDY
cat > "$APP_DIR/docker-compose.yml" <<COMPOSE
services:
  actual:
    image: $IMAGE
    restart: unless-stopped
    volumes:
      - ./data:/data
    mem_limit: 600m
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:5006/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 60s
      timeout: 10s
      retries: 3
      start_period: 60s
  caddy:
    image: caddy:2
    restart: unless-stopped
    depends_on:
      - actual
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
volumes:
  caddy_data:
  caddy_config:
COMPOSE

echo "== 6/7 Nightly backup on this machine (keeps the last 14 copies in $APP_DIR/backups)"
cat > /usr/local/bin/guapwise-backup <<'SCRIPT'
#!/usr/bin/env bash
# Stops the app for a few seconds so the database is not caught mid-write, packs the data, starts it again.
set -euo pipefail
umask 077
cd /opt/guapwise
name="guapwise-data-$(date -u +%Y-%m-%d_%H%M%S).tar.gz"
trap 'docker compose start actual >/dev/null 2>&1 || true' EXIT
docker compose stop actual >/dev/null
tar -czf "backups/$name" data
docker compose start actual >/dev/null
trap - EXIT
ls -1t backups/guapwise-data-*.tar.gz | tail -n +15 | xargs -r rm -f
echo "backup ok: $name"
SCRIPT
chmod 700 /usr/local/bin/guapwise-backup
cat > /etc/systemd/system/guapwise-backup.service <<'UNIT'
[Unit]
Description=GuapWise data backup
Wants=docker.service
After=docker.service
[Service]
Type=oneshot
ExecStart=/usr/local/bin/guapwise-backup
UNIT
cat > /etc/systemd/system/guapwise-backup.timer <<'UNIT'
[Unit]
Description=Nightly GuapWise backup
[Timer]
OnCalendar=*-*-* 02:30:00 UTC
Persistent=true
RandomizedDelaySec=300
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now guapwise-backup.timer >/dev/null

echo "== 7/7 Download and start (about 300 MB, can take a few minutes)"
cd "$APP_DIR"
docker compose pull
# The app starts on its own first, out of reach of the internet. A new address
# is noticed by strangers within minutes, and whoever opens a server without a
# password first gets to choose it.
echo "Starting the app (about a minute)"
docker compose up -d --wait actual
ask_app() { docker compose exec -T actual node -e "$1"; }
needs_password() {
  ask_app 'fetch("http://localhost:5006/account/needs-bootstrap").then(r=>r.json()).then(r=>console.log(r.data.bootstrapped?"no":"yes"))'
}
state=$(needs_password)
if [ "$state" = yes ]; then
  echo
  echo "Choose the password for your server. Use at least 12 characters; a few random words is best."
  echo "(Nothing shows while you type.)"
  while :; do
    IFS= read -rs -p "Password: " pw </dev/tty; echo
    [ "${#pw}" -ge 12 ] || { echo "Too short, at least 12 characters."; continue; }
    IFS= read -rs -p "Once more: " again </dev/tty; echo
    [ "$pw" = "$again" ] || { echo "Not the same, try again."; continue; }
    break
  done
  # Handed over on standard input, so it never shows in the list of programs
  printf '%s' "$pw" | ask_app '
    let password = "";
    process.stdin.on("data", part => (password += part)).on("end", async () => {
      const response = await fetch("http://localhost:5006/account/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      process.exit(response.ok ? 0 : 1);
    });'
  unset pw again
  state=$(needs_password)
fi
[ "$state" = no ] || { echo "The password could not be set, so the server stays closed. Run this script again."; exit 1; }
docker compose up -d
ok=0
for _ in $(seq 1 24); do
  if curl -fsS --max-time 10 "https://$DOMAIN/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 5
done
docker compose ps
free -m
if [ "$ok" = 1 ]; then
  echo "SUCCESS: open https://$DOMAIN in your browser and sign in with your password."
else
  echo "NOT YET: https://$DOMAIN/health did not answer. Caddy logs:"
  docker compose logs --tail 30 caddy
  exit 2
fi
