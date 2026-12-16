#!/usr/bin/env bash
# Them redirect URI cua app dien thoai vao client xaynha-web.
#
# VI SAO CAN SCRIPT NAY DU FILE REALM DA GHI SAN redirectUris:
# realm-xaynha-dev.json chi duoc nhap MOT LAN, luc container Keycloak sinh ra.
# May nao da chay Keycloak tu truoc (tuc la moi may dang lam viec) thi them
# dong vao file do roi `docker compose up -d` KHONG lam gi ca. Phai va song
# qua Admin API. Giong het ly do cua setup-login-flows.sh.
#
# (Dung xoa volume de ep nhap lai realm: lam vay la mat sach user da tao.)
#
# Chay bao nhieu lan cung ra mot ket qua: script doc danh sach hien co, hop
# them cai thieu, roi ghi lai. Khong bao gio xoa URI cua ban web.
#
#   bash infra/keycloak/setup-mobile-client.sh
set -euo pipefail

cd "$(dirname "$0")/.."
# Khac ba script anh em ben canh: o day .env la TUY CHON. Script nay hay phai
# chay tu mot git worktree, ma .env thi gitignore nen worktree khong co — trong
# khi Keycloak dang chay vo tu o cung may. Thieu file thi lay tu bien moi
# truong, de con:
#   KEYCLOAK_ADMIN=... KEYCLOAK_ADMIN_PASSWORD=... bash infra/keycloak/setup-mobile-client.sh
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${KEYCLOAK_ADMIN:?thieu KEYCLOAK_ADMIN (infra/.env hoac bien moi truong)}"
: "${KEYCLOAK_ADMIN_PASSWORD:?thieu KEYCLOAK_ADMIN_PASSWORD (infra/.env hoac bien moi truong)}"

KC=xaynha-keycloak
REALM=xaynha
CLIENT=xaynha-web

kcadm() { MSYS_NO_PATHCONV=1 docker exec "$KC" /opt/keycloak/bin/kcadm.sh "$@"; }

echo "-> dang nhap kcadm"
kcadm config credentials --server http://localhost:8080 \
  --realm master --user "$KEYCLOAK_ADMIN" --password "$KEYCLOAK_ADMIN_PASSWORD" >/dev/null

id=$(kcadm get clients -r "$REALM" -q clientId="$CLIENT" --fields id --format csv --noquotes | tr -d '\r')
[ -n "$id" ] || { echo "Khong tim thay client $CLIENT trong realm $REALM"; exit 1; }

# Mot URI cho moi cach chay app dien thoai. Ca ba deu can, va deu la dia chi
# cua chinh cai dien thoai chu khong phai cua may chu:
#
#   xaynha://dang-nhap     ban dev build va ban cai that (iOS + Android).
#                          Scheme nay khai trong mobile/app.json.
#   exp://...              Expo Go. Dia chi co kem IP + cong cua may dang chay
#                          `expo start`, nen moi may mot khac — vi vay dung
#                          wildcard. Chi hop le tren realm dev; dung nguyen
#                          dong nay len that la mo cua cho moi ung dung Expo.
#   http://localhost:8081  ban chay thu tren trinh duyet (expo start --web).
#
# Keycloak chi cho dau * o CUOI chuoi, nen khong viet duoc kieu exp://*/--/x.
MOBILE_URIS='xaynha://dang-nhap xaynha://dang-nhap/* exp://* http://localhost:8081/*'
MOBILE_ORIGINS='http://localhost:8081'

# Doc danh sach dang co. --format csv --noquotes tra ve mot dong cach nhau bang
# dau phay; doi thanh tung dong de hop cho de.
hien_co=$(kcadm get "clients/$id" -r "$REALM" --fields redirectUris --format csv --noquotes \
  | tr -d '\r' | tr ',' '\n' | sed '/^$/d')
origin_hien_co=$(kcadm get "clients/$id" -r "$REALM" --fields webOrigins --format csv --noquotes \
  | tr -d '\r' | tr ',' '\n' | sed '/^$/d')

gop() { printf '%s\n%s\n' "$1" "$2" | tr ' ' '\n' | sed '/^$/d' | sort -u; }

uris=$(gop "$hien_co" "$MOBILE_URIS")
origins=$(gop "$origin_hien_co" "$MOBILE_ORIGINS")

# kcadm nhan mang duoi dang JSON; dung jq cua chinh anh Keycloak thi khong co,
# nen dung tay bang printf.
to_json() { printf '%s\n' "$1" | awk 'BEGIN{p=""} {printf "%s\"%s\"", p, $0; p=","} END{print ""}'; }

echo "-> ghi redirectUris + webOrigins"
kcadm update "clients/$id" -r "$REALM" \
  -s "redirectUris=[$(to_json "$uris")]" \
  -s "webOrigins=[$(to_json "$origins")]"

echo "-> doc lai de chac"
kcadm get "clients/$id" -r "$REALM" --fields clientId,publicClient,redirectUris,webOrigins

# PKCE: client cong khai khong co secret, nen ai chan duoc authorization code
# deu doi duoc token. Tren dien thoai dieu do that hon han tren web, vi code
# quay ve qua deep link ma mot ung dung khac cung co the dang ky cung scheme.
# Bat S256 o phia Keycloak nghia la Keycloak TU CHOI moi yeu cau khong kem
# code_challenge — khong con phu thuoc vao viec app nho gui.
echo "-> buoc PKCE S256"
kcadm update "clients/$id" -r "$REALM" \
  -s 'attributes."pkce.code.challenge.method"=S256'

echo "Xong. App dien thoai dang nhap duoc qua xaynha://dang-nhap."
