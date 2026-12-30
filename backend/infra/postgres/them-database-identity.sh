#!/usr/bin/env bash
# Tạo database xaynha_identity trên một Postgres ĐANG CHẠY.
#
# Vì sao cần script riêng: init-databases.sh chỉ chạy đúng một lần, lúc
# Postgres khởi tạo volume. Volume trên máy này đã khởi tạo từ lâu và đang giữ
# dữ liệu thật của Keycloak, Expenses và Planning. Cách duy nhất để
# init-databases.sh chạy lại là xoá volume — tức là xoá sạch ba database đó.
#
# Script này chỉ THÊM. Nó không đụng tới database nào đang có, và chạy lại lần
# nữa cũng không sao.
set -euo pipefail
cd "$(dirname "$0")/../.."

[ -f infra/.env ] || { echo "Thieu infra/.env — chep tu infra/.env.example"; exit 1; }
set -a; . ./infra/.env; set +a

DB=xaynha_identity

da_co=$(docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" xaynha-postgres \
  psql -U "$POSTGRES_USER" -d postgres -tAc \
  "SELECT 1 FROM pg_database WHERE datname = '$DB'")

if [ "$da_co" = "1" ]; then
  echo "  $DB da co san, khong lam gi."
  exit 0
fi

docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" xaynha-postgres \
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE $DB"

echo "  da tao $DB"
