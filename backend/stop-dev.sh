#!/usr/bin/env bash
# Dừng đúng bốn service do run-dev.sh khởi động.
#
# `dotnet run` đẻ ra một tiến trình con chạy ứng dụng thật, nên giết tiến trình
# cha là chưa đủ: con vẫn sống, vẫn giữ cổng và vẫn khoá file DLL khiến lần
# build sau báo "file is locked". Vì vậy tìm theo CỔNG đang nghe, và chỉ bốn
# cổng của mình — không đụng tới dotnet nào khác trên máy.
#
# 8003 là service xác thực. Cổng 8080 (Keycloak) KHÔNG có trong danh sách và
# không được thêm vào: Keycloak chạy trong Docker và app web của chủ nhà đang
# dùng nó hằng ngày.
set -uo pipefail
cd "$(dirname "$0")"

for port in 8000 8001 8002 8003; do
  pids=$(netstat -ano -p tcp 2>/dev/null \
    | grep -E "LISTENING" \
    | grep -E "[:.]${port}[[:space:]]" \
    | awk '{print $NF}' | tr -d '\r' | sort -u)
  for pid in $pids; do
    [ -z "$pid" ] && continue
    taskkill //PID "$pid" //F >/dev/null 2>&1 && echo "  da dung cong $port (pid $pid)"
  done
done

for f in .logs/*.pid; do
  [ -e "$f" ] || continue
  pid=$(cat "$f")
  kill "$pid" 2>/dev/null || true
  rm -f "$f"
done
