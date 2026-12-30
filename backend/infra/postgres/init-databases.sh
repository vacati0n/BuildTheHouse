#!/bin/bash
# Tạo mỗi service một cơ sở dữ liệu riêng, chạy đúng một lần lúc Postgres
# khởi tạo volume lần đầu. Xoá volume thì script này chạy lại.
#
# xaynha_identity là database của service xác thực. Nó KHÔNG dùng chung với
# xaynha_expenses: bảng người dùng là bảng nhạy cảm nhất hệ thống, để nó nằm
# cạnh bảng khoản chi nghĩa là một lỗi đọc dữ liệu ở phần sổ chi cũng với tới
# được băm mật khẩu.
#
# Volume hiện tại ĐÃ khởi tạo rồi, nên thêm dòng vào đây không đủ: script này
# sẽ không chạy lại. Tạo database mới trên máy đang chạy bằng
#
#   bash infra/postgres/them-database-identity.sh
#
# Xoá volume để script này chạy lại là mất sạch dữ liệu của Keycloak và của
# hai service kia — đừng làm.
set -euo pipefail

for db in xaynha_expenses xaynha_planning xaynha_identity keycloak; do
  echo "  tao co so du lieu: $db"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-SQL
    CREATE DATABASE $db;
SQL
done
