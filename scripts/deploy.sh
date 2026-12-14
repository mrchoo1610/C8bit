#!/usr/bin/env bash
set -euo pipefail

die() {
  printf 'Lỗi: %s\n' "$*" >&2
  exit 1
}

case "$*" in
  ""|--no-pull) ;;
  -h|--help)
    echo "Cách dùng: $0 [--no-pull]"
    echo "Mặc định cập nhật origin/main trước khi build. --no-pull dùng mã hiện tại."
    exit 0 ;;
  *) die "Tham số không hợp lệ. Dùng --help để xem hướng dẫn." ;;
esac

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for tool in git docker curl cmp sed; do
  command -v "$tool" >/dev/null || die "Thiếu lệnh $tool."
done
docker compose version >/dev/null || die "Cần Docker Compose."
docker info >/dev/null || die "Kiểm tra Docker Engine và quyền chạy Docker."

if [[ ${1:-} != --no-pull ]]; then
  [[ $(git branch --show-current) == main ]] || die "Hãy chuyển về nhánh main trước khi cập nhật."
  git diff --quiet HEAD -- || die "Còn thay đổi chưa commit. Hãy kiểm tra git status."
  echo "Đang cập nhật C8bit từ GitHub..."
  git pull --ff-only origin main
  [[ $(git rev-parse HEAD) == "$(git rev-parse FETCH_HEAD)" ]] ||
    die "Nhánh main có commit riêng trên máy này. Hãy kiểm tra git status."
fi

revision=$(git rev-parse --short HEAD)
echo "Đang build và chạy C8bit ($revision)..."
docker compose config --quiet
if ! docker compose up -d --build --wait --wait-timeout 120; then
  docker compose ps -a >&2 || true
  docker compose logs --tail=40 web >&2 || true
  die "Docker Compose chưa triển khai thành công."
fi

# Use the published port so C8BIT_PORT in .env is respected.
address=$(docker compose port web 80)
url="http://$address/"
curl --noproxy '*' --max-time 10 -fsS "$url" | cmp -s - index.html ||
  die "Trang chủ tại $url không khớp với bản vừa build."
version=$(sed -n 's/.*class="game-version">\([^<]*\)<.*/\1/p' index.html)
[[ -n "$version" ]] || die "Không tìm thấy phiên bản ở chân trang."
docker compose ps
printf 'Đã triển khai C8bit %s (%s) tại %s\n' "$version" "$revision" "$url"
