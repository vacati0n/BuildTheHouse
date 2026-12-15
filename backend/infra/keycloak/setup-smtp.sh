#!/usr/bin/env bash
# Dat may chu gui email (SMTP) cho realm xaynha.
#
# Keycloak can SMTP cho hai viec: gui thu xac minh email luc dang ky, va gui
# link dat lai mat khau luc quen mat khau. Khong co SMTP thi ca hai luong deu
# bao loi ngay tren man hinh nguoi dung.
#
# VI SAO LA MOT SCRIPT RIENG, KHONG GHI THANG VAO FILE REALM:
#
#   1. realm-xaynha-dev.json duoc commit len git, nen no khong duoc chua bi
#      mat nao — mat khau SMTP la bi mat. Day la cho DUY NHAT mat khau SMTP di
#      vao Keycloak.
#   2. Viet ${env.SMTP_PASSWORD} trong file realm KHONG chay: Keycloak lay
#      nguyen chuoi do lam gia tri chu khong thay bang bien moi truong.
#   3. File realm chi duoc nhap MOT LAN, luc container sinh ra. Sua file roi
#      `docker compose up -d` thi Keycloak dang chay khong doc lai. Script nay
#      va song vao Keycloak dang chay, nen doi SMTP khong phai dung he thong.
#
# Chay bao nhieu lan cung ra mot ket qua:
#
#   bash infra/keycloak/setup-smtp.sh
#
# Doi sang SMTP that: sua SMTP_* trong infra/.env roi chay lai script nay.
set -euo pipefail

cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Khong thay infra/.env — chep tu .env.example truoc"; exit 1; }
set -a; . ./.env; set +a

KC=xaynha-keycloak
REALM=xaynha

: "${SMTP_HOST:?thieu SMTP_HOST trong infra/.env}"
: "${SMTP_PORT:?thieu SMTP_PORT trong infra/.env}"
: "${SMTP_FROM:?thieu SMTP_FROM trong infra/.env}"
SMTP_FROM_DISPLAY_NAME="${SMTP_FROM_DISPLAY_NAME:-}"
SMTP_USER="${SMTP_USER:-}"
SMTP_PASSWORD="${SMTP_PASSWORD:-}"
SMTP_STARTTLS="${SMTP_STARTTLS:-false}"
SMTP_SSL="${SMTP_SSL:-false}"

# MSYS_NO_PATHCONV: tren Git Bash (Windows), shell tu doi "/opt/keycloak/..."
# thanh "C:/Program Files/Git/opt/keycloak/..." truoc khi docker nhan duoc.
kcadm() { MSYS_NO_PATHCONV=1 docker exec "$KC" /opt/keycloak/bin/kcadm.sh "$@"; }

echo "-> dang nhap kcadm"
kcadm config credentials --server http://localhost:8080 \
  --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

# Keycloak kiem ca cum smtpServer mot luot (thieu "from" la tu choi), nen moi
# truong phai di cung mot lenh update — khong dat le tung cai duoc.
args=(
  -s "smtpServer.host=$SMTP_HOST"
  -s "smtpServer.port=$SMTP_PORT"
  -s "smtpServer.from=$SMTP_FROM"
  -s "smtpServer.fromDisplayName=$SMTP_FROM_DISPLAY_NAME"
  -s "smtpServer.starttls=$SMTP_STARTTLS"
  -s "smtpServer.ssl=$SMTP_SSL"
)

# SMTP_USER rong = khong xac thuc (Mailpit tren may lap trinh). Van ghi de
# user/password bang chuoi rong, de lan chay truoc khong de lai gi.
if [ -n "$SMTP_USER" ]; then
  args+=( -s "smtpServer.auth=true" -s "smtpServer.user=$SMTP_USER" -s "smtpServer.password=$SMTP_PASSWORD" )
  auth_note="co xac thuc, tai khoan $SMTP_USER"
else
  args+=( -s "smtpServer.auth=false" -s "smtpServer.user=" -s "smtpServer.password=" )
  auth_note="khong xac thuc"
fi

echo "-> dat SMTP cho realm $REALM: $SMTP_HOST:$SMTP_PORT ($auth_note, starttls=$SMTP_STARTTLS, ssl=$SMTP_SSL)"
kcadm update "realms/$REALM" "${args[@]}"

# `--fields smtpServer` tra ve {} rong — kcadm loc truong long nhau phai viet
# kieu `smtpServer(*)`, khong thi tuong la update hong trong khi no da chay.
echo "-> doc lai de chac"
kcadm get "realms/$REALM" --fields 'smtpServer(*)'

if [ "$SMTP_HOST" = "mailpit" ]; then
  echo "Xong. Thu gui ra Mailpit — mo http://localhost:8025 de doc."
else
  echo "Xong. Thu gui ra $SMTP_HOST:$SMTP_PORT."
fi
