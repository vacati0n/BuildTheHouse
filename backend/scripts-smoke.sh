#!/usr/bin/env bash
# Kiểm tra đầu-cuối: mỗi lớp bảo mật phải THẬT SỰ chặn, không chỉ có mặt trong mã.
#
# Token lấy từ XayNha.Identity.Api (cổng 8003), không còn lấy từ Keycloak.
# Keycloak vẫn chạy và app web vẫn dùng nó — script này không đụng tới.
set -uo pipefail
cd "$(dirname "$0")"
set -a; . ./infra/.env; set +a

ID=http://localhost:8003
EXP=http://localhost:8001
PLAN=http://localhost:8002
GW=http://localhost:8000

# Hai tài khoản thử. Tài khoản ĐẦU TIÊN của hệ thống tự thành chủ nhà, nên
# thứ tự đăng ký dưới đây quan trọng ở lần chạy đầu trên một database trống.
OWNER_EMAIL=chunha@xaynha.local
VIEWER_EMAIL=khach@xaynha.local

pass=0; fail=0
check() { # mo_ta  mong_doi  thuc_te
  if [ "$2" = "$3" ]; then printf "  [OK]   %-52s %s\n" "$1" "$3"; pass=$((pass+1))
  else printf "  [SAI]  %-52s mong %s, nhan %s\n" "$1" "$2" "$3"; fail=$((fail+1)); fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

# Thân JSON dựng bằng python rồi gửi bằng --data-binary. Mật khẩu hay có ký tự
# mà shell diễn giải, và Git Bash còn đổi bảng mã của chuỗi truyền qua -d.
json() { python -c "
import json,sys
print(json.dumps(dict(zip(sys.argv[1::2], sys.argv[2::2])), ensure_ascii=False))
" "$@"; }

lay() { python -c "import sys,json;print(json.load(sys.stdin).get('$1',''))"; }

dang_ky() { # email  mat_khau -> ma HTTP (200 moi, 400 da co san)
  curl -s -o /dev/null -w '%{http_code}' -X POST "$ID/identity/dang-ky" \
    -H 'Content-Type: application/json; charset=utf-8' \
    --data-binary "$(json email "$1" matKhau "$2")"
}

dang_nhap() { # email  mat_khau -> access_token
  curl -s -X POST "$ID/identity/dang-nhap" \
    -H 'Content-Type: application/json; charset=utf-8' \
    --data-binary "$(json email "$1" matKhau "$2")" | lay accessToken
}

echo
echo "0. Dung tai khoan thu (chay lai lan nua thi bo qua)"
dang_ky "$OWNER_EMAIL"  "$DEV_OWNER_PASSWORD"  > /dev/null
dang_ky "$VIEWER_EMAIL" "$DEV_VIEWER_PASSWORD" > /dev/null

OWNER=$(dang_nhap "$OWNER_EMAIL" "$DEV_OWNER_PASSWORD")
[ -z "$OWNER" ] && { echo "Khong dang nhap duoc tai khoan chu nha — Identity.Api co dang chay khong?"; exit 1; }

# Gán vai trò người xem. Chỉ chủ nhà gọi được endpoint này; gọi lại lần nữa
# không sao vì nó đặt lại toàn bộ danh sách vai trò.
VIEWER_ID=$(curl -s -X POST "$ID/identity/dang-nhap" \
  -H 'Content-Type: application/json; charset=utf-8' \
  --data-binary "$(json email "$VIEWER_EMAIL" matKhau "$DEV_VIEWER_PASSWORD")" \
  | lay accessToken \
  | python -c "
import sys,json,base64
t=sys.stdin.read().strip().split('.')
if len(t)<2: print(''); raise SystemExit
p=t[1]; p+='='*(-len(p)%4)
print(json.loads(base64.urlsafe_b64decode(p)).get('sub',''))
")

curl -s -o /dev/null -X PUT "$ID/identity/nguoi-dung/$VIEWER_ID/vai-tro" \
  -H "Authorization: Bearer $OWNER" -H 'Content-Type: application/json' \
  -d '{"vaiTro":["viewer"]}'

# Đăng nhập LẠI sau khi gán vai trò: token cũ phát ra trước đó chưa có vai trò.
VIEWER=$(dang_nhap "$VIEWER_EMAIL" "$DEV_VIEWER_PASSWORD")
[ -z "$VIEWER" ] && { echo "Khong dang nhap duoc tai khoan nguoi xem"; exit 1; }

echo
echo "1. Khong co token thi khong vao duoc gi"
check "GET /expenses khong token"        401 "$(code $EXP/expenses)"
check "GET /plan khong token"            401 "$(code $PLAN/plan)"
check "POST /expenses khong token"       401 "$(code -X POST $EXP/expenses)"
check "qua gateway, khong token"         401 "$(code $GW/api/expenses)"
check "/health van mo (bo dieu phoi goi)" 200 "$(code $EXP/health)"

echo
echo "2. Token hong hoac bi sua thi bi tu choi"
check "token bia dat"                    401 "$(code -H 'Authorization: Bearer khong-phai-token' $EXP/expenses)"
check "token bi doi chu ky"              401 "$(code -H "Authorization: Bearer ${OWNER%?}X" $EXP/expenses)"

echo
echo "3. Cua vao mo, phan con lai dong"
# /api/identity la cua vao nen khong doi dang nhap; moi tuyen khac thi co.
check "gateway cho qua /api/identity"    200 "$(code $GW/api/identity/.well-known/jwks.json)"
check "JWKS mo cho moi nguoi"            200 "$(code $ID/.well-known/jwks.json)"
check "discovery mo cho moi nguoi"       200 "$(code $ID/.well-known/openid-configuration)"
check "/identity/toi doi dang nhap"      401 "$(code $ID/identity/toi)"

echo
echo "4. Phan quyen theo vai tro"
check "nguoi xem DOC expenses"           200 "$(code -H "Authorization: Bearer $VIEWER" $EXP/expenses)"
check "nguoi xem GHI expenses -> cam"    403 "$(code -X POST -H "Authorization: Bearer $VIEWER" -H 'Content-Type: application/json' -d '{}' $EXP/expenses)"
check "nguoi xem xac nhan mua -> cam"    403 "$(code -X POST -H "Authorization: Bearer $VIEWER" "$PLAN/plan/$(python -c 'import uuid;print(uuid.uuid4())')/confirm-purchase")"
check "nguoi xem gan vai tro -> cam"     403 "$(code -X PUT -H "Authorization: Bearer $VIEWER" -H 'Content-Type: application/json' -d '{"vaiTro":["owner"]}' "$ID/identity/nguoi-dung/$VIEWER_ID/vai-tro")"
check "chu nha DOC expenses"             200 "$(code -H "Authorization: Bearer $OWNER" $EXP/expenses)"

echo
echo "5. Refresh token xoay vong va phat hien tai dung"
R1=$(curl -s -X POST "$ID/identity/dang-nhap" \
  -H 'Content-Type: application/json; charset=utf-8' \
  --data-binary "$(json email "$OWNER_EMAIL" matKhau "$DEV_OWNER_PASSWORD")" | lay refreshToken)
R2=$(curl -s -X POST "$ID/identity/lam-moi" -H 'Content-Type: application/json' \
  --data-binary "$(json refreshToken "$R1")" | lay refreshToken)
check "lam moi ra token khac"            1 "$([ -n "$R2" ] && [ "$R1" != "$R2" ] && echo 1 || echo 0)"
check "dung lai token cu -> tu choi"     401 "$(code -X POST "$ID/identity/lam-moi" -H 'Content-Type: application/json' --data-binary "$(json refreshToken "$R1")")"
# Va day la phan quan trong: token moi — thu nguoi dung that dang cam — cung
# phai chet theo, vi khong biet trong hai ben ai la ke trom.
check "ca chuoi bi huy theo"             401 "$(code -X POST "$ID/identity/lam-moi" -H 'Content-Type: application/json' --data-binary "$(json refreshToken "$R2")")"

echo
echo "6. Chong do mat khau"
# Dung mot tai khoan VUT DI, sinh moi moi lan chay. Khoa tai khoan keo dai 15
# phut, nen thu tren chunha hay khach thi lan chay sau trong vong 15 phut se
# hong ngay tu buoc 0 — va hong vi chinh script nay, khong phai vi app.
BIA_EMAIL="thu-khoa-$(date +%s)@xaynha.local"
dang_ky "$BIA_EMAIL" "$DEV_VIEWER_PASSWORD" > /dev/null
SAI=$(json email "$BIA_EMAIL" matKhau "chac-chan-sai-Aa1!")
for _ in 1 2 3 4; do
  curl -s -o /dev/null -X POST "$ID/identity/dang-nhap" \
    -H 'Content-Type: application/json; charset=utf-8' --data-binary "$SAI"
done
check "lan sai thu nam -> khoa tai khoan" 423 "$(code -X POST "$ID/identity/dang-nhap" -H 'Content-Type: application/json; charset=utf-8' --data-binary "$SAI")"
check "mat khau dung cung khong vao duoc" 423 "$(code -X POST "$ID/identity/dang-nhap" -H 'Content-Type: application/json; charset=utf-8' --data-binary "$(json email "$BIA_EMAIL" matKhau "$DEV_VIEWER_PASSWORD")")"

echo
echo "7. Header bao mat"
h=$(curl -s -D- -o /dev/null -H "Authorization: Bearer $OWNER" $EXP/expenses)
check "X-Content-Type-Options: nosniff"  1 "$(echo "$h" | grep -ci 'x-content-type-options: nosniff')"
check "X-Frame-Options: DENY"            1 "$(echo "$h" | grep -ci 'x-frame-options: DENY')"
check "Cache-Control: no-store"          1 "$(echo "$h" | grep -ci 'cache-control:.*no-store')"
check "Khong lo header Server"           0 "$(echo "$h" | grep -ci '^server:')"

echo
echo "8. Kiem tra du lieu dau vao"
ITEM=$(curl -s -H "Authorization: Bearer $OWNER" "$EXP/expenses?pageSize=1" >/dev/null; \
  MSYS_NO_PATHCONV=1 docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" xaynha-postgres \
  psql -U "$POSTGRES_USER" -d xaynha_expenses -tAc "SELECT \"Id\" FROM items WHERE \"Code\"='3.3';" | tr -d '\r')
post() { curl -s -o /dev/null -w '%{http_code}' -X POST "$EXP/expenses" \
  -H "Authorization: Bearer $OWNER" -H 'Content-Type: application/json' "$@"; }
check "so tien am (khoan thuong)"        400 "$(post -d "{\"itemId\":\"$ITEM\",\"description\":\"thu\",\"amount\":-5000}")"
check "so tien vo ly (1 nghin ty)"       400 "$(post -d "{\"itemId\":\"$ITEM\",\"description\":\"thu\",\"amount\":2000000000000}")"
check "thieu dien giai"                  400 "$(post -d "{\"itemId\":\"$ITEM\",\"description\":\"\",\"amount\":5000}")"
check "hang muc khong co that"           400 "$(post -d "{\"itemId\":\"$(python -c 'import uuid;print(uuid.uuid4())')\",\"description\":\"thu\",\"amount\":5000}")"
check "ngay o tuong lai"                 400 "$(post -d "{\"itemId\":\"$ITEM\",\"description\":\"thu\",\"amount\":5000,\"date\":\"2099-01-01\"}")"
check "chua co gia ma bao da tra"        400 "$(post -d "{\"itemId\":\"$ITEM\",\"description\":\"thu\",\"amount\":null,\"status\":0}")"

echo
echo "9. Chong ghi trung"
KEY="thu-nghiem-$(date +%s)"
# Thân request ghi ra FILE rồi gửi bằng --data-binary. Truyền thẳng chuỗi tiếng
# Việt qua -d thì Git Bash chuyển nó sang bảng mã của Windows và máy chủ nhận
# được JSON hỏng — request thất bại vì lý do chẳng liên quan tới thứ đang kiểm.
BODY=$(mktemp)
python -c "
import json,sys
json.dump({'itemId':sys.argv[1],'description':'Đèn ốp trần phòng khách','amount':2500000},
          open(sys.argv[2],'w',encoding='utf-8'), ensure_ascii=False)
" "$ITEM" "$BODY"
r1=$(curl -s -X POST "$EXP/expenses" -H "Authorization: Bearer $OWNER" \
  -H 'Content-Type: application/json; charset=utf-8' -H "Idempotency-Key: $KEY" \
  --data-binary "@$BODY" | lay id)
r2=$(curl -s -X POST "$EXP/expenses" -H "Authorization: Bearer $OWNER" \
  -H 'Content-Type: application/json; charset=utf-8' -H "Idempotency-Key: $KEY" \
  --data-binary "@$BODY" | lay id)
rm -f "$BODY"
check "lan dau tao duoc ban ghi"         1 "$([ -n "$r1" ] && echo 1 || echo 0)"
check "gui lai cung khoa -> cung ban ghi" "$r1" "$r2"
n=$(MSYS_NO_PATHCONV=1 docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" xaynha-postgres \
  psql -U "$POSTGRES_USER" -d xaynha_expenses -tAc \
  "SELECT count(*) FROM expenses WHERE \"IdempotencyKey\"='$KEY';" | tr -d '\r ')
check "trong co so du lieu chi co 1 dong" 1 "$n"

echo
echo "10. Nguoi ghi lay tu token, khong lay tu than request"
who=$(curl -s -X POST "$EXP/expenses" -H "Authorization: Bearer $OWNER" \
  -H 'Content-Type: application/json' \
  -d "{\"itemId\":\"$ITEM\",\"description\":\"Thu gan tran\",\"amount\":1000,\"createdBy\":\"ke-gia-mao\"}" \
  | lay createdBy)
# Danh tinh hien thi gio la email, khong con la "chunha" kieu Keycloak:
# preferred_username cua token moi la email dang nhap.
check "createdBy trong JSON bi bo qua"   "$OWNER_EMAIL" "$who"

echo
echo "=========== $pass dung, $fail sai ==========="
[ "$fail" -eq 0 ]
