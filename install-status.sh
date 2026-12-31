#!/usr/bin/env bash
# OutbackServers Status Page installer — Ubuntu 24.04 LTS
# Usage: sudo DATABASE_URL=... WEBSITE_URL=... PANEL_URL=... bash install-status.sh
set -euo pipefail

STATUS_DIR="/opt/outbackservers/status"

echo "==> OutbackServers status installer"

# Node.js 22
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

mkdir -p "$STATUS_DIR"
if [ -d "$(dirname "$0")/status/dist" ]; then
  cp -r "$(dirname "$0")/status/dist" "$STATUS_DIR/" 2>/dev/null || true
fi

# Environment — DATABASE_URL, WEBSITE_URL, PANEL_URL, BOT_URL required
cat > /etc/outbackservers-status.env <<EOF
DATABASE_URL=${DATABASE_URL:?required}
PGSSL_INSECURE=${PGSSL_INSECURE:-false}
DATABASE_CA_CERT_PATH=${DATABASE_CA_CERT_PATH:-}
WEBSITE_URL=${WEBSITE_URL:-https://outbackservers.xyz}
PANEL_URL=${PANEL_URL:-https://panel.outbackservers.xyz}
BOT_URL=${BOT_URL:-}
MONITOR_INTERVAL_MS=60000
EOF
chmod 600 /etc/outbackservers-status.env

# systemd service for the Next.js status app (assumes `next start` in STATUS_DIR)
cat > /etc/systemd/system/outbackservers-status.service <<EOF
[Unit]
Description=OutbackServers Status Page
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=/etc/outbackservers-status.env
WorkingDirectory=$STATUS_DIR
ExecStart=/usr/bin/npx next start -p 3002
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# Monitoring worker — runs every minute via systemd timer
cat > /etc/systemd/system/outbackservers-monitor.service <<EOF
[Unit]
Description=OutbackServers status monitor worker
After=network-online.target

[Service]
Type=oneshot
EnvironmentFile=/etc/outbackservers-status.env
WorkingDirectory=$STATUS_DIR
ExecStart=/usr/bin/npx tsx src/monitor.ts
EOF

cat > /etc/systemd/system/outbackservers-monitor.timer <<EOF
[Unit]
Description=Run OutbackServers status checks every minute

[Timer]
OnBootSec=30
OnUnitActiveSec=60
AccuracySec=5

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now outbackservers-status.service outbackservers-monitor.timer

echo "==> Status page on :3002, monitor checking every 60s"
systemctl status outbackservers-status --no-pager | head -10
