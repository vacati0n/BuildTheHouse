#!/bin/bash
# Tạo mỗi service một cơ sở dữ liệu riêng, chạy đúng một lần lúc Postgres
# khởi tạo volume lần đầu. Xoá volume thì script này chạy lại.
set -euo pipefail

for db in xaynha_expenses xaynha_planning keycloak; do
  echo "  tao co so du lieu: $db"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-SQL
    CREATE DATABASE $db;
SQL
done
