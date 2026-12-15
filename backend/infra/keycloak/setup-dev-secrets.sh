#!/usr/bin/env bash
# Đặt mật khẩu cho hai tài khoản thử và bí mật cho tài khoản máy.
#
# Tách khỏi file realm là cố ý: realm-xaynha-dev.json được commit lên git, nên
# nó không được chứa bí mật nào. Script này đọc infra/.env (đã gitignore) và
# nói chuyện với Keycloak qua kcadm.
#
#   bash infra/keycloak/setup-dev-secrets.sh
set -euo pipefail

cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Khong thay infra/.env — chep tu .env.example truoc"; exit 1; }
set -a; . ./.env; set +a

KC=xaynha-keycloak

# MSYS_NO_PATHCONV: tren Git Bash (Windows), shell tu doi "/opt/keycloak/..."
# thanh "C:/Program Files/Git/opt/keycloak/..." truoc khi docker nhan duoc,
# va lenh bao khong thay file. Bien nay tat phep doi do.
kcadm() { MSYS_NO_PATHCONV=1 docker exec "$KC" /opt/keycloak/bin/kcadm.sh "$@"; }

echo "-> dang nhap kcadm"
kcadm config credentials --server http://localhost:8080 \
  --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

echo "-> dat mat khau cho chunha va khach"
kcadm set-password -r xaynha --username chunha --new-password "$DEV_OWNER_PASSWORD"
kcadm set-password -r xaynha --username khach  --new-password "$DEV_VIEWER_PASSWORD"

echo "-> dat bi mat cho client planning-worker"
id=$(kcadm get clients -r xaynha -q clientId=planning-worker --fields id --format csv --noquotes | tr -d '\r')
kcadm update "clients/$id" -r xaynha -s "secret=$PLANNING_WORKER_SECRET"

echo "Xong. Tai khoan thu: chunha (owner), khach (viewer)."
