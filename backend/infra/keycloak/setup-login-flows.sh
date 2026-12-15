#!/usr/bin/env bash
# Bat tu dang ky + quen mat khau + xac minh email cho realm xaynha.
#
# VI SAO CAN SCRIPT NAY DU FILE REALM DA GHI SAN:
# realm-xaynha-dev.json chi duoc nhap MOT LAN, luc container Keycloak sinh ra.
# May nao da chay Keycloak tu truoc thi sua file roi `docker compose up -d`
# KHONG lam gi ca — Keycloak dang chay khong doc lai file do. Cach dung la va
# song qua Admin API, va va sao cho chay bao nhieu lan cung ra mot ket qua.
#
# (Dung xoa volume de ep nhap lai realm: lam vay la mat sach user da tao.)
#
#   bash infra/keycloak/setup-login-flows.sh
set -euo pipefail

cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Khong thay infra/.env — chep tu .env.example truoc"; exit 1; }
set -a; . ./.env; set +a

KC=xaynha-keycloak
REALM=xaynha

kcadm() { MSYS_NO_PATHCONV=1 docker exec "$KC" /opt/keycloak/bin/kcadm.sh "$@"; }

echo "-> dang nhap kcadm"
kcadm config credentials --server http://localhost:8080 \
  --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

# Dang ky tu do, nhung CHUA VAO DUOC: tai khoan moi khong co vai tro nao, ma
# app chi cho vao khi co owner hoac viewer. Chu nha cap vai tro sau trong
# Keycloak (Users -> Role mapping). Mo dang ky khong phai la mo cua.
#
# verifyEmail bat buoc co SMTP: chay setup-smtp.sh truoc, khong thi nguoi dang
# ky xong se ket o man hinh "hay kiem tra email" ma khong co thu nao toi.
echo "-> bat dang ky / quen mat khau / xac minh email"
kcadm update "realms/$REALM" \
  -s "registrationAllowed=true" \
  -s "resetPasswordAllowed=true" \
  -s "verifyEmail=true" \
  -s "loginWithEmailAllowed=true" \
  -s "duplicateEmailsAllowed=false" \
  -s "internationalizationEnabled=true" \
  -s 'supportedLocales=["vi","en"]' \
  -s "defaultLocale=vi"

echo "-> doc lai de chac"
kcadm get "realms/$REALM" --fields registrationAllowed,resetPasswordAllowed,verifyEmail,loginWithEmailAllowed,duplicateEmailsAllowed,internationalizationEnabled,defaultLocale,supportedLocales,'smtpServer(host,port)'

echo "Xong. Trang dang nhap Keycloak gio co 'Dang ky' va 'Quen mat khau?'."
