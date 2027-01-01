#!/usr/bin/env bash
# On the SHARED server (after setup.sh): also serve the home page guapwise.eu
# (and www) from /opt/guapwise/site. Copy the site folder there first.
#   sudo bash add-home-page.sh
# Re-run it after every setup.sh run: setup.sh rewrites the Caddyfile.
set -euo pipefail
APP_DIR=/opt/guapwise
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
grep -q shared.env "$APP_DIR/docker-compose.yml" || { echo "Not the shared server."; exit 1; }
[ -s "$APP_DIR/site/index.html" ] || { echo "No $APP_DIR/site/index.html yet."; exit 1; }
cp "$APP_DIR/Caddyfile" "$APP_DIR/Caddyfile.before-home"
cp "$APP_DIR/docker-compose.yml" "$APP_DIR/docker-compose.yml.before-home"
if ! grep -q '^guapwise.eu {' "$APP_DIR/Caddyfile"; then
  cat >> "$APP_DIR/Caddyfile" <<'CADDY'

guapwise.eu {
	encode zstd gzip
	root * /srv/site
	file_server
}

www.guapwise.eu {
	redir https://guapwise.eu{uri} permanent
}
CADDY
fi
grep -q "./site:/srv/site" "$APP_DIR/docker-compose.yml" || \
  sed -i '/- .\/Caddyfile:\/etc\/caddy\/Caddyfile:ro/a\      - ./site:/srv/site:ro' "$APP_DIR/docker-compose.yml"
chmod -R u=rwX,go=rX "$APP_DIR/site"
docker run --rm -v "$APP_DIR/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2 \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || {
  echo "Caddy rejected it; putting the old settings back."
  cp "$APP_DIR/Caddyfile.before-home" "$APP_DIR/Caddyfile"
  cp "$APP_DIR/docker-compose.yml.before-home" "$APP_DIR/docker-compose.yml"
  exit 1
}
cd "$APP_DIR" && docker compose up -d caddy
echo "Done. guapwise.eu gets its certificate once its DNS record points here."
