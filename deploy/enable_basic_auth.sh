#!/usr/bin/env bash
set -euo pipefail

AUTH_USER="${1:-player}"
AUTH_PASS="${2:-Play-$(openssl rand -hex 3)-$(openssl rand -hex 2)}"

HASH=$(openssl passwd -6 "${AUTH_PASS}")
printf "%s:%s\n" "${AUTH_USER}" "${HASH}" > /etc/nginx/cataclysm.htpasswd
chown root:www-data /etc/nginx/cataclysm.htpasswd
chmod 640 /etc/nginx/cataclysm.htpasswd

sed -i 's|# auth_basic "Cataclysm Friends Only";|auth_basic "Cataclysm of Earth - Friends Only";|' /etc/nginx/conf.d/cataclysm-game.conf
sed -i 's|# auth_basic_user_file /etc/nginx/cataclysm.htpasswd;|auth_basic_user_file /etc/nginx/cataclysm.htpasswd;|' /etc/nginx/conf.d/cataclysm-game.conf

nginx -t
systemctl reload nginx
sleep 0.5

echo "=== VERIFY UNAUTHENTICATED (expect 401) ==="
curl -s -o /dev/null -w "ROOT_UNAUTH=%{http_code}\n" http://127.0.0.1:28473/
curl -s -o /dev/null -w "HEALTH_UNAUTH=%{http_code}\n" http://127.0.0.1:28473/health
curl -s -o /dev/null -w "WS_UNAUTH=%{http_code}\n" "http://127.0.0.1:28473/socket.io/?EIO=4&transport=polling"

echo "=== VERIFY AUTHENTICATED (expect 200) ==="
curl -s -u "${AUTH_USER}:${AUTH_PASS}" -o /dev/null -w "ROOT_AUTH=%{http_code}\n" http://127.0.0.1:28473/
curl -s -u "${AUTH_USER}:${AUTH_PASS}" -o /dev/null -w "HEALTH_AUTH=%{http_code}\n" http://127.0.0.1:28473/health
curl -s -u "${AUTH_USER}:${AUTH_PASS}" -o /dev/null -w "WS_AUTH=%{http_code}\n" "http://127.0.0.1:28473/socket.io/?EIO=4&transport=polling"

echo "CRED_USER=${AUTH_USER}"
echo "CRED_PASS=${AUTH_PASS}"
