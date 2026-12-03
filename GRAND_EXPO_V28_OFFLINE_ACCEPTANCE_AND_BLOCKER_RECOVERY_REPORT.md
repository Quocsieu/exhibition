# GRAND EXPO V28 — OFFLINE ACCEPTANCE & BLOCKER RECOVERY REPORT

- **Date:** `2026-12-02 15:32 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes chưa commit)
- **Local Servers:** Backend `http://localhost:4000` (`/api/v28/health` -> `ok`), Frontend `http://127.0.0.1:4175/` (`dist-local-qa` built với `VITE_API_URL=http://localhost:4000`).
- **Baseline Preserved:** `12` active demo products, `20` active booths, `13` Gemini MP3 READY, `12` Legacy WAV active, `0` Gemini requests phát sinh, Published exhibition (`ver-9e7fbcfaca`) nguyên vẹn.

---

## 1. WEBSITE IMPORT BLOCKER AUDIT & MINIMAL FIX

### Root Cause
- Khi gọi `POST /api/v28/imports/website` tới `https://trienlamso.vn/`:
  - Lượt đầu quét `28` trang, phát hiện `144` URL sản phẩm nhưng chỉ trích xuất được `26` sản phẩm hợp lệ (`118` URL lỗi).
  - Ngay sau đó, `trienlamso.vn` trả về **`HTTP 429`** và cổng xác minh **WAF anti-bot / proof-of-work** (`"Đang kiểm tra kết nối an toàn — trienlamso.vn"`, `"Xác minh bạn là con người"`, `/__mbws_challenge/verify`).
- Audit [`BE/src/integrations/productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts) phát hiện:
  1. `looksLikeCaptchaOrBotChallenge()` chưa nhận diện mẫu challenge của MatBaoWS (`/__mbws_challenge/verify`, `đang kiểm tra kết nối an toàn`, `checking if the site connection is secure`, `xác minh bạn là con người`), nên nếu WAF trả HTML challenge kèm `HTTP 200`, crawler có thể cố parse thay vì dừng ngay với `CAPTCHA_BLOCKED`.
  2. Nhánh `response.status === 429` chưa hiển thị giá trị header `Retry-After` (nếu website nguồn có gửi).

### Minimal Fix & Targeted Verification
- **Đã sửa [`BE/src/integrations/productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts):**
  - Bổ sung 4 chữ ký challenge của MatBaoWS/Vietnamese PoW vào `looksLikeCaptchaOrBotChallenge()`.
  - Đọc `Retry-After` trên `HTTP 429` và gắn vào thông báo lỗi `ExternalFetchError('HTTP_429')` (vẫn giữ `0` retry, không vượt WAF).
- **Đã thêm test tại [`BE/src/__tests__/v28WebsiteImport.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28WebsiteImport.test.ts):**
  - `v28WebsiteImport.test.ts` (`4/4` PASS) & `v28WebsiteCrawlerPhase1.test.ts` (`10/10` PASS): xác nhận reject `CAPTCHA_BLOCKED` cho challenge PoW, giữ `HTTP_429` kèm `Retry-After`, không tạo sản phẩm rác, không ghi DB khi chưa xác nhận.

---

## 2. PHASE 6 — ISOLATED PIPELINE VERIFICATION (MOCK / OFFLINE)

- **Chạy thực tế bộ test tích hợp cô lập (`5/5` files, `22/22` tests PASS, `0` Gemini calls):**
  - `v28Phase7eImportToAudioPipeline.test.ts` (`2/2` PASS): Estimate Dual-Voice, atomic product commit, narration prep, auto-enqueue North+South mock batch không cần click lần 2, incremental reuse, budget deferral, cancel safety.
  - `v28Phase7b3BatchPersistenceAndRecovery.test.ts` (`5/5` PASS): Checkpoint SQLite, pause/resume/cancel, restart recovery, HTTP 429 `0` retry.
  - `v28ScalePaginationAndInventory.test.ts` (`10/10` PASS): Scale `199` → `1,000` SP (`2,000` audio identities), `0` duplicate, `0` truncation.
  - `v28Phase1CatalogAndExcel.test.ts` (`3/3` PASS): Excel/Batch import `200`/`500` dòng, preview non-write, owner isolation, rollback.
  - `v28Phase4AudioMigration.test.ts` (`2/2` PASS): Export MP3, dry-run, idempotent import, SHA-256, security & rollback, `0` Gemini calls.

---

## 3. PHASE 7 — INDEPENDENT LOCAL ACCEPTANCE (CHROME ON `127.0.0.1:4175`)

- **Đã kiểm tra trực tiếp trong Chrome trên bản build `2bc78d3` + Phase 4 fix:**
  - **Clean Load & Network:** `0` JS/page errors (`1` `404` cho `/favicon.ico`), `0` requests tới `generativelanguage.googleapis.com`, `CLS: 0.00`.
  - **Dual Voice UI & Persistence:** `GlobalVoiceSelector` hiển thị mặc định `"Miền Bắc"` ở Overview/Explore; vào `booth-aether-tech` (qua 2D Map), chuyển sang `"Miền Nam"`, F5 giữ nguyên `"Miền Nam"`.
  - **3D Controls & Responsive:** WASD, 2D Map (`20/20 gian · 2 khu`), teleport `Gian #1` (`Đã tham quan: 1/20 gian`), layout `1920x1080`, `768x1024`, `390x844` sạch, không overflow/overlap.
  - **Admin `2bc78d3` (`http://127.0.0.1:4175/admin`):** Đã đăng nhập kiểm tra `Tổng quan`, `Kho sản phẩm`, `Tạo triển lãm` (Exhibition Configurator), `Âm thanh & Giọng đọc` (`13` audio giọng thật: `11` nhân viên, `2` sản phẩm) — `0` console errors.
- **Giới hạn ghi nhận:**
  - Trong lượt subagent Chrome này, `chrome_devtools/evaluate_script` bị timeout 60s chờ quyền nên chưa query lại được WebGL GPU/FPS và click mesh 3D `<canvas>` cho `prod-aether-hub-x1` trên bản `2bc78d3` *(các chỉ số Hardware GPU `Intel(R) Iris(R) Xe Graphics` `55.02–57.39 FPS`, `Cold P95=423.2ms`, `RAM P95=0.3ms`, `IDB P95=194.0ms`, `Switch P95=0.6ms`, và 30-min Soak `1,803s / 0 errors` đã được đo thực tế trên cùng máy ở `1bb5257`)*.

---

## 4. PHASE 8A — DOCKER & REAL POSTGRESQL AUDIT

- `docker version` (Client `29.2.1`), `docker context ls` (`desktop-linux *` -> `npipe:////./pipe/dockerDesktopLinuxEngine`), `wsl -l -v` (`* docker-desktop  Stopped  2`).
- `docker info` thất bại: Docker Desktop Linux Engine chưa chạy (`npipe:////./pipe/dockerDesktopLinuxEngine` không tìm thấy), dịch vụ `com.docker.service` đang `Stopped`.
- Theo quy tắc không tự thay đổi BIOS/Windows security policy/WSL config, **Real PostgreSQL test hiện đang `BLOCKED`** (chỉ có `postgres-mock` **PASS**).

---

## 5. FULL REGRESSION & DATA INTEGRITY (SAU MỌI THAY ĐỔI)

- **`npm run typecheck` (`BE` + `FE`):** **PASS** (`0` lỗi).
- **`npm run build -w BE` & `npm run build -w FE`:** **PASS**.
- **`npx vitest run --maxWorkers=2`:** **`80/80` test files PASS, `321/321` tests PASS** (`0` failed, `0` skipped, `190.77s`).
- **`git diff --check`:** **PASS** (chỉ 3 file sửa: `v28Phase4AudioMigration.test.ts`, `productAdapter.ts`, `v28WebsiteImport.test.ts`, `+73 / -22` dòng).
- **SQLite (`BE/data/expo_v28_dev.db`):** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []`.

---

## 6. FINAL STATUS MATRIX

| Hạng mục | Trạng thái | Ghi chú & Điều kiện mở khóa |
|---|---|---|
| **Phase 6 Technical Verification** | **PASS** | `22/22` tests tích hợp cô lập PASS (`0` Gemini calls) |
| **Phase 6 Real Product Import** | **BLOCKED** | `trienlamso.vn` bật WAF PoW (`/__mbws_challenge/verify`) + `HTTP 429`. Cần file Excel/JSON 144 SP hoặc whitelist WAF |
| **Phase 6 Real Audio Generation** | **BLOCKED** | Phụ thuộc Real Product Import (144 SP) & xác nhận ngân sách Windows mới |
| **Phase 7 Independent Local Acceptance** | **PARTIAL (CORE PASS)** | Chrome `2bc78d3` responsive/UI/Admin/DualVoice F5 PASS; GPU & 30m soak đã PASS trên cùng máy ở `1bb5257`; còn `evaluate_script` 3D mesh click timeout |
| **Phase 7 Full Dataset Acceptance** | **BLOCKED** | Chờ đủ 144 SP & 288 MP3 thật |
| **Phase 8A Real PostgreSQL Technical Acceptance** | **BLOCKED** | `docker-desktop` WSL ở trạng thái `Stopped` (`postgres-mock` PASS) |
| **Phase 8A Full Real Audio Migration** | **BLOCKED** | Chờ Real PostgreSQL & gói 288 MP3 thật |
