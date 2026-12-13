# CQB: Floor by Floor

Game bắn súng chiến thuật góc nhìn từ trên xuống (pixel art 3/4). Bạn là chỉ huy đội SWAT 3 người, dọn sạch từng tầng
của một tòa nhà 5 tầng (sảnh + 4 tầng văn phòng) bị khủng bố chiếm giữ. Tác chiến trong không gian kín, có sương mù chiến
tranh, tiếng ồn thu hút kẻ địch, con tin cần giải cứu và đồng đội AI. Chạy thẳng trên trình duyệt, JavaScript thuần
(ES modules), không phụ thuộc thư viện nào.

**Trạng thái:** P0–P13 hoàn thành (lõi game, HUD chiến thuật, nhân vật/đạo cụ chibi, phản hồi chiến đấu, menu/cài đặt, hoạt ảnh + ánh sáng P13d); 345 test đều đạt.

Kế hoạch và đặc tả chi tiết: [docs/PLAN.md](docs/PLAN.md) (các file con trong `docs/specs/`).

## Chạy
Cần Python 3 (server tĩnh) — ES modules không chạy được qua `file://`.
```
npm run serve        # = python scripts/serve.py  (cổng 8137, gửi Cache-Control: no-store)
```
Mở http://localhost:8137. Cổng khác: `python scripts/serve.py 9000`.
`scripts/serve.py` tắt cache để trình duyệt không giữ module cũ sau khi sửa code.
Mặc định chỉ nghe trên `127.0.0.1`. Muốn thử bằng điện thoại cùng mạng LAN: `python scripts/serve.py 8137 0.0.0.0` (khi đó máy khác trong mạng xem được thư mục dự án).

## Test
Cần Node >= 20 (không cần cài gói nào).
```
npm test
```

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
- Debug: `` ` `` bật chữ debug; `N` ván mới (khi debug); `F1`–`F5` nhảy tầng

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
Thắng/thua hiện tổng thời gian, thời gian từng tầng, hạ gục, độ chính xác, con tin cứu/mất, đồng đội còn sống. Xếp hạng 1–3 sao khi thắng:
sao 1 = hoàn thành; sao 2 = chính xác ≥ 40% hoặc cứu hết con tin (không mất ai); sao 3 = không mất đồng đội và dưới 150 s × số tầng.

## Giao diện (HUD chiến thuật)
Sân chơi chiếm toàn màn hình; HUD là các tấm mờ ở góc: trái trên = tầng + mục tiêu (`ĐỊCH n · CON TIN a/b`, `AN TOÀN` khi sạch),
trái dưới = máu (thanh chia ô), súng, băng đạn từng viên, đạn dự trữ, flashbang (trắng) và frag (đỏ); giữa dưới = minimap khung viền + la bàn N + dãy tầng 1–5;
phải dưới = thẻ đồng đội (chân dung, máu, BÁM/GIỮ); phải trên = thông báo. Vòng nạp đạn quanh tâm ngắm.
Chữ dùng font bitmap 5×7 tự vẽ (có dấu tiếng Việt) trong `src/ui/pixel/font.js`; màu/khoảng cách trong `src/ui/theme.js`.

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
docs/PLAN.md          # kế hoạch + Definition of done
docs/specs/           # đặc tả từng phần (+ "Implementation notes")
```
