#!/usr/bin/env bash
# Chạy bốn service trên máy, lấy bí mật từ infra/.env.
#
# Chuỗi kết nối KHÔNG nằm trong appsettings.json vì nó chứa mật khẩu. ASP.NET
# Core đọc biến môi trường "ConnectionStrings__Ten" thành cấu hình
# "ConnectionStrings:Ten", nên không cần file cấu hình nào chứa bí mật cả.
set -euo pipefail
cd "$(dirname "$0")"

[ -f infra/.env ] || { echo "Thieu infra/.env — chep tu infra/.env.example"; exit 1; }
set -a; . ./infra/.env; set +a

# Mã hoá URL cho phần đi vào URI của RabbitMQ. Mật khẩu hay có ký tự như
# "#", "@", "/", ":" — "#" mở đầu phần fragment nên amqp://u:pa#ss@host:5672
# bị cắt mất cả cổng, và lỗi báo ra là "Invalid port specified", chẳng liên
# quan gì tới mật khẩu. Chuỗi kết nối Postgres dùng dấu chấm phẩy nên không
# cần mã hoá.
urlenc() { python -c "import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=''))" "$1"; }

PG="Host=localhost;Port=5433;Username=${POSTGRES_USER};Password=${POSTGRES_PASSWORD}"
export ConnectionStrings__Expenses="${PG};Database=xaynha_expenses"
export ConnectionStrings__Planning="${PG};Database=xaynha_planning"
export ConnectionStrings__Identity="${PG};Database=xaynha_identity"
export ConnectionStrings__RabbitMq="amqp://$(urlenc "$RABBITMQ_USER"):$(urlenc "$RABBITMQ_PASSWORD")@localhost:5672"
export ASPNETCORE_ENVIRONMENT=Development

# Khoá ký JWT. Không có nó thì Identity.Api cố ý không khởi động — dừng ngay
# ở đây với một câu đọc được, thay vì để service chết lặng trong .logs/.
if [ -z "${JWT_PRIVATE_KEY_PEM:-}" ]; then
  echo "Thieu JWT_PRIVATE_KEY_PEM trong infra/.env — chay: bash infra/sinh-khoa-jwt.sh"
  exit 1
fi
export Jwt__PrivateKeyPem="$JWT_PRIVATE_KEY_PEM"

# Đường Microsoft: để trống cả ba thì tắt hẳn, service vẫn chạy bằng mật khẩu.
export Entra__TenantId="${ENTRA_TENANT_ID:-}"
export Entra__ClientId="${ENTRA_CLIENT_ID:-}"
export Entra__ClientSecret="${ENTRA_CLIENT_SECRET:-}"
export Entra__Instance="${ENTRA_INSTANCE:-https://login.microsoftonline.com/}"

mkdir -p .logs

# Build MỘT LẦN trước khi chạy. Bốn lệnh `dotnet run` song song sẽ cùng build
# XayNha.Shared và XayNha.Contracts, rồi tranh nhau ghi vào cùng thư mục obj —
# lệnh thua cuộc chết với "Cannot open ... .pdb for writing", và service đó
# lặng lẽ không khởi động.
echo "  -> build mot lan"
if ! dotnet build -v q --nologo > .logs/build.log 2>&1; then
  echo "BUILD HONG — xem .logs/build.log"
  tail -20 .logs/build.log
  exit 1
fi

start() {
  local name=$1 proj=$2 port=$3
  echo "  -> $name tren cong $port"
  ASPNETCORE_URLS="http://localhost:$port" \
    dotnet run --project "$proj" --no-build --no-launch-profile > ".logs/$name.log" 2>&1 &
  echo $! > ".logs/$name.pid"
}

# Identity khởi động TRƯỚC ba cái kia: hai service nghiệp vụ lấy khoá công
# khai từ nó qua JWKS. Chúng không chết nếu nó chưa sẵn sàng — JwtBearer lấy
# khoá ở request đầu tiên chứ không phải lúc khởi động — nhưng request đầu
# tiên sẽ hỏng, và đó là thứ người ta mất nửa tiếng để hiểu.
start identity src/XayNha.Identity.Api 8003
start expenses src/XayNha.Expenses.Api 8001
start planning src/XayNha.Planning.Api 8002
start gateway  src/XayNha.Gateway      8000

echo "Da khoi dong. Nhat ky trong backend/.logs/, dung lai bang: bash stop-dev.sh"
