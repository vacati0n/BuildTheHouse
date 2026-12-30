#!/usr/bin/env bash
# Sinh khoá RSA để XayNha.Identity.Api ký token, rồi ghi vào infra/.env.
#
# KHOÁ NÀY KHÔNG BAO GIỜ ĐƯỢC COMMIT. infra/.env đã nằm trong .gitignore, và
# đó là lý do khoá đi vào đó chứ không vào appsettings.json.
#
# Khoá sinh ở đây chỉ dành cho máy lập trình. Môi trường thật thì khoá phải
# nằm trong kho bí mật (Azure Key Vault), và nên xoay định kỳ — ngày xoay chỉ
# cần khởi động lại Identity.Api, vì Expenses và Planning lấy khoá công khai
# qua JWKS chứ không giữ bản sao nào.
#
# Dùng:  bash infra/sinh-khoa-jwt.sh
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=infra/.env
[ -f "$ENV_FILE" ] || { echo "Thieu $ENV_FILE — chep tu infra/.env.example truoc"; exit 1; }

if grep -q '^JWT_PRIVATE_KEY_PEM=' "$ENV_FILE"; then
  echo "Da co JWT_PRIVATE_KEY_PEM trong $ENV_FILE."
  echo "Doi khoa moi thi xoa dong do roi chay lai — nho rang moi token dang song se bi tu choi."
  exit 0
fi

# 2048 bit là mức tối thiểu mà KhoaKyJwt chấp nhận. Dùng 3072 cho rộng tay:
# khoá này ký thứ mở được toàn bộ sổ chi, mà chi phí ký thì không đáng kể so
# với một lần băm mật khẩu.
PEM=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null)

# Gói xuống một dòng với "\n" theo kiểu lập trình: file .env đọc bằng `set -a;
# . ./infra/.env` nên một giá trị nhiều dòng sẽ làm hỏng cả file.
# KhoaKyJwt.DocTuPem mở lại dấu xuống dòng trước khi nhập khoá.
MOT_DONG=$(printf '%s' "$PEM" | awk 'BEGIN{ORS="\\n"} {print}')

{
  echo ""
  echo "# --- Khoa ky JWT cua XayNha.Identity.Api ----------------------------"
  echo "# Sinh boi infra/sinh-khoa-jwt.sh. KHONG commit, khong gui qua chat."
  echo "JWT_PRIVATE_KEY_PEM=\"$MOT_DONG\""
} >> "$ENV_FILE"

echo "Da ghi JWT_PRIVATE_KEY_PEM vao $ENV_FILE (khong in ra day)."
