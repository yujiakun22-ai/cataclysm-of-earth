#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="/opt/cataclysm"
APP_DIR="${APP_ROOT}/app"
LOG_DIR="${APP_ROOT}/logs/matches"
AVATAR_DIR="${APP_ROOT}/data/avatars"
TARBALL="${APP_ROOT}/cataclysm-release.tar.gz"
PUBLIC_PORT="28473"
INTERNAL_PORT="18473"

echo "[1/6] Ensuring dedicated non-root user 'cataclysm'..."
if ! id -u cataclysm >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin cataclysm
fi

echo "[2/6] Extracting release tarball into ${APP_DIR}..."
rm -rf "${APP_DIR}"
mkdir -p "${APP_DIR}"
tar -xzf "${TARBALL}" -C "${APP_DIR}"

echo "[3/6] Installing minimal production Node dependencies (server + shared only via npmmirror)..."
pkill -f "npm install.*cataclysm" 2>/dev/null || true
cd "${APP_DIR}"
npm install --omit=dev --no-audit --no-fund --registry=https://registry.npmmirror.com --workspace=@cataclysm/shared --workspace=@cataclysm/server

mkdir -p "${LOG_DIR}" "${AVATAR_DIR}"
chown -R cataclysm:cataclysm "${APP_ROOT}"

echo "[4/6] Writing hardened systemd unit /etc/systemd/system/cataclysm-game.service..."
cat >/etc/systemd/system/cataclysm-game.service <<EOF
[Unit]
Description=Cataclysm of Earth (开天辟地之大地的裂变) Multiplayer Game Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=cataclysm
Group=cataclysm
WorkingDirectory=${APP_DIR}/apps/server
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=${INTERNAL_PORT}
Environment=WEB_DIST_DIR=${APP_DIR}/apps/web/dist
Environment=MATCH_LOG_DIR=${LOG_DIR}
Environment=AVATAR_DIR=${AVATAR_DIR}
Environment=MAX_ROOMS=25
Environment=MAX_CONN_PER_IP=16
ExecStart=/usr/bin/node ${APP_DIR}/apps/server/dist/index.js
Restart=always
RestartSec=3

# Systemd sandbox hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=${APP_ROOT}/logs ${APP_ROOT}/data
ProtectHome=true
ProtectControlGroups=true
ProtectKernelTunables=true
ProtectKernelModules=true
RestrictSUIDSGID=true
MemoryMax=400M
TasksMax=128

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable cataclysm-game.service
systemctl restart cataclysm-game.service

echo "[5/6] Writing hardened Nginx reverse proxy on non-standard port ${PUBLIC_PORT}..."
cat >/etc/nginx/conf.d/cataclysm-game.conf <<EOF
limit_req_zone \$binary_remote_addr zone=cataclysm_req:10m rate=15r/s;
limit_conn_zone \$binary_remote_addr zone=cataclysm_conn:10m;

server {
    listen ${PUBLIC_PORT};
    listen [::]:${PUBLIC_PORT};
    server_name _;

    server_tokens off;
    client_max_body_size 128k;
    limit_conn cataclysm_conn 20;

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    add_header Referrer-Policy "no-referrer" always;
    add_header X-Robots-Tag "noindex, nofollow" always;

    root ${APP_DIR}/apps/web/dist;
    index index.html;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    # Auto-enable Basic Auth if /etc/nginx/cataclysm.htpasswd exists
    # auth_basic "Cataclysm Friends Only";
    # auth_basic_user_file /etc/nginx/cataclysm.htpasswd;

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location /socket.io/ {
        limit_req zone=cataclysm_req burst=30 nodelay;
        proxy_pass http://127.0.0.1:${INTERNAL_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location /api/ {
        limit_req zone=cataclysm_req burst=20 nodelay;
        proxy_pass http://127.0.0.1:${INTERNAL_PORT};
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }

    location = /health {
        limit_req zone=cataclysm_req burst=10 nodelay;
        proxy_pass http://127.0.0.1:${INTERNAL_PORT}/health;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }

    location / {
        limit_req zone=cataclysm_req burst=30 nodelay;
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

if [ -f /etc/nginx/cataclysm.htpasswd ]; then
  sed -i 's|# auth_basic "Cataclysm Friends Only";|auth_basic "Cataclysm of Earth - Friends Only";|' /etc/nginx/conf.d/cataclysm-game.conf
  sed -i 's|# auth_basic_user_file /etc/nginx/cataclysm.htpasswd;|auth_basic_user_file /etc/nginx/cataclysm.htpasswd;|' /etc/nginx/conf.d/cataclysm-game.conf
fi

nginx -t
systemctl reload nginx

echo "[6/6] Verifying local service health & listening sockets..."
sleep 1.5
systemctl is-active cataclysm-game.service
curl -fsS "http://127.0.0.1:${INTERNAL_PORT}/health"; echo ""
if [ -f /etc/nginx/cataclysm.htpasswd ]; then
  CODE=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PUBLIC_PORT}/health")
  echo "PUBLIC_UNAUTH_STATUS=${CODE} (expected 401 with Basic Auth active)"
  [ "${CODE}" = "401" ]
else
  curl -fsS "http://127.0.0.1:${PUBLIC_PORT}/health"; echo ""
  curl -fsSI "http://127.0.0.1:${PUBLIC_PORT}/" | head -n 12
fi
ss -tlnp | grep -E ":(18473|28473)"
echo "DEPLOY_SUCCESS_PORT_${PUBLIC_PORT}"
