# C8bit

## v0.4.0 · Kho dữ liệu và hồ sơ

- **P19** · Bấm **Bản đồ** để chuyển giữa **Cơ quan** và **Kho dữ liệu** trước khi bắt đầu. Kho dữ liệu dùng khung 5 tầng hiện có, mở thêm lối đi và thay đổi môi trường. Trên mỗi tầng, đến chấm xanh nhấp nháy trên bản đồ nhỏ để lấy hồ sơ, dọn tầng rồi tới cầu thang. Tiếp tục ván giữ nguyên bản đồ.
- **P20** · **Hồ sơ** lưu 30 ván gần nhất, tổng ván, số lần thắng, số con tin đã cứu và 5 thành tích trong trình duyệt. Tài khoản không đồng bộ dữ liệu này hoặc ván đang chơi.
- **P21** · Mưa trên menu tôn trọng chế độ giảm chuyển động của thiết bị. Kho dữ liệu có đèn tủ máy, tiếng quạt và âm báo thu thập. Dùng cài đặt âm lượng hoặc tắt tiếng để điều chỉnh.
- **P22** · Mở game qua HTTPS hoặc localhost. Chờ dòng **Có thể chơi ngoại tuyến** trước khi ngắt mạng. Khi cập nhật, mở lại lúc có mạng rồi đóng tất cả tab và cửa sổ C8bit để bản mới kích hoạt. Trình duyệt có thể dọn bộ nhớ đệm nếu thiếu dung lượng.
- **P23** · Trong **Hồ sơ**, đăng ký hoặc đăng nhập, chọn bản đồ và độ khó rồi bấm **Đăng kỷ lục**. Chỉ gửi ván thắng tốt nhất phù hợp trong lịch sử hiện có. Top 20 xếp theo số sao giảm dần rồi thời gian tăng dần. Tên, sao và thời gian được công khai. Kết quả do trình duyệt báo, chưa xác minh bằng mô phỏng trên server. Không có khôi phục mật khẩu qua email.

### Dịch vụ tài khoản

Compose chạy dịch vụ Node.js 24 nội bộ. Caddy chuyển tiếp `/api/*` tới dịch vụ này. Mặc định `PUBLIC_ORIGIN=https://c8bit.mimehub.top`. Chỉ đổi trong `.env` nếu dùng tên miền khác, không thêm dấu gạch chéo cuối. Khi thử Compose trên máy cá nhân có thể dùng `PUBLIC_ORIGIN=http://127.0.0.1:8137`. Server Python chỉ phục vụ phần chơi offline.

SQLite lưu trong volume `accounts` của Compose. Giữ volume khi cập nhật. Lệnh `docker compose down -v` sẽ xóa tài khoản và điểm. Khi sao lưu, dừng dịch vụ api, sao chép thư mục `/data` trong container api sang nơi lưu trữ riêng rồi khởi động lại api. Phiên đăng nhập có hạn 7 ngày.

**v0.3.1 · P18** — Chọn **Cài đặt → Độ khó ván mới** trước khi bắt đầu. Lựa chọn được lưu trên trình duyệt. Khi tiếp tục hoặc chơi lại tầng, game giữ mức của ván hiện tại. Ván từ v0.3.0 dùng mức Thường.

| Độ khó | Sát thương đội nhận | HP hồi mỗi người khi lên tầng |
|---|---:|---:|
| Dễ | 60% | 45 |
| Thường (mặc định) | 100% | 25 |
| Khó | 125% | 10 |

Hồi máu chỉ áp dụng cho thành viên còn sống và không vượt HP tối đa. Màn hình tạm dừng và kết quả hiển thị độ khó của ván.

**v0.3.0 · P16 và P17**

- Trong **Cài đặt**, chọn cỡ nút (100–125%), khoảng cách thêm từ mép phải (0, 24 hoặc 48 px) và độ nhạy hai cần (70–130%). Game tự giới hạn kích thước và khoảng cách trên màn hình hẹp.
- Chọn **Tiếp tục F…** ở menu chính để trở lại ván đang chơi. Một ván được lưu trên mỗi trình duyệt tại cùng địa chỉ web. Game lưu khi bắt đầu, mỗi 10 giây chơi, sau chuyển tầng, khi tạm dừng và khi ẩn trang. Khi đóng đột ngột có thể mất phần chưa lưu. Hãy tạm dừng trước khi thoát.
- **Bắt đầu** hỏi trước khi thay ván đã lưu. Thắng hoặc thua sẽ xóa ván. Dữ liệu không đồng bộ giữa các máy. Xóa dữ liệu trang web cũng xóa ván. Khi trình duyệt chặn lưu trữ, game chỉ giữ ván trong bộ nhớ của trang.

Game bắn súng chiến thuật góc nhìn từ trên xuống (pixel art 3/4). Bạn là chỉ huy đội SWAT 3 người, dọn sạch từng tầng
của một tòa nhà 5 tầng (sảnh + 4 tầng văn phòng) bị khủng bố chiếm giữ. Tác chiến trong không gian kín, có sương mù chiến
tranh, tiếng ồn thu hút kẻ địch, con tin cần giải cứu và đồng đội AI. Chạy thẳng trên trình duyệt, JavaScript thuần
(ES modules), không phụ thuộc thư viện nào.

**v0.2.3** — Trên điện thoại, **Bắt đầu** sẽ yêu cầu toàn màn hình rồi khóa màn hình ngang nếu trình duyệt hỗ trợ. Khi về menu, game nhả khóa xoay. Nếu iPhone vẫn hiện thanh công cụ, chọn **Chia sẻ → Thêm vào Màn hình chính**, bật **Mở dưới dạng ứng dụng web** nếu có rồi mở C8bit bằng biểu tượng mới. Tắt khóa hướng dọc và xoay máy nếu màn hình vẫn đứng.

**v0.2.4** — Vào **Cài đặt → Đổi phím**, chọn thao tác rồi nhấn phím mới. Esc hủy lựa chọn. **Mặc định** chỉ đặt lại bàn phím. Các phím mũi tên vẫn dùng được. Bảng mục tiêu hiển thị số địch đội đã hạ trong ván, đồng đội còn sống và số con tin đã cứu trên tầng.

Kế hoạch và đặc tả chi tiết: [docs/PLAN.md](docs/PLAN.md) (các file con trong `docs/specs/`).

## Triển khai thủ công trên Linux bằng Docker Compose

Server cần Git, Docker Engine và Docker Compose có hỗ trợ `--wait`. Cloudflare Tunnel kết nối tên miền với container web. Không cần cài web server, Node.js, npm hoặc Python trên máy Linux. Server chỉ cập nhật khi bạn chạy lệnh.

### Lần đầu

SSH vào server bằng tài khoản có quyền chạy Docker và đọc repository. Nếu đã có thư mục Git của dự án, chuyển đến thư mục đó và dùng các lệnh cập nhật ở phần tiếp theo.

```bash
docker compose version
git clone --branch main https://github.com/mrchoo1610/C8bit.git "$HOME/C8bit"
cd "$HOME/C8bit"
./scripts/deploy.sh --no-pull
```

Script dùng Bash, curl, cmp và sed. Script chờ dịch vụ `web` báo `healthy`, đối chiếu trang chủ với `index.html` rồi in phiên bản và mã commit. Nếu cổng 8137 đang được dùng, đặt `C8BIT_PORT=8138` trong tệp `.env` cùng cấp với `compose.yaml`, chạy lại script và dùng cổng mới cho tunnel.

### Cập nhật sau mỗi lần push lên main

```bash
"$HOME/C8bit/scripts/deploy.sh"
```

Thay `$HOME/C8bit` bằng đường dẫn thực tế, ví dụ `/opt/C8bit`. Nếu bản cũ chưa có script, chạy `git pull --ff-only origin main` trong thư mục dự án một lần để lấy script.

Mặc định script cập nhật bằng `git pull --ff-only origin main` trước khi build. Script dừng nếu đang ở nhánh khác hoặc có thay đổi chưa commit trong các tệp Git đang theo dõi. Dùng `--no-pull` để bỏ qua bước kiểm tra Git và cập nhật, rồi build trực tiếp mã hiện tại. Xem nhật ký trong thư mục dự án bằng `docker compose logs --tail=100 web`.

### Kết nối Cloudflare Tunnel

Trong [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/), chọn tunnel hiện có và thêm hoặc sửa **Published application** của `c8bit.mimehub.top`. Chọn dịch vụ **HTTP**. Người chơi truy cập `https://c8bit.mimehub.top/`. Máy chủ chỉ công bố cổng 8137 trên loopback.

- Nếu `cloudflared` chạy trực tiếp trên cùng máy Linux hoặc dùng mạng host, đặt đích là `http://127.0.0.1:8137`.
- Nếu `cloudflared` chạy trong container riêng trên mạng bridge do bạn tạo, đặt đích là `http://c8bit-web:80`. Cho dịch vụ game tham gia mạng của tunnel bằng cách tạo `compose.override.yaml` bên cạnh `compose.yaml` theo mẫu dưới. Thay `cloudflare` tại dòng `name` bằng tên mạng Docker hiện có của tunnel, rồi chạy lại `docker compose up -d --build --wait`. Nếu đã có cấu hình mạng dùng chung với alias `c8bit-web`, có thể giữ nguyên.

```yaml
services:
  web:
    networks:
      tunnel:
        aliases: [c8bit-web]
networks:
  tunnel:
    name: cloudflare
    external: true
```

### Kiểm tra phiên bản đang phục vụ

```bash
curl -fsS http://127.0.0.1:8137/ | grep 'class="game-version"'
curl -fsS https://c8bit.mimehub.top/ | grep 'class="game-version"'
```

Khi phát hành phiên bản mới, cập nhật `version` trong `package.json` và dòng `game-version` trong `index.html`. `npm test` sẽ báo lỗi nếu hai giá trị lệch nhau.

## Chạy khi phát triển
Cần Python 3 (server tĩnh) — ES modules không chạy được qua `file://`.
```
npm run serve        # = python scripts/serve.py  (cổng 8137, gửi Cache-Control: no-store)
```
Mở http://localhost:8137. Cổng khác: `python scripts/serve.py 9000`.
`scripts/serve.py` tắt cache để trình duyệt không giữ module cũ sau khi sửa code.
Mặc định chỉ nghe trên `127.0.0.1`. Muốn thử bằng điện thoại cùng mạng LAN: `python scripts/serve.py 8137 0.0.0.0` (khi đó máy khác trong mạng xem được thư mục dự án).

## Phát hành web

URL chính thức là `https://c8bit.mimehub.top/`. Đưa các thư mục `src/`, `icons/`, `images/` và các tệp `index.html`, `favicon.ico`, `favicon.svg`, `site.webmanifest`, `robots.txt`, `sitemap.xml` vào thư mục gốc của website. Giữ nguyên cấu trúc thư mục và bật HTTPS.

Sau khi triển khai, kiểm tra trang chủ, `/favicon.ico`, `/favicon.svg`, `/images/c8bit-share.png` và `/sitemap.xml` trên tên miền thật. Có thể gửi sitemap qua Google Search Console sau khi xác minh quyền sở hữu tên miền. Nếu chuyển tên miền, cập nhật các URL trong `index.html`, `robots.txt`, `sitemap.xml` và `tests/ui/seo.test.js` cùng lúc.

## Test
Cần Node 24 (không cần cài gói nào). Sau khi sửa game, chạy `npm run offline` và commit cả `offline.js` để cập nhật bản ngoại tuyến.
```
npm test
npm run simulate          # Kiểm tra 500 tòa nhà từ seed 1, gồm cả kết quả tầng cuối
npm run balance -- 5      # Chạy bot 5 ván từ seed 1000, mỗi ván tăng seed thêm 37
```

Sau khi chạy `npm run serve`, mở [kiểm thử trình duyệt](http://localhost:8137/tests/browser/) để kiểm tra tự động menu, chơi lại tầng và phím debug. Xem [hướng dẫn kiểm thử](docs/specs/08-testing.md) để chạy lại một seed và đọc kết quả.

## Điều khiển

### Bàn phím + chuột
- `WASD` / mũi tên — di chuyển; `Shift` — đi chậm (êm, ngắm chuẩn hơn); chuột — ngắm
- Chuột trái — bắn (giữ để bắn liên thanh; pistol phải bấm từng phát); `R` — nạp đạn (hết đạn tự nạp)
- `Q` — đổi súng; `1` carbine, `2` pistol
- `E` — mở/đóng cửa gần nhất; gần cầu thang lên (≤ 1 ô) — dùng cầu thang (đứng trên cầu thang 0,5 s cũng được)
- `G` — ném lựu đạn choáng về phía con trỏ
- `H` — ném lựu đạn nổ (frag) về phía con trỏ: ngòi 1,5 s, sát thương theo khoảng cách (tối đa 3,5 ô), tường / cửa / vật cản chắn được, **gây thương cho cả đội** (kể cả bạn); khủng bố cũng có thể ném (tầng 3–5)
- Bình chữa cháy trên tường văn phòng / sảnh: bắn trúng từ phía phòng thì nổ, tạo đám bột trắng (bán kính 3 ô, ~13 s) **che tầm nhìn** của cả hai phía (đạn vẫn xuyên qua); thùng gỗ / bàn bắn trúng thì văng mảnh gỗ
- `F` — lệnh đội: đổi giữa BÁM THEO và GIỮ VỊ TRÍ
- `M` — bật/tắt âm thanh; `Esc` / `P` — tạm dừng (menu: TIẾP TỤC / CHƠI LẠI TẦNG / CÀI ĐẶT / VỀ MENU)
- Trong menu: `W`/`S`/mũi tên chọn (rê chuột cũng chọn), `A`/`D`/mũi tên trái-phải chỉnh thanh trượt/lựa chọn, `Enter`/`Space` xác nhận, `Esc` quay lại
- Để thử nghiệm, mở [chế độ debug](http://localhost:8137/?debug=1). Phím `` ` `` bật hoặc tắt bảng debug. Khi bảng đang bật và đang chơi, `N` tạo ván mới, `F1`–`F5` nhảy tầng. Ván đã nhảy tầng không được xếp sao, kể cả sau khi chơi lại tầng.
- **Chơi lại tầng** khôi phục trạng thái đội, vật phẩm và thống kê lúc vào tầng, bao gồm phần thưởng vừa nhận. Thời gian đã chơi vẫn được tính.

### Cảm ứng (điện thoại)
Hiện khi `(pointer: coarse)` hoặc khi chạm lần đầu.
- Nửa trái: cần di chuyển nổi (đẩy nhẹ < 50% = đi nhẹ, mạnh = chạy).
- Nửa phải: cần ngắm nổi, đẩy > 60% = bắn (pistol: thả rồi đẩy lại).
- Nút (biểu tượng + nhãn bitmap, ≥ 48 px, rung nhẹ khi bấm nếu thiết bị hỗ trợ): NẠP, CỬA, CHOÁNG, NỔ (lựu đạn nổ), ĐỔI, ĐỘI, tạm dừng (góc phải trên). Tôn trọng safe-area (tai thỏ).

### Cài đặt (menu CÀI ĐẶT, từ màn hình chính hoặc tạm dừng)
Lưu trong `localStorage` khóa `c8bit.settings` (tự chuyển từ `c8bit.volume` / `c8bit.shake` / `c8bit.muted` cũ), áp dụng ngay:
âm lượng, tắt tiếng, rung màn hình, độ phóng pixel (Tự động / x2 / x3 / x4), hiện FPS, bảng màu cho người mù màu
(đỏ/xanh lá → cam/xanh dương), điều khiển cảm ứng (Tự động / Bật / Tắt), rung khi chạm.

### Kết quả
Màn hình kết quả hiển thị tổng thời gian, thời gian từng tầng, số lần hạ gục, độ chính xác, con tin cứu/mất và đồng đội còn sống. Con tin bỏ lại ở bất kỳ tầng nào, kể cả tầng cuối, đều tính là mất.

Ván thắng thông thường nhận từ 1 đến 3 sao. Mỗi điều kiện sau cộng một sao.

- Hoàn thành nhiệm vụ.
- Đạt độ chính xác từ 40% hoặc cứu toàn bộ con tin (ít nhất một người).
- Giữ đủ đồng đội và hoàn thành trong tối đa 150 giây × số tầng.

## Giao diện (HUD chiến thuật)
Sân chơi chiếm toàn màn hình; HUD là các tấm mờ ở góc: trái trên = tầng + mục tiêu (`ĐỊCH n · CON TIN a/b`, `AN TOÀN` khi sạch),
trái dưới = máu (thanh chia ô), súng, băng đạn từng viên, đạn dự trữ, flashbang (trắng) và frag (đỏ); giữa dưới = minimap khung viền + la bàn N + dãy tầng 1–5;
phải dưới = thẻ đồng đội (chân dung, máu, BÁM/GIỮ); phải trên = thông báo. Vòng nạp đạn quanh tâm ngắm.
Chữ dùng font bitmap 5×7 tự vẽ (có dấu tiếng Việt) trong `src/ui/pixel/font.js`; màu/khoảng cách trong `src/ui/theme.js`.
Ở chế độ dọc trên điện thoại, minimap chuyển từ 144 × 108 xuống 96 × 72 px khi bề rộng khả dụng dưới 368 px. Thông báo dài được ngắt dòng để tránh che mục tiêu.

## Cách thắng
1. Dọn sạch khủng bố của tầng (HUD hiện `AN TOÀN`, cầu thang lên phát sáng trên minimap).
2. Giải cứu con tin: tiến lại gần khi không có địch nhìn thấy trong 6 ô; con tin sẽ đi theo đội. Con tin chỉ tính là
   "cứu" khi cả đội rời tầng cùng nó; bắn nhầm hoặc bỏ lại = "mất".
3. Tới cầu thang lên và bấm `E`. Mỗi tầng thưởng +60 đạn dự trữ, +25 HP, +1 flashbang (tối đa 3), +1 frag (tối đa 2; bắt đầu với 1).
4. Cầu thang của tầng 5 là điểm rút trên mái: tới đó khi đã sạch địch → NHIỆM VỤ HOÀN THÀNH.
Máu về 0 → NHIỆM VỤ THẤT BẠI (có nút CHƠI LẠI). Đồng đội hy sinh là mất hẳn cho đến hết ván.

Mẹo: chạy gây tiếng ồn (bước chân 3 ô), mở cửa 5 ô, tiếng súng 18 ô — đi chậm khi gần cửa, dùng flashbang trước khi vào
phòng, chạy ngay khi thấy dấu cảnh báo đỏ (⚠ + vòng thu nhỏ) của lựu đạn nổ, đừng chạy ngang tầm nhìn của nhiều địch, dùng vật cản (COVER) và giữ đồng đội đi sau lưng.

## Chỉ điểm địch (intel)
Địch bắn vào đội (bạn hoặc đồng đội) hoặc bị đồng đội phát hiện sẽ lộ vị trí vài giây: bóng đỏ xuyên sương mù + góc ngoặc
nhấp nháy, mũi tên đỏ ở rìa màn hình nếu ngoài tầm nhìn, chấm đỏ nhấp nháy trên minimap, dấu `×` mờ nơi nhìn thấy lần cuối,
và đồng đội báo "ĐỊCH HƯỚNG N GIỜ" (kèm tiếng radio). Logic: `src/core/intel.js`; thời gian: `reveal*` / `lastKnownTtl` trong `tuning.js`.

## Cân bằng
Mọi hằng số cân bằng (độ chính xác, thời gian phản ứng, loạt đạn, tầm nhìn, cảnh báo đồng bọn, sát thương AK,
nhận biết của đồng đội) nằm trong một file: `src/core/tuning.js`. Số liệu mô phỏng: `docs/specs/04-ai.md`.

**P14c:** mỗi tầng văn phòng có một phòng Pantry (bếp) với quầy bếp và 1–2 bình gas. Bắn trúng bình gas: rò rỉ 1 giây, rồi nổ (bán kính 4 ô, nổ dây chuyền, đám cháy 6 giây). Lựu đạn nổ gần cũng kích nổ ngay. Chi tiết: `docs/specs/03-combat.md`.

## Cấu trúc
```
index.html            # điểm vào (không build)
src/core/             # logic thuần, không đụng DOM: map, AI, chiến đấu, tầng, tuning.js
src/ui/               # canvas renderer, fog, HUD (theme, layout, draw), minimap, input, màn hình, cảm ứng
src/ui/pixel/         # palette, hướng, sprite, tile atlas, font bitmap, icon (sinh bằng code)
src/services/         # âm thanh WebAudio tổng hợp, settings.js (cài đặt lưu localStorage)
src/styles/           # CSS
tests/                # test mirror src/ (core, ui, services) — node:test
scripts/serve.py      # server tĩnh no-cache cho npm run serve
scripts/simulate.js   # kiểm tra đường đi, chuyển tầng, con tin và tính sao theo seed
scripts/balance.js    # mô phỏng ván chơi bằng bot
tests/browser/        # kiểm tra luồng menu và phím debug trên trình duyệt
docs/PLAN.md          # kế hoạch + Definition of done
docs/specs/           # đặc tả từng phần (+ "Implementation notes")
```
