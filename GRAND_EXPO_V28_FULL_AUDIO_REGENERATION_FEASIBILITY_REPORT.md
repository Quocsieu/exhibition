# GRAND EXPO V28 — FULL AUDIO REGENERATION FEASIBILITY AUDIT REPORT

- **Date:** `2026-12-02 17:22 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + 3 local files)
- **Mode:** **READ-ONLY AUDIT & PREFLIGHT** (0 Gemini calls, 0 source edits, 0 DB writes, 0 Neon/Production changes).

---

## 1. FINAL FEASIBILITY VERDICT

**Status:** **`BLOCKED_BY_SOURCE_DATA`** *(và cần xác nhận ngân sách Windows mới `288` requests / `~$0.887 USD` sau khi có nguồn dữ liệu)*

---

## 2. AUDIT KHẢ NĂNG KHÔI PHỤC DỮ LIỆU (DATA RECOVERY)

- **Dữ liệu hiện có trên Windows:**
  - `BE/data/expo_v28_dev.db`: Chỉ có **`12` sản phẩm demo** (`20` gian hàng).
  - `scratch/phase6a_discovery/discovered_products.json`: Có `discoveryStats` (`28` trang, `144` URLs phát hiện, `26` trích xuất hợp lệ, `118` lỗi), nhưng trường **`products: []` (`0` sản phẩm lưu)** và chưa từng được commit vào DB.
  - Không có file Excel/CSV/JSON export hoặc migration package nào của bộ 144 sản phẩm trên máy Windows.
- **Website nguồn (`https://trienlamso.vn/`):**
  - Đang bật **MatBaoWS WAF Proof-of-Work** (`/__mbws_challenge/verify`, `"Đang kiểm tra kết nối an toàn"`, `"Xác minh bạn là con người"`) kèm `HTTP 429`.
  - Theo quy tắc an toàn, **không được tự giải PoW hoặc vượt WAF**.
- **Tóm tắt Data Recovery:**
  - Tổng URL đã biết: `144` (trên `trienlamso.vn`).
  - Sản phẩm có dữ liệu đầy đủ trên Windows: **`0` / `144`** (chỉ có `12` demo).
  - **Phương án lấy đủ dữ liệu hợp lệ:** (1) Chủ sở hữu xuất file **Excel/CSV/JSON** từ hệ thống nguồn để import qua pipeline chính thức (`POST /api/v28/products/import-excel` / `/batch`), **hoặc** (2) Tạm whitelist IP máy Windows trên WAF của `trienlamso.vn`.

---

## 3. AUDIT AUDIO HIỆN CÓ & KHẢ NĂNG TÁI SỬ DỤNG

- **DB (`BE/data/expo_v28_dev.db`):**
  - **`13` Gemini MP3 READY** (`7` `vi-north`, `6` `vi-south`): `9` booth welcome, `2` exhibition welcome, **`2` product audio** (`prod-aether-hub-x1` `vi-north` + `vi-south`).
  - **`12` Legacy WAV active** (`7` booth, `5` product).
- **Đĩa (`BE/data/v28_audio/`):** `1,575` files (`1,551` `.wav`, `13` `.mp3`, `11` `.tmp`).
- **Tái sử dụng cho bộ 144 sản phẩm `trienlamso.vn`:** **`0` / `288`** (vì `2` product MP3 hiện có thuộc demo `prod-aether-hub-x1` của Aether Technologies Corp., khác `company_id`, `canonicalUrl`, `sku` và `content_hash`).

---

## 4. GEMINI PROVIDER, QUOTA & COST PREFLIGHT

- **Cấu hình giữ nguyên:** Provider `gemini`, Model `gemini-3.8-flash-tts`, Voice `Aoede`, V1 (`vi-south`), V2 (`vi-north`), MP3 48 kbps mono (`ffmpeg-static ^5.3.0`).
- **API Key & Quota:** `BE/.env` có `GEMINI_API_KEY` (length=53). **Billing tier, RPM, RPD, TPM và remaining quota: `UNKNOWN`** (không thể kiểm tra không phát sinh phí qua API key hiện tại).
- **Chi phí & Thời gian ước tính cho `144` sản phẩm (`288` audio cần tạo mới, `0` tái sử dụng):**
  - **Số request mới:** **`288` requests** (`144` Bắc + `144` Nam).
  - **Tổng ký tự ước tính:** `~63,360 – 86,400` ký tự (giả định trung bình `220–300` ký tự/narration × `288`; số chính xác tính sau khi có đủ 144 mô tả).
  - **Chi phí ước tính (theo công thức backend `288 × $0.00308/clip`):** **`~$0.8870 USD`** (`~22,600 VND` ở tỷ giá ~25,500 VND/USD). *Lưu ý: hệ thống chưa có hard USD cap thực tế, chỉ có `hardLimit` theo số request; chi phí thực tế phụ thuộc Google AI Studio billing tier.*
  - **Dung lượng đĩa ước tính:** `~15 – 35 MB` (`~50–120 KB/MP3` × `288`).
  - **Thời gian chạy ước tính (`concurrency = 1`, `pacing = 15s`):** `288 × ~20.7s` ≈ **`~99.4 phút` (~1.66 giờ)**.

---

## 5. AUDIT GENERATION PIPELINE (`V28AudioBatchManager`)

- **Đã hỗ trợ đầy đủ:** Generate missing only, Dual Voice cặp Bắc/Nam, `concurrency = 1` (`enqueueProductDualVoiceBatch`), FFmpeg sequential, `retry = 0`, `fallback = OFF`, checkpoint sau từng item, pause/resume/cancel, startup recovery, duplicate prevention, content/style identity check, stop ngay khi gặp `401/403/429`/FFmpeg/storage/DB error.
- **Lưu ý vận hành (không cần sửa code):** Cần truyền rõ `requestPacingMs: 15000` (hoặc đặt `TTS_BATCH_PACING_MS=15000`) và `limit: 288` khi gọi batch, vì mặc định `TTS_BATCH_PACING_MS` là `0` nếu không cấu hình.

---

## 6. POSTGRESQL PORTABILITY & SO SÁNH PHƯƠNG ÁN

- **Lưu trữ đề xuất:** **Tạo audio ra local disk + SQLite trước → Export package bằng `v28AudioMigrationCli.ts` → Import vào PostgreSQL (`expo_v28_audio_blobs`)** (chỉ mất `~5.8 giây` cho `288` MP3, đã kiểm chứng thực tế trên PostgreSQL 16). Khi deploy Render + Neon PostgreSQL, `TieredAudioStorageAdapter` tự phục hồi file từ `expo_v28_audio_blobs` → **không cần gọi lại Gemini khi redeploy**.

| Phương án | Khả thi | Đủ dữ liệu | Chi phí ước tính | Thời gian | Rủi ro & Blocker |
|---|---|---|---|---|---|
| **Option A** (Tạo lại 144 SP & 288 audio trên Windows) | **Khả thi nếu có Excel/JSON hoặc mở WAF** | `100%` (nếu có file/whitelist) | `~$0.887 USD` (`288` req) | `~100 phút` batch + `~15 phút` import/mig | **Đang bị chặn bởi WAF `trienlamso.vn`** |
| **Option B** (Khôi phục 26 SP từ cache + tạo phần thiếu) | **Không khả thi** | `0/144` (cache trống) | `~$0.887 USD` | — | `discovered_products.json` rỗng (`0` SP), 118 URL vẫn bị WAF |
| **Option C** (Dùng bộ dữ liệu khác được duyệt) | Khả thi | Tùy dataset | Tùy số SP | Tùy số SP | Không phải dữ liệu thật `trienlamso.vn` |
| **Option D** (Chờ Ubuntu) | **Bị chặn** | Có sẵn nếu lấy được máy | `$0` (nếu đã xong) | Không xác định | Người dùng hiện không truy cập được Ubuntu |

**Phương án tối ưu:** **Option A kết hợp nguồn dữ liệu hợp lệ (Owner-provided Excel/JSON export hoặc WAF whitelist)** → Import 144 SP → Tạo 288 MP3 trên Windows (`concurrency: 1`, `pacing: 15s`, `limit: 288`) → Export package → Migrate PostgreSQL.

---

## 7. TRẢ LỜI 12 CÂU HỎI CHỐT

1. **Có thể tạo lại ngay trên Windows không?** **Chưa ngay lập tức** — hạ tầng kỹ thuật (Phase 1–5, 7, 8A) đã sẵn sàng 100%, nhưng đang thiếu nguồn dữ liệu 144 SP do `trienlamso.vn` bật WAF PoW.
2. **Dữ liệu 144 sản phẩm lấy từ đâu?** Từ file **Excel/CSV/JSON export** do chủ website cung cấp, hoặc tạm **whitelist IP Windows trên WAF** `trienlamso.vn`.
3. **Có bao nhiêu audio tái sử dụng được?** **`0 / 288`** (13 MP3 demo không khớp doanh nghiệp/sản phẩm `trienlamso.vn`).
4. **Cần bao nhiêu Gemini requests mới?** **`288` requests** (cho 144 SP × 2 giọng Bắc/Nam).
5. **Tổng chi phí dự kiến?** **`~$0.8870 USD`** (`~22,600 VND`, ước tính theo công thức `$0.00308/clip`; chi phí thực tế phụ thuộc Google billing tier).
6. **Tổng thời gian dự kiến?** **`~100 phút` (~1.66 giờ)** cho batch 288 audio (`concurrency = 1`, `pacing = 15s`), cộng `~15–20 phút` cho bước import, kiểm tra & migration PostgreSQL.
7. **Có nguy cơ tốn tiền hai lần không?** **Không**, miễn là không chạy song song với Ubuntu, luôn dùng `V28AudioBatchManager` (tự bỏ qua audio `READY` khớp `content_hash`/`style_hash`) và migrate qua `v28AudioMigrationCli.ts`.
8. **Có cần sửa source thêm không?** **Không bắt buộc** (chỉ cần truyền `requestPacingMs: 15000` / `TTS_BATCH_PACING_MS=15000` và `limit: 288` khi chạy).
9. **Nên lưu audio bằng phương án nào?** Tạo về **local disk/SQLite** trong lúc batch, sau đó **export package + import vào PostgreSQL (`expo_v28_audio_blobs`)**.
10. **Khi deploy có phải tạo lại audio không?** **Không** — `TieredAudioStorageAdapter` tự phục hồi từ PostgreSQL `expo_v28_audio_blobs` sau mỗi lần redeploy (`0` Gemini calls).
11. **Phương án nào tối ưu nhất?** **Option A** (nhận Excel/JSON 144 SP hoặc mở WAF whitelist → tạo 288 MP3 trên Windows → migrate PostgreSQL).
12. **Điều kiện chính xác để bắt đầu?** (1) Có file Excel/JSON 144 SP hoặc mở whitelist WAF `trienlamso.vn`, và (2) Người dùng xác nhận ngân sách Windows mới cho **`288` requests (`~$0.887 USD`)**.
