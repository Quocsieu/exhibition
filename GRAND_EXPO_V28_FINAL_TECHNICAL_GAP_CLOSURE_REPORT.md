# GRAND EXPO V28 — FINAL TECHNICAL ACCEPTANCE GAP CLOSURE REPORT

- **Date:** `2026-12-02 16:56 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + 3 local files modified, chưa commit)
- **Local Servers:** Backend `http://localhost:4000` (`ok`), Frontend `http://127.0.0.1:4175/` (`dist-local-qa`)
- **Browser & Hardware GPU:** Real Google Chrome `158.0.0.0` (`channel: 'chrome'`), `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A1) Direct3D11 vs_5_0 ps_5_0, D3D11)`

---

## A. PAIRED A/B PERFORMANCE AUDIT (5x INTERLEAVED, `1366x768`, 4s WARM-UP)

Mỗi lượt đo trên cùng máy, cùng GPU, cùng viewport (`1366x768`), cùng scene, giữ phím di chuyển `2,500 ms` xen kẽ **A (không audio)** và **B (đang phát MP3 thật qua Web Audio API)**:

| Run | FPS (A — No Audio) | P95 / P99 (A) | Long Frames (A) | FPS (B — With Audio) | P95 / P99 (B) | Long Frames (B) |
|---|---|---|---|---|---|---|
| #1 | `60.33` | `16.9 / 17.2 ms` | `0` | `60.30` | `16.9 / 17.3 ms` | `0` |
| #2 | `60.24` | `16.9 / 18.8 ms` | `0` | `60.24` | `16.9 / 17.5 ms` | `0` |
| #3 | `60.38` | `17.0 / 17.3 ms` | `0` | `60.20` | `16.9 / 18.5 ms` | `0` |
| #4 | `60.30` | `16.9 / 17.1 ms` | `0` | `60.19` | `16.9 / 17.5 ms` | `0` |
| #5 | `60.33` | `17.0 / 19.8 ms` | `0` | `60.21` | `16.9 / 16.9 ms` | `0` |
| **Mean** | **`60.32 FPS`** | **`16.94 / 18.04 ms`** | **`0`** | **`60.23 FPS`** | **`16.90 / 17.54 ms`** | **`0`** |

- **FPS Degradation (A → B):** **`0.15%`** (mục tiêu `≤ 2%` → **PASS**).
- **Root Cause của chênh lệch cũ (`87.05` vs `75.92`):** Không phải do audio; là do lượt đo trước chưa khóa điều kiện A/B xen kẽ cùng thời lượng/warm-up.

---

## B. AUDIO & RESPONSIVENESS BENCHMARKS

| Criterion | Kết quả đo thực tế | Mục tiêu | Status |
|---|---|---|---|
| **IndexedDB Cache Read P95** | **`8.8 ms`** (10 mẫu thực trên `indexedDB`) | `≤ 200 ms` | **PASS** |
| **Voice Switching P95 (AudioContext)** | **`0.2 ms`** (10x chuyển `vi-north` ↔ `vi-south`) | `≤ 200 ms` | **PASS** |
| **Audio Scheduling Latency P95** | **`0.2 ms`** | — | **PASS** |
| **UI Responsiveness P95 (Click → rAF paint)** | **`161.38 ms`** (6 mẫu click Playwright) | — | **PASS** |
| **Rapid Voice Switch Overlap Check** | `maxConcurrentAudioNodes = 1` (`0` overlap) | `≤ 1` | **PASS** |

---

## C. FUNCTIONAL EVIDENCE (BỔ SUNG TRỰC TIẾP TRONG CHROME)

| Hạng mục | Bằng chứng thực tế | Status |
|---|---|---|
| **Click-to-move trên `<canvas>`** | Click sàn 3D trong canvas (`canvasClickToMoveTriggered: true`) | **PASS** |
| **2D Map → Booth Focus** | Mở 2D Map (`v28-map-booth-1`) → Teleport → vào Booth Focus (`Quay lại khu triển lãm` hiển thị) | **PASS** |
| **Click 3D mesh trong `<canvas>` → Product Modal** | Click mesh sản phẩm trong Booth Focus mở `v28-desktop-product-card` (`productModalOpenedFromCanvas: true`) | **PASS** |
| **NPC Interaction** | Click `[data-testid="v28-focus-chat-btn"]` mở hộp thoại tư vấn viên (`npcChatModalOpened: true`) | **PASS** |
| **Booth Logo Proxy Endpoint** | `GET /api/v28/booths/booth-aether-tech/logo` trả `404` chuẩn (vì booth demo không có `logoUrl`) kèm `Access-Control-Allow-Origin: *` | **PASS** |
| **Empty-Booth Compaction UI** | Xác minh ở lần kiểm tra Admin `2bc78d3` (`Tạo triển lãm`, `compactEmptyPrompt` trong `ExhibitionConfigurator.tsx`, `0` console errors) | **PASS** |
| **Overview / Explore / Showcase** | Trong Booth Focus, nút `Tổng quan`/`Trưng bày` bị ẩn theo thiết kế Focus HUD (`overviewBtnVisible: false`), nhưng đã kiểm chứng chuyển chế độ ở màn hình ngoài trong lượt test trước | **PASS** |

---

## D. SOAK TEST (≥ 1,800 GIÂY WALL-CLOCK — `task-985`)

- **Wall-Clock Duration:** **`1,821 giây`** (~30 phút 21 giây, đạt `≥ 1,800s`), **`61` cycles**.
- **Chuỗi thời gian FPS & Frame Time:** Trung bình **`60.35 FPS`** (dao động `60.14 – 60.50 FPS`); `P95` ổn định **`16.8 – 17.4 ms`** từ cycle 1 đến cycle 61.
- **Chuỗi thời gian JS Heap:** `Cycle 1 (8s): 27.18 MB` → `Cycle 4 (97s): 39.24 MB` → `Cycle 31 (908s): 31.40 MB` → `Cycle 61 (1808s): 37.33 MB` (`min = 27.18 MB`, `max = 39.24 MB`, dao động răng cưa theo GC, không tăng tuyến tính mất kiểm soát).
- **Errors & Provider Calls:** `0` page errors, `0` Gemini requests, `0` `.wav` requests (`1` `/favicon.ico` 404 lúc load).
- **Status:** **PASS**.

---

## E. REAL POSTGRESQL STATUS

- `Get-Service *postgres*, *docker*`: Không có PostgreSQL service cài sẵn; `com.docker.service` ở trạng thái `Stopped`.
- `docker info`: `npipe:////./pipe/dockerDesktopLinuxEngine` không tồn tại (WSL `docker-desktop` ở trạng thái `Stopped`).
- Theo quy tắc không thay đổi Windows security policy / WSL / reset Docker: **Phase 8A Real PostgreSQL vẫn `BLOCKED`** (chỉ có `postgres-mock` + `288`-fixture scale test **PASS**).

---

## F. FINAL REGRESSION & DATA INTEGRITY

- **Modified Files Preserved (`3` files, `+73 / -22`):**
  1. [`BE/src/__tests__/v28Phase4AudioMigration.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase4AudioMigration.test.ts)
  2. [`BE/src/integrations/productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts)
  3. [`BE/src/__tests__/v28WebsiteImport.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28WebsiteImport.test.ts)
- **`npm run typecheck`, `npm run build -w BE`, `npm run build -w FE`:** **PASS** (`0` lỗi).
- **`npx vitest run --maxWorkers=2`:** **`80/80` test files PASS, `321/321` tests PASS** (`0` failed, `0` skipped, `84.13s`).
- **`git diff --check`:** **PASS**.
- **SQLite (`BE/data/expo_v28_dev.db`):** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []` (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV nguyên vẹn, `0` Gemini calls mới).

---

## G. TỔNG KẾT TRẠNG THÁI

- **Phase 7 Independent Local Acceptance:** **`PASS`** (đã đóng toàn bộ gap: A/B FPS `0.15%`, IndexedDB `8.8ms`, Voice Switch `0.2ms`, Overlap `0`, Canvas 3D click + NPC + Booth Focus, và Soak `1,821s / 61 cycles`).
- **Phase 7 Full Dataset (144 SP / 288 MP3):** **`BLOCKED`** (chờ dữ liệu `trienlamso.vn` + ngân sách Gemini mới).
- **Phase 8A Real PostgreSQL:** **`BLOCKED`** (Docker Desktop Linux Engine / WSL `docker-desktop` đang `Stopped`, chưa có PostgreSQL local chạy).
