#!/usr/bin/env bash
# Soát xem có bí mật nào trong phần sắp commit (hoặc trong cả lịch sử).
#
# Vì sao cần script riêng: cách quét bằng tay
#
#     grep -qF "$v"
#
# HỎNG khi giá trị bắt đầu bằng dấu gạch — JWT_PRIVATE_KEY_PEM mở đầu bằng
# "-----BEGIN PRIVATE KEY-----", nên grep hiểu nó là tham số và báo lỗi cú
# pháp. Lỗi đó in ra một dòng "Usage: grep" rồi lệnh vẫn chạy tiếp và vẫn
# kết luận "sạch" — tức là nó BỎ SÓT đúng cái bí mật nặng nhất mà vẫn nói
# không sao. Đã xảy ra thật ngày 2026-12-31.
#
# Chữa bằng "--": mọi thứ sau nó là dữ liệu, không phải tham số.
#
# Dùng:  bash scripts/quet-bi-mat.sh            # quét phần đã `git add`
#        bash scripts/quet-bi-mat.sh --lich-su  # quét cả lịch sử git
set -uo pipefail
cd "$(dirname "$0")/.."

NGUON=(.env backend/infra/.env)
NGAN=8   # giá trị ngắn hơn ngần này dễ trùng chữ thường, bỏ qua

if [ "${1:-}" = "--lich-su" ]; then
  echo "Quét TOÀN BỘ lịch sử git (chậm)..."
  LAY() { git log --all -p 2>/dev/null; }
  DAU="lịch sử git"
else
  LAY() { git diff --cached 2>/dev/null; }
  DAU="phần sắp commit"
fi

NOI_DUNG=$(LAY)
so_lo=0
so_quet=0

for f in "${NGUON[@]}"; do
  [ -f "$f" ] || continue
  while IFS='=' read -r k v; do
    v=$(printf '%s' "$v" | tr -d '"'\''\r')
    [ -z "$v" ] && continue
    [ ${#v} -lt $NGAN ] && continue
    so_quet=$((so_quet + 1))
    # Khoá PEM dài và có xuống dòng dạng "\n"; so một đoạn giữa là đủ và
    # tránh hẳn chuyện dấu gạch ở đầu.
    if [ ${#v} -gt 200 ]; then
      v=$(printf '%s' "$v" | cut -c 200-300)
    fi
    # "--" ở đây là cả điểm của script này.
    if printf '%s' "$NOI_DUNG" | grep -qF -- "$v"; then
      echo "  !!! LỘ: $k (từ $f)"
      so_lo=$((so_lo + 1))
    fi
  done < <(grep -E "PASSWORD|SECRET|KEY|TOKEN|PEM" "$f" 2>/dev/null | grep -v "^#")
done

echo "Đã soát $so_quet giá trị trong $DAU."
if [ $so_lo -gt 0 ]; then
  echo "KHÔNG ĐƯỢC COMMIT: $so_lo giá trị bị lộ."
  exit 1
fi
echo "Sạch."
