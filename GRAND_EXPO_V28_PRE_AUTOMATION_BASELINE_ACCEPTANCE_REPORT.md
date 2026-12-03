# GRAND EXPO V28 — PRE-AUTOMATION BASELINE ACCEPTANCE REPORT

**Ngày nghiệm thu:** 2026-12-03  
**Baseline:** Commit `6f73ea9` · Dữ liệu Windows sau đồng bộ từ Ubuntu + Neon Production (chỉ đọc)  
**Kết luận:** **`BASELINE_READY_FOR_AUTOMATION`** *(Windows Local đạt chuẩn baseline để triển khai Phương án A — Automatic Dual-Voice Audio Lifecycle; không có lỗi P0/P1 trên Windows Local. Ghi nhận riêng 1 sai lệch dữ liệu audio trên Production cần chú ý khi đồng bộ/deploy sau này).*

---

## 1. TỔNG HỢP TRẠNG THÁI NGHIỆM THU

| Hạng mục | Trạng thái | Ghi chú ngắn |
| :--- | :---: | :--- |
| **Phase 1 — Baseline Process, DB & Files** | **PASS** | `6f73ea9`, `company-b646a2b5`, `ver-d21dad3b03`, 144 SP, 294/294 target MP3, 0 file thiếu |
| **Phase 2.1 — Audio Coverage (54 booth/voice + 294 MP3)** | **PASS** | 54/54 `voiceReadiness.ready = true`, 294/294 MP3 HTTP 200 `audio/mpeg`, 21/21 gian trống OK |
| **Phase 2.2 — Chuyển đổi giọng Bắc/Nam (Chrome)** | **PASS (10/12)** / **NOT_VERIFIED (2/12)** | 10 kịch bản đạt PASS (bao gồm reload & mobile); 2 kịch bản gắn với modal SP chưa mở được bằng click tự động |
| **Phase 2.3 — NPC & Shared Company Audio (Chrome)** | **PASS** | `welcome`, `company_intro`, `closing` tái sử dụng giữa các gian hàng, animation & chat hoạt động |
| **Phase 3 — Giao diện Khách tham quan (Desktop & Mobile)** | **PASS (phần lớn)** / **NOT_VERIFIED (3 mục)** | 8 khu, 48 gian, ảnh WebP, WASD, map, zoom, mobile responsive PASS; modal SP, floor click-to-move, drag camera chưa test trực tiếp |
| **Phase 4 — Admin & Bảo mật API** | **PASS** | Chrome `/admin` đầy đủ tab + login/logout + 401 auth guard + test CRUD/Publish trên DB cô lập `ok` |
| **Phase 5 — Hiệu năng có mục tiêu** | **PASS (Load/Audio)** / **NOT_VERIFIED (FPS trace)** | `domContentLoaded = 437 ms`, `loadEventEnd = 801 ms`, 0 lỗi `AudioContext`; phát hiện request `/active` gọi lặp |
| **Phase 6 — Production Read-Only (`3dtrienlamso.mbws.vn`)** | **PASS (UI/3D)** / **CẢNH BÁO DỮ LIỆU** | `ver-d21dad3b03` đang chạy; **nhưng** `v28-46a2b5-b001` trên Prod thiếu `slot_01` ở `vi-north` (`8/9`) và bật `demo-config` |
| **Nghiệm thu chất lượng giọng đọc bằng tai người** | **CHỜ NGƯỜI DÙNG NGHE THỬ** | Kiểm tra kỹ thuật (`200`, `audio/mpeg`, MP3 header) đã PASS, không dùng thay cho đánh giá cảm quan |

---

## 2. PHASE 1 — XÁC MINH BASELINE (WINDOWS LOCAL)

- **Tiến trình & Git**:
  - Frontend: `http://localhost:5173` (`HTTP 200`)
  - Backend: `http://localhost:4000` (`HTTP 200`)
  - Git commit: `6f73ea9`
- **Database (`BE/data/expo_v28_dev.db`)**:
  - `PRAGMA integrity_check`: `ok`
  - Active company: `company-b646a2b5` (`"Triển lãm số Con đường nông sản"`)
  - Published version: `ver-d21dad3b03` (`versionNumber: 4`, `status: "published"`)
  - Quy mô: `8` khu vực (`Khu A–H`), `48` gian hàng (`27` gian có sản phẩm, `21` gian trống), `144` sản phẩm (`144 / 288` slots)
- **Tài nguyên Media**:
  - Product MP3: `144` `vi-north` + `144` `vi-south` = **`288`**
  - Shared company MP3: `3` `vi-north` + `3` `vi-south` = **`6`** (`welcome`, `company_intro`, `closing`)
  - Tổng target MP3: **`294 / 294`** (`147 / 147` cặp Bắc/Nam)
  - Booth/staff MP3 hiện có: `5` `vi-north` + `4` `vi-south` (tổng `319` active `ready` records trong `audio_assets`, bao gồm cả chime legacy)
  - **Kiểm tra file vật lý**: `missingPhysicalFiles = 0` (100% metadata `ready` đều có file trên đĩa tại `BE/data/v28_audio/`)
  - Ảnh `.webp` trong `BE/data/product-images`: `108` files (vượt mức 96 ảnh mục tiêu)

---

## 3. PHASE 2 — NGHIỆM THU HỆ THỐNG AUDIO

### 3.1. Audio Coverage (54 Booth/Voice Checks & 294 MP3)
Kiểm tra bằng script HTTP tới `http://localhost:4000` (dùng token admin để không chạm rate limit 40 req/phút của IP ẩn danh; xác nhận `ai_usage_logs` trước và sau đều = `0`, không phát sinh Gemini call):
- **27 gian có sản phẩm × 2 giọng (`vi-north`, `vi-south`) = 54/54 PASS**:
  - `voiceReadiness.ready = true`, `reason = "consistent_ready"`, không fallback sai giọng, đúng `company-b646a2b5` và `ver-d21dad3b03`.
- **21 gian trống**: `21/21` HTTP `200`, không phát sinh yêu cầu tạo audio hay gọi Gemini.
- **294/294 target MP3** qua `GET /api/v28/audio/:audioId/stream`:
  - `294/294` trả `HTTP 200`, `Content-Type: audio/mpeg`, header MP3 hợp lệ (`ID3` hoặc `0xFF 0xE0`).
- *Ghi chú rate-limit*: Khi gửi dồn dập 54 request không token trong <1 giây, request thứ 41 trở đi bị chặn với `HTTP 429` (`"Quá nhiều yêu cầu tải âm thanh. Vui lòng thử lại sau ít phút."`) — đây là cơ chế bảo vệ chống spam bình thường.

### 3.2. Chuyển đổi giọng Bắc/Nam trên Chrome (`http://localhost:5173`)
1. Chọn `Miền Bắc` trước khi tư vấn → **PASS** (mặc định `pressed`).
2. Chọn `Miền Nam` trước khi tư vấn → **PASS** (gọi `?voice=vi-south`, phát đúng stream Nam).
3. `Miền Bắc → Miền Nam` khi NPC đang nói → **PASS**.
4. `Miền Nam → Miền Bắc` khi NPC đang nói → **PASS** (gọi `?voice=vi-north [200]` và stream giọng Bắc mới).
5. Chuyển giọng khi đang tắt/pause âm thanh tư vấn → **PASS**.
6. Bật lại âm thanh tư vấn sau khi chuyển giọng → **PASS**.
7. Chuyển giọng liên tục 4 lần Bắc ↔ Nam → **PASS** (ổn định ở `Miền Nam`, không kẹt `SWITCHING`, không chồng âm, không dư `<audio>` node).
8. Chuyển giọng khi đổi sản phẩm trong modal → **NOT_VERIFIED** *(do click tự động lên canvas chưa mở được modal sản phẩm)*.
9. Chuyển giọng khi đổi gian hàng (`#13` → `#14`) → **PASS**.
10. Chuyển giọng khi đang mở modal sản phẩm → **NOT_VERIFIED** *(tương tự mục 8)*.
11. Reload trang & kiểm tra lưu lựa chọn giọng → **PASS** (`localStorage["grand-expo.voice-preference.v1"] = "vi-south"` được giữ nguyên sau reload).
12. Giao diện Mobile (`390×844`) → **PASS** (nút `Miền Bắc` / `Miền Nam` hiển thị rõ, thao tác mượt).

### 3.3. NPC & Shared Company Audio (Chrome)
- **PASS**: Bấm NPC tại `Gian #13` kích hoạt `Đang giới thiệu`, phát tuần tự `welcome` (`/api/v28/audio/aud-d504b10bba75/stream`) và `company_intro` (`/api/v28/audio/aud-3a59b637afe5/stream`).
- **PASS**: Kiểm tra payload của `Gian #13` và `Gian #14` xác nhận dùng chung chính xác cùng `audioId` của `company-b646a2b5` cho `welcome` và `company_intro`.
- **PASS**: Modal `Chat với trợ lý Thảo Vy` mở và đóng sạch sẽ tại `Gian #1`.

---

## 4. PHASE 3 — NGHIỆM THU GIAO DIỆN KHÁCH THAM QUAN

- **Cold load & WebGL (`1440×900`)**: **PASS** (`domContentLoaded = 437 ms`, `loadEventEnd = 801 ms`).
- **Onboarding & Hướng dẫn**: **PASS (có ghi chú)** — Sau khi xóa `localStorage`/`sessionStorage`, popup onboarding không tự bật lên ngay khi vào trang, nhưng `Hướng dẫn điều khiển 3D` (`Máy tính`, `Dọc`, `Ngang`) mở/đóng đầy đủ từ menu tùy chọn.
- **Bản đồ 2D, 8 khu, 48 gian**: **PASS** (`48/48 gian · 8 khu`, phân biệt rõ `27` gian có sản phẩm và `21` gian trống).
- **Camera focus gian hàng, chuyển khu, WASD, Escape, Zoom**: **PASS**.
- **Hình ảnh WebP, tên, giá sản phẩm trong gian hàng**: **PASS** (`200 OK` tại `#1`, `#13`, `#14`).
- **Mobile (`390×844`)**: **PASS** (thanh trên, minimap 2D, hướng dẫn cảm ứng `Kéo nửa dưới di chuyển` / `Vuốt nửa trên xoay góc nhìn`, chạm ô gian hàng trên map).
- **Chưa xác minh trực tiếp (`NOT_VERIFIED`)**: Click-to-move trên sàn 3D, kéo chuột xoay camera, mở modal chi tiết sản phẩm từ card 3D.

---

## 5. PHASE 4 — NGHIỆM THU ADMIN & BẢO MẬT API

- **Chrome `http://localhost:5173/admin`** (đăng nhập `admin` / `expo-admin-2026`, chỉ đọc trên dataset 144 SP):
  - **Dashboard / Tổng quan**: **PASS** (`company-b646a2b5`, `ver-d21dad3b03`, `8` khu, `48` gian, `27` có SP, `21` trống, `144 / 288` slots).
  - **Doanh nghiệp & Kho sản phẩm**: **PASS** (`Kho sản phẩm (144) — Trang 1/12`, ảnh `.webp` load `200`, hiển thị job gần nhất `batch-43c566fa5cd2` `COMPLETED 32/32`).
  - **Phân khu, Gian hàng, Sơ đồ 2D, Vị trí SP**: **PASS** (chọn Gian #1 mở đủ 6 slot `01–06` và các nút `Sửa`/`Thay`/`Gỡ`).
  - **Nhập từ Website & Tạo triển lãm / Đổi quà**: **PASS** (UI load sạch, không chạy crawl).
  - **Âm thanh & Giọng đọc**: **PASS** (`27 / 48` gian có SP, `144` SP, `Audio giọng thật sẵn sàng: 307 (Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)`, `completed — 100% (32/32, 0 errors)`).
  - **Đăng xuất (`Đăng xuất`)**: **PASS** (quay về màn hình `Đăng nhập Quản trị`).
- **Kiểm tra bảo mật API (`http://localhost:4000`, chưa đăng nhập)**: **PASS**
  - `POST /api/v28/products` → `401`
  - `PATCH /api/v28/products/prod-1` → `401`
  - `POST /api/v28/products/batch` → `401`
  - `POST /api/v28/exhibitions/exh-8873faa6/versions/ver-d21dad3b03/publish` → `401`
  - `GET /api/v28/booths/v28-46a2b5-b001/audio?voice=vi-north&previewVersionId=ver-d21dad3b03` → `401`
- **Kiểm tra CRUD & Publish trên DB test cô lập** (`phase4_isolated_test.db`, không đụng `expo_v28_dev.db`): **PASS** (`createCompany`, `createProduct`, `updateProduct`, `createExhibition`, `createDraftVersion`, `autoAllocateDraftProducts`, `publishVersion` → `published`, `PRAGMA integrity_check: ok`).

---

## 6. PHASE 5 — HIỆU NĂNG CÓ MỤC TIÊU

- **Thời gian tải trang (`localhost:5173`)**: `domContentLoaded = 437 ms`, `loadEventEnd = 801 ms`.
- **Audio & JS**: `0` lỗi `AudioContext`, `0` uncaught JS exceptions, không rò rỉ `<audio>` node khi chuyển giọng nhanh.
- **Request trùng lặp**:
  - `GET /api/v28/exhibitions/active` gọi `4` lần lúc mới tải trang (`3× 200`, `1× 304`).
  - `GET /api/v28/booths/v28-46a2b5-b013/audio?voice=vi-south` gọi `2` lần.
- **FPS trace**: `NOT_VERIFIED` (chưa ghi trace FPS số học cụ thể).

---

## 7. PHASE 6 — KIỂM TRA PRODUCTION HIỆN TẠI (CHỈ ĐỌC)

- **Frontend (`https://3dtrienlamso.mbws.vn/`)**: `HTTP 200`, bundle `index-DxmmjIXH.js`.
- **Backend (`https://exhibition-xl20.onrender.com`)**: Cold start ~35 giây (Render free-tier), sau đó `HTTP 200`. Đang chạy **`ver-d21dad3b03`** (`versionNumber: 8`), `company-b646a2b5`, `8` khu, `48` gian (`27` có SP).
- **Dual Voice & Audio trên Production (`v28-46a2b5-b001`)**:
  - `Miền Bắc` & `Miền Nam` hiển thị đầy đủ trên HUD, chuyển nút hoạt động.
  - **`voice=vi-south`**: `voiceReadiness.ready = true` (`9/9` clips sẵn sàng).
  - **`voice=vi-north`**: **`voiceReadiness.ready = false` (`reason: "missing_or_fallback"`, `realReadyCount: 8 / 9`, thiếu `slot_01`)**. *(Không tự ý sửa hay publish lại trên Production).*
- **Production Admin (`https://3dtrienlamso.mbws.vn/admin`)**:
  - Cổng đăng nhập được bật, **nhưng** `GET /api/v28/auth/demo-config` trả `200` công khai tài khoản dùng thử (`demo-admin` / `demo-expo-2026`, nút `Điền nhanh`).

---

## 8. DANH SÁCH LỖI & PHÂN LOẠI (KHÔNG CHE GIẤU LỖI)

| Mức độ | Mô tả lỗi / vấn đề | Nguồn gốc | Phạm vi |
| :---: | :--- | :--- | :--- |
| **P0** | Không có | — | — |
| **P1 (Prod only)** | Gian `v28-46a2b5-b001` trên Production thiếu `slot_01` của `vi-north` (`8/9`, `voiceReadiness.ready = false`) | Dữ liệu Production chưa khớp hoàn toàn Windows/Ubuntu | Production |
| **P2** | `GET /api/v28/booths/v28-46a2b5-b024/logo` trả **`502 Bad Gateway`** (`Không thể tải logo từ nguồn (404)`) và `/admin` gặp **`ERR_BLOCKED_BY_ORB`** cho `https://trienlamso.vn/client-assets/images/logo.png` | **Lỗi nguồn bên ngoài**: URL trên `trienlamso.vn` hiện trả `404 text/html`; được lưu trong `company-b646a2b5` và 48 gian hàng | Local & Prod |
| **P2** | Production `/admin` công khai `demo-admin` / `demo-expo-2026` qua `/api/v28/auth/demo-config` | Cấu hình đã biết (env/demo flag trên Render) | Production |
| **P2** | `GET /api/v28/exhibitions/active` gọi lặp 4 lần lúc mới mở trang | Nội bộ Frontend (mount/effect) | Local |
| **P3** | `GET /favicon.ico` trả `404 Not Found` | Nội bộ Frontend dev | Local |

---

## 9. NHỮNG NỘI DUNG CẦN NGƯỜI DÙNG TRỰC TIẾP NGHE THỬ & XÁC NHẬN

1. **Chất lượng giọng đọc thực tế bằng tai người**: Nghe thử `Miền Bắc` và `Miền Nam` tại 1–2 gian hàng bất kỳ (ví dụ `Gian #1` và `Gian #13`) để xác nhận âm sắc, phát âm tên sản phẩm nông sản, tốc độ và chuyển đoạn giữa `welcome` → `company_intro` → `slot_01..06` → `closing`.
2. **Thử tay mở modal chi tiết sản phẩm 3D**: Mở 1 card sản phẩm trên màn hình để xác nhận đổi giọng Bắc/Nam khi đang xem chi tiết sản phẩm.
3. **Quyết định trước khi sang Phương án A**:
   - Đã chốt baseline Windows Local (`BASELINE_READY_FOR_AUTOMATION`) để bắt đầu triển khai **Phương án A (Automatic Dual-Voice Audio Lifecycle)** hay cần xử lý trước logo `trienlamso.vn` (404) / đồng bộ lại `slot_01` `vi-north` trên Production?
