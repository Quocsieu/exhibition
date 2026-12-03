# GRAND EXPO V28 — PHASE 7 & PHASE 8A TECHNICAL CLOSURE REPORT

- **Date:** `2026-12-02 16:09 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + 3 local files modified, chưa commit)
- **Local Servers:** Backend `http://localhost:4000` (`ok`), Frontend `http://127.0.0.1:4175/` (`dist-local-qa` built với `VITE_API_URL=http://localhost:4000`).

---

## 1. PHASE 7 — INDEPENDENT LOCAL ACCEPTANCE (REAL CHROME VIA PLAYWRIGHT ON `2bc78d3`)

### 1.1. Environment & Hardware GPU
- **Browser:** Real Google Chrome `158.0.0.0` (`channel: 'chrome'`, Windows x64)
- **WebGL Vendor / Renderer:** `Google Inc. (Intel)` / `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A1) Direct3D11 vs_5_0 ps_5_0, D3D11)` — xác nhận **Hardware GPU**, không dùng SwiftShader.

### 1.2. Browser QA, Dual Voice & Responsive (5 Viewports)
- **Clean Load & Network:** Initial load `2,662 ms`, Reload `1,667 ms`, `0` page errors, `0` JS runtime errors (`1` `404` cho `/favicon.ico`), `0` requests tới `generativelanguage.googleapis.com`, `0` `.wav` fallback requests.
- **Dual Voice & Persistence:** `GlobalVoiceSelector` hiển thị mặc định `"Miền Bắc"` (`aria-pressed="true"`), chuyển `"Miền Nam"` (`aria-pressed="true"`), F5 giữ nguyên `"Miền Nam"`.
- **HTTP Audio Streaming (`aud-e54c8561d7eb/stream`):** `HTTP/1.1 200 OK`, `Content-Type: audio/mpeg`, `ETag: "b00661b6fa1d2808118d24722861db34-118701-audio/mpeg"`, `Cache-Control: public, max-age=31536000, immutable`, và `HTTP/1.1 304 Not Modified` khi gửi `If-None-Match`.
- **Responsive (5 Viewports):** `1920x1080`, `1366x768`, `768x1024`, `390x844`, `360x800` đều `overflowX: false` và `voiceVisible: true`.
- **3D Controls & Admin `2bc78d3`:** WASD, camera rotation, 2D Map open, và Admin (`Kho sản phẩm`, `Tạo triển lãm`, `Âm thanh & Giọng đọc`) đều hoạt động bình thường, `0` JS errors.

### 1.3. Performance & Cache Benchmark (Trực tiếp trên `2bc78d3`)
| Metric | Kết quả đo thực tế | Mục tiêu |
|---|---|---|
| **Idle FPS** | `45.13 FPS` (`p50=8.5ms`, `p95=83.4ms`, `heap=39.22 MB`) *(gồm warm-up scene)* | — |
| **WASD Movement FPS** | **`87.05 FPS`** (`p50=8.4ms`, `p95=24.9ms`, `p99=33.4ms`, `0` long frames) | — |
| **Audio + Movement FPS** | **`75.92 FPS`** (`p50=8.5ms`, `p95=25.0ms`, `p99=58.2ms`, `heap=43.83 MB`) | — |
| **Cold Audio Fetch P95** | **`77.7 ms`** | ≤ `1,000 ms` |
| **RAM Cache Hit P95** | **`0 ms`** (`< 1 ms`) | ≤ `100 ms` |
| **Rapid Voice Switch UI P95** | `389.58 ms` *(tổng vòng UI click + `80ms` wait)* | — |

### 1.4. 30-Minute Real Chrome Soak Test (`2bc78d3`)
- **Duration & Cycles:** **`1,779 s`** (~29.65 phút), **`60` cycles** (WASD, chuyển giọng Bắc/Nam, mở/đóng 2D Map).
- **Initial Sample (Cycle 1, `8s`):** `103.95 FPS`, `P95 = 16.8 ms`, `Heap = 45.30 MB`.
- **Final Sample (Cycle 60, `1779s`):** **`60.20 FPS`**, **`P95 = 16.9 ms`**, **`Heap = 29.96 MB`** (không memory leak, `0` suy giảm frame time).
- **Errors & Provider Calls:** `0` page errors, `0` Gemini requests, `0` `.wav` requests (`1` `/favicon.ico` 404 lúc tải trang).

- **Kết luận Phase 7 Independent Local Acceptance:** **`PASS`** *(Phase 7 Full Dataset 144 SP vẫn `BLOCKED` do `trienlamso.vn` WAF).*

---

## 2. PHASE 8A — REAL POSTGRESQL & 288-FIXTURE SCALE TEST

- **Docker / PostgreSQL Local Check:**
  - `docker version` (Client `29.2.1`), `docker context ls` (`desktop-linux *`), `wsl -l -v` (`* docker-desktop Stopped 2`).
  - `docker info` lỗi: `npipe:////./pipe/dockerDesktopLinuxEngine` không tồn tại vì Docker Desktop Linux Engine đang dừng. Theo quy tắc không thay đổi Windows security policy/WSL config, **Real PostgreSQL test vẫn `BLOCKED`**.
- **288-Audio Fixture Isolated Scale Test (`TieredAudioStorageAdapter` + `postgres-mock`):** **PASS**:
  - Export **`288/288`** (`1,960 ms`), Dry-run **`288`** (`1,726 ms`), Import **`288/288`** (`5,958 ms`, `0` lỗi).
  - Re-import idempotent: `0` imported, **`288` skipped (`ALREADY_EXISTS`)**.
  - Disk cache miss self-heal: `selfHealRestoredToDisk: true`, `selfHealSha256Match: true`, `0` Gemini calls.
  - *(Lưu ý: đây là fixture + `postgres-mock`, không thay thế nghiệm thu PostgreSQL thật.)*

---

## 3. FULL REGRESSION, DATA INTEGRITY & GIT STATUS

- **`npm run typecheck` (`BE` + `FE`):** **PASS** (`0` lỗi).
- **`npm run build -w BE` & `npm run build -w FE`:** **PASS**.
- **`npx vitest run --maxWorkers=2`:** **`80/80` test files PASS, `321/321` tests PASS** (`0` failed, `0` skipped).
- **`git diff --check`:** **PASS** (chỉ 3 file sửa: [`v28Phase4AudioMigration.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28Phase4AudioMigration.test.ts), [`productAdapter.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts), [`v28WebsiteImport.test.ts`](file:///e:/Lập%20trình/MatBaoWS/exhibition-github/BE/src/__tests__/v28WebsiteImport.test.ts)).
- **SQLite (`BE/data/expo_v28_dev.db`):** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []` (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV nguyên vẹn, `0` Gemini calls mới).

---

## 4. REMAINING BLOCKERS (NGOÀI PHẠM VI QUYỀN HIỆN TẠI)

1. **Real Website Dataset (`144` SP / `288` MP3):** `https://trienlamso.vn/` bật WAF PoW (`/__mbws_challenge/verify`) + `HTTP 429`. Cần file Excel/JSON 144 SP hoặc whitelist IP trên WAF + xác nhận ngân sách Windows mới.
2. **Real PostgreSQL (Phase 8A):** Cần người dùng khởi động **Docker Desktop Linux Engine** (`docker-desktop` WSL đang `Stopped`) hoặc cung cấp PostgreSQL local instance.
