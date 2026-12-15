#!/usr/bin/env bash
# Kiểm tra đầu-cuối: mỗi lớp bảo mật phải THẬT SỰ chặn, không chỉ có mặt trong mã.
set -uo pipefail
cd "$(dirname "$0")"
set -a; . ./infra/.env; set +a

KC=http://localhost:8080/realms/xaynha/protocol/openid-connect/token
EXP=http://localhost:8001
PLAN=http://localhost:8002
GW=http://localhost:8000

pass=0; fail=0
check() { # mo_ta  mong_doi  thuc_te
  if [ "$2" = "$3" ]; then printf "  [OK]   %-52s %s\n" "$1" "$3"; pass=$((pass+1))
  else printf "  [SAI]  %-52s mong %s, nhan %s\n" "$1" "$2" "$3"; fail=$((fail+1)); fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
utok() { curl -s -X POST "$KC" -d client_id=xaynha-dev-cli -d grant_type=password \
  -d username="$1" --data-urlencode "password=$2" \
  | python -c "import sys,json;print(json.load(sys.stdin).get('access_token',''))"; }

OWNER=$(utok chunha "$DEV_OWNER_PASSWORD")
VIEWER=$(utok khach "$DEV_VIEWER_PASSWORD")
SVC=$(curl -s -X POST "$KC" -d client_id=planning-worker -d grant_type=client_credentials \
  --data-urlencode "client_secret=$PLANNING_WORKER_SECRET" \
  | python -c "import sys,json;print(json.load(sys.stdin).get('access_token',''))")
[ -z "$OWNER$VIEWER$SVC" ] && { echo "Khong lay duoc token"; exit 1; }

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
echo "3. Audience: token cap cho API nay khong dung o API kia"
check "token may -> expenses (dung aud)" 200 "$(code -H "Authorization: Bearer $SVC" $EXP/expenses)"
check "token may -> planning (sai aud)"  401 "$(code -H "Authorization: Bearer $SVC" $PLAN/plan)"

echo
echo "4. Phan quyen theo vai tro"
check "nguoi xem DOC expenses"           200 "$(code -H "Authorization: Bearer $VIEWER" $EXP/expenses)"
check "nguoi xem GHI expenses -> cam"    403 "$(code -X POST -H "Authorization: Bearer $VIEWER" -H 'Content-Type: application/json' -d '{}' $EXP/expenses)"
check "nguoi xem xac nhan mua -> cam"    403 "$(code -X POST -H "Authorization: Bearer $VIEWER" "$PLAN/plan/$(python -c 'import uuid;print(uuid.uuid4())')/confirm-purchase")"
check "chu nha DOC expenses"             200 "$(code -H "Authorization: Bearer $OWNER" $EXP/expenses)"

echo
echo "5. Header bao mat"
h=$(curl -s -D- -o /dev/null -H "Authorization: Bearer $OWNER" $EXP/expenses)
check "X-Content-Type-Options: nosniff"  1 "$(echo "$h" | grep -ci 'x-content-type-options: nosniff')"
check "X-Frame-Options: DENY"            1 "$(echo "$h" | grep -ci 'x-frame-options: DENY')"
check "Cache-Control: no-store"          1 "$(echo "$h" | grep -ci 'cache-control:.*no-store')"
check "Khong lo header Server"           0 "$(echo "$h" | grep -ci '^server:')"

echo
echo "6. Kiem tra du lieu dau vao"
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
echo "7. Chong ghi trung"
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
  --data-binary "@$BODY" \
  | python -c "import sys,json;print(json.load(sys.stdin).get('id',''))")
r2=$(curl -s -X POST "$EXP/expenses" -H "Authorization: Bearer $OWNER" \
  -H 'Content-Type: application/json; charset=utf-8' -H "Idempotency-Key: $KEY" \
  --data-binary "@$BODY" \
  | python -c "import sys,json;print(json.load(sys.stdin).get('id',''))")
rm -f "$BODY"
check "lan dau tao duoc ban ghi"         1 "$([ -n "$r1" ] && echo 1 || echo 0)"
check "gui lai cung khoa -> cung ban ghi" "$r1" "$r2"
n=$(MSYS_NO_PATHCONV=1 docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" xaynha-postgres \
  psql -U "$POSTGRES_USER" -d xaynha_expenses -tAc \
  "SELECT count(*) FROM expenses WHERE \"IdempotencyKey\"='$KEY';" | tr -d '\r ')
check "trong co so du lieu chi co 1 dong" 1 "$n"

echo
echo "8. Nguoi ghi lay tu token, khong lay tu than request"
who=$(curl -s -X POST "$EXP/expenses" -H "Authorization: Bearer $OWNER" \
  -H 'Content-Type: application/json' \
  -d "{\"itemId\":\"$ITEM\",\"description\":\"Thu gan tran\",\"amount\":1000,\"createdBy\":\"ke-gia-mao\"}" \
  | python -c "import sys,json;print(json.load(sys.stdin).get('createdBy',''))")
check "createdBy trong JSON bi bo qua"   "chunha" "$who"

echo
echo "=========== $pass dung, $fail sai ==========="
[ "$fail" -eq 0 ]
