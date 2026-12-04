# GRAND EXPO V28 — UBUNTU ENVIRONMENT & UI BASELINE AUDIT REPORT

- **Timestamp (UTC)**: `2026-12-04T01:48:08Z`
- **Final Verdict**: **`UBUNTU_UI_BASELINE_READY`**
- **Quality Gates**: **18 / 18 PASS** (`G.01`–`G.18`)

---

## 1. Executive Summary
Môi trường Local trên máy Ubuntu đã được kiểm tra toàn diện qua các bước **0.1 → 0.7**. Source code khớp hoàn toàn commit baseline **`be7107d`**, Node.js `v22.23.2` tương thích `.node-version` (`22.20.0`), các thư viện native (`sharp` `0.35.6`, `ffmpeg-static` `7.0.2-static`, `node:sqlite`, `pg`, `@electric-sql/pglite`) hoạt động chuẩn, cấu hình môi trường an toàn (không trỏ Neon Production, `V28_ENABLE_LIVE_AI=false`, Worker tự động tắt), dữ liệu Local đầy đủ (`144` sản phẩm active, `48` gian hàng, `8` khu, `294` target MP3 + `96` ảnh `.webp`), và cả Visitor Desktop, Mobile (`390×844`) lẫn Admin UI đều chạy sạch trên `http://localhost:5173` với **0 page errors** và **0 Gemini calls**.

## 2. Git & Source (Phase 0.1)
- **Repository Root**: `/home/binhphan/Downloads/exhibition-github`
- **Branch / HEAD**: `release/v28-dual-voice-audio` @ **`be7107d`** (`fix(deploy): synchronize workspace lockfile and pin Node 22 runtime`), khớp `origin/release/v28-dual-voice-audio` và `origin/main`.
- **Working Tree**: Sạch (`git status --short` rỗng, không thay đổi ngoài ý muốn).
- **Thành phần Lifecycle & Hotfix**: Có đầy đủ `.node-version` (`22.20.0`), root `package-lock.json` đồng bộ, không còn `BE/package-lock.json` dư thừa, đầy đủ `v28AssetLifecycleCoordinator.ts`, `v28DualVoiceAudioWorker.ts`, `v28ImageAssetWorker.ts`, `v28ProductAssetLifecycleService.ts`, `v28PublishReadinessService.ts`, `AssetLifecycleProgressCard.tsx`.

## 3. Ubuntu Environment (Phase 0.2)
- **OS**: Ubuntu `26.04 LTS` (`resolute`), `x86_64`, `16` vCPU, RAM `14 GiB` (`7.9 GiB` available), Disk `158 GiB` free (`29%` used).
- **Node / npm**: `node v22.23.2` (đạt `>=22.12.0 <23`), `npm 10.9.8`.

## 4. Dependencies & Native Runtime (Phase 0.2)
- `npm ci --include=dev`: **PASS** (`538` packages).
- `react@18.3.1`, `three@r170`, `pg`, `@electric-sql/pglite`: load thành công.
- `sharp@0.35.6`: PNG alpha → WebP bảo toàn alpha (`hasAlpha: true`), JPG → WebP (`68B` test fixture) thành công.
- `ffmpeg-static`: `ffmpeg version 7.0.2-static` thực thi thành công.
- `node:sqlite`: `:memory:` query thành công.

## 5. Environment Safety (Phase 0.3)
- `.env` (root) & `FE/.env`: Không tồn tại (FE dev dùng Vite proxy `/api` → `:4000`).
- `BE/.env` (chỉ kiểm tra tên/trạng thái, không lộ secret):
  - `GEMINI_API_KEY=<SET:53chars>`, `V28_ENABLE_LIVE_AI=false`
  - `SQLITE_DB_PATH=./data/v28_synced_dev/expo_v27_synced.db`
  - `V28_SQLITE_DB_PATH=./data/v28_synced_dev/expo_v28_synced.db`
  - `V28_AUDIO_DIR=./data/v28_synced_dev/v28_audio`
  - `V28_PRODUCT_IMAGES_DIR=./data/v28_synced_dev/product-images`
  - `TTS_STORAGE_DRIVER=local_fs`, `ADMIN_DEMO_MODE=true`
  - `DATABASE_URL` / `CLOUD_DB_URL` / `AUTO_ASSET_WORKER_ENABLED`: **Không đặt** (an toàn tuyệt đối, không ghi Neon Production, không chạy Worker Local, không gọi Gemini).

## 6. Database Local (Phase 0.4)
- **Pre-startup WAL Backup**: `expo_v28_synced_pre_audit_backup.db` (SHA-256 `4d4ffa4723c67f0c335db4960f09734d6fd02cec8453ca21050e1beea9b03af1`).
- **Integrity**: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, `user_version = 5`, bảng mới `product_asset_jobs` đã tạo tự động khi boot BE.
- **Published Version**: `ver-d21dad3b03` (`exh-8873faa6`, `company-b646a2b5`): **`144`** sản phẩm active, **`48`** gian hàng (`27` có sản phẩm, `21` trống), **`8`** khu triển lãm.
- `ai_usage_logs`: `0` (trước và sau khi boot).

## 7. Audio / Image Integrity (Phase 0.4)
- **Target Audio (`company-b646a2b5`)**: **`294 / 294`** MP3 (`288` product + `6` shared company = `147` cặp Bắc/Nam) tồn tại đầy đủ trên đĩa (`0` thiếu).
- *(Ghi chú: Trong `audio_assets` còn `13` dòng legacy/demo cũ từ `welcome` / `booth-aether-tech` / `prod-aether-hub-x1` không thuộc `company-b646a2b5` chưa có file vật lý trong `v28_synced_dev/v28_audio` — không ảnh hưởng triển lãm hiện tại).*
- **Product Images**: **`96 / 96`** file `.webp` trên đĩa khớp **`144 / 144`** tham chiếu ảnh local (`0` thiếu).

## 8. Local Startup (Phase 0.5)
- `npm run dev` (`BE :4000` + `FE :5173`) đang chạy ổn định:
  - `GET http://localhost:4000/api/health`: `200`
  - `GET http://localhost:4000/api/v28/health`: `200`
  - `GET http://localhost:5173/api/v28/exhibitions/active`: `200`
  - `0` lỗi `ECONNREFUSED`, `0` lỗi CORS, `0` Gemini calls.

## 9. Build & Typecheck (Phase 0.5)
- `npm run typecheck --workspace=BE` & `npm run build --workspace=BE`: **PASS** (0 lỗi).
- `npm run typecheck --workspace=FE` & `npm run build --workspace=FE`: **PASS** (`783` modules, 0 lỗi).

## 10. Visitor Desktop (`1280×800`, Phase 0.6)
- Tải thành công `http://localhost:5173/`, hiển thị đầy đủ 3D scene, avatar, NPC, map `A–H` (`0/48`), nút `Miền Bắc` / `Miền Nam`, chat, WASD/drag/focus gian #1 (`v28-46a2b5-b001`), stream audio `HTTP 200` (`2` streams, `3` `[V28 NPC TTS]` events), **`0` page errors**, **`0` failed API requests**.

## 11. Visitor Mobile (`390×844`, Phase 0.6)
- `scrollWidth = 390`, `innerWidth = 390` (`horizontalOverflow: false`), canvas và `GlobalVoiceSelector` hiển thị tốt, **`0` page errors**.

## 12. Admin UI (`http://localhost:5173/admin`, Phase 0.6)
- Đăng nhập, Dashboard (`27 / 48 ô`, `144` sản phẩm), `Tạo triển lãm`, `Âm thanh & Giọng đọc` (`Audio giọng thật sẵn sàng: 307 (Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)`) hoạt động bình thường, **`0` page errors**.

## 13. Performance Baseline (Phase 0.7)
- **Môi trường đo**: Headless `/usr/bin/google-chrome` (SwiftShader CPU WebGL), `16` vCPU `x86_64`, `14 GiB` RAM, viewport `1280×800`.
- **Loading**: `domLoadedMs = 280ms`, `canvasReadyMs = 2292ms`, `worldReadyMs = 4793ms`.
- **FPS**: Idle `15.22`, Move (`KeyW`) `16.41`, Camera Drag `21.53`, Booth Focus `21.79`.
- **Memory**: `usedJSHeapSize = 63.51 MB` / `totalJSHeapSize = 83.73 MB`.

## 14. Danh sách lỗi phát hiện
- Không phát hiện lỗi blocker nào trên giao diện hay runtime Local.
- Ghi nhận nhẹ (non-blocking): `13` dòng `audio_assets` legacy/demo ngoài `company-b646a2b5` không có file vật lý trong `v28_synced_dev/v28_audio`; external `/logo` URL trả `502` khi origin ngoài không phản hồi (đã có fallback an toàn).

## 15. Quality Gate Matrix
| Gate | Trạng thái | Ghi chú |
|---|---|---|
| G.01 Git source | **PASS** | `be7107d` khớp baseline |
| G.02 Node/npm | **PASS** | `v22.23.2` / `10.9.8` |
| G.03 Dependencies | **PASS** | `npm ci --include=dev` (`538` pkgs) |
| G.04 Native runtime | **PASS** | `sharp`, `ffmpeg-static`, `sqlite`, `pg`, `pglite` |
| G.05 Env safety | **PASS** | `0` Neon Prod, `V28_ENABLE_LIVE_AI=false` |
| G.06 DB integrity | **PASS** | `ok`, `FK=0`, backup SHA-256 `4d4ffa47...` |
| G.07 Assets đủ UI | **PASS** | `294/294` target MP3, `96/96` `.webp` |
| G.08 BE startup | **PASS** | `:4000` `/api/health` & `/api/v28/health` `200` |
| G.09 FE startup | **PASS** | `:5173` + Vite proxy `200` |
| G.10 Build/Typecheck | **PASS** | BE & FE 0 lỗi |
| G.11 Visitor Desktop | **PASS** | `0` errors, `2` audio streams `200` |
| G.12 Visitor Mobile | **PASS** | `390×844` không tràn ngang |
| G.13 Admin UI | **PASS** | `27/48`, `144` SP, `0` errors |
| G.14 Perf baseline | **PASS** | `280ms` / `2292ms` / `4793ms`, heap `63.51 MB` |
| G.15 No critical bugs | **PASS** | `0` blocker |
| G.16 Zero Gemini | **PASS** | `ai_usage_logs = 0` |
| G.17 Prod untouched | **PASS** | Không ghi Neon/Render/Plesk |
| G.18 Clean source | **PASS** | `git status` sạch |

## 16. Các thao tác đã thực hiện
- Kiểm tra `git status`, `git log`, cấu trúc runtime, native modules (`sharp`/`ffmpeg-static`/`sqlite`/`pg`/`pglite`), `BE/.env` (read-only).
- Tạo backup WAL-safe `expo_v28_synced_pre_audit_backup.db`.
- Khởi động `npm run dev` (`:4000` / `:5173`) và chạy kiểm thử Chrome Desktop, Mobile & Admin.

## 17. Đề xuất bước tiếp theo
Môi trường đã sẵn sàng (**`UBUNTU_UI_BASELINE_READY`**). Bạn có thể tiến hành chỉnh sửa giao diện trực tiếp trên `http://localhost:5173` (`npm run dev` đang chạy sẵn) và đối chiếu với các chỉ số Phase 0.7 sau khi hoàn tất.
