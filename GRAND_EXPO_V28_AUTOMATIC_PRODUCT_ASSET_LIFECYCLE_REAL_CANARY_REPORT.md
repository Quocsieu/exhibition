# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# REAL CANARY & FINAL GAP CLOSURE REPORT

- **Trạng thái hiện tại**: **`HUMAN_ACCEPTANCE_PENDING`** (A1, Preflight, A2 & A3 đã **PASS**; đã khóa dispatch Gemini mới ở **14/14 attempts**; đang chờ bạn nghiệm thu thủ công bước **A4** tại `http://127.0.0.1:4098/`).
- **Quality Gates đã PASS**: `A1_PASS`, `PREFLIGHT_PASS`, `A2_PASS`, `A3_PASS`.
- **Ngày cập nhật**: 2026-12-04

## 1. Kết quả Quality Gate A1 & Preflight

| Hạng mục | Trạng thái | Bằng chứng thực tế |
|---|---|---|
| **A1.1 — Real PostgreSQL 16 (TCP)** | `PASS` | [v28A1RealPostgresDurability.test.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28A1RealPostgresDurability.test.ts) **1/1 PASS** trên `grand-expo-pg-test` (`postgres:16-alpine`, `127.0.0.1:55432`): SQLite commit, `PostgresAssetJobOutboxAdapter` qua TCP, crash trước snapshot sync, mất local disk + restore, `BYTEA` SHA-256 checksum, lease recovery, `ai_usage_logs` accounting, 0 mất/orphan/duplicate job. |
| **A1.2 — Linux Runtime (`node:22-bookworm-slim`)** | `PASS` | Container Linux x86_64: `npm ci`, `typecheck`, `build`, `LINUX_SHARP_WEBP_OK`, `LINUX_FFMPEG_MP3_OK`, `LINUX_PG_OK PostgreSQL 16.16`, `LINUX_WORKER_SHUTDOWN_OK`. |
| **A1.3 — Chrome E2E Mutation (Isolated `http://127.0.0.1:4099`)** | `PASS` | Admin login, Retry failed, Manual create, F5 reload giữ `Kho: 3/300`, Import Preview (`no audioBudgetConfirmed`), Confirm Import (`201`), Publish Readiness block (`409`) + Published isolation, Save & Publish (`200`), Visitor desktop & mobile (`390x844`). |
| **A1.4 — Full Capacity Fixture** | `PASS` | [v28A1FullCapacityFixture.test.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28A1FullCapacityFixture.test.ts) **2/2 PASS**: `300` products, `600` audio identities, `48×6 = 288` + `12` overflow, `50×6 = 300` assigned. |
| **Preflight Safety** | `PASS` | [v28PreflightOutboxRegression.test.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28PreflightOutboxRegression.test.ts) **1/1 PASS** — bảo vệ `restoreOutboxFromPostgres` không resurrect terminal jobs. |
| **Baseline Integrity** | `PASS` | `BE/data/expo_v28_dev.db`: `integrity_check = ok`, `fkCheck = []`, `7` companies, `156` products (`144` target), `319` audioAssets (`294/294` target MP3), `ver-d21dad3b03` giữ nguyên `published`. |

## 2. Kết quả Quality Gate A2 — Real Automatic Asset Canary (`http://127.0.0.1:4098`)

- **Môi trường cô lập**: `http://127.0.0.1:4098`, SQLite tạm (`canary.db`) + PostgreSQL 16 schema `canary_a2_a3`, `AUTO_ASSET_WORKER_ENABLED=true`, `concurrency=1`, `pacing>=15s`, khóa cứng `maxAttempts=14`.
- **Nguồn cấu hình Gemini**: đọc từ `BE/.env` (không in key, không sửa `BE/.env`).
- **A2.1–A2.3 Admin UI Import (`http://nongsanviet.pro/`)**:
  - Sửa crawler ASP.NET WebForms trong [productAdapter.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/integrations/productAdapter.ts) (fallback `lblTenSanPham`/`lblGia`/`lblnoidung`, sửa regex `NON_PRODUCT_IMG_RE` để không lọc `ContentPlaceHolder1_imgHinhAnh`).
  - Crawl live `http://nongsanviet.pro/`: lấy đủ **3 sản phẩm thật** (`Chà bông tôm` — 120.000₫, `Khô Cá Lóc` — 350.000₫, `Khô Tôm Bạc` — 1.050.000₫).
  - Chrome Admin `/admin`: Import Website (`POST /api/v28/imports/website` -> `200`), **không có** `audioBudgetConfirmed`, chọn 3 sản phẩm -> Confirm (`POST /api/v28/products/batch` -> `201`), **không bấm** Generate Audio thủ công.
- **A2.4 Automatic Asset Generation & Persistence**:
  - Worker tự động sinh **6/6 product MP3** (`gemini-3.8-flash-tts`, voice `Aoede`, `vi-north` + `vi-south`) + **6/6 shared company MP3** (`welcome`, `company_intro`, `closing` × `vi-north`/`vi-south`). Tổng cộng **12/14 attempts** trong A2.
  - Real PostgreSQL 16 (`canary_a2_a3.audio_blobs`): `12/12` bản ghi khớp SHA-256 (`allPgAudioShaMatch: true`), `jobsSyncedToPg: 6`.
  - HTTP audio streaming: `12/12` trả HTTP `200`, `ffmpeg` decode kiểm tra thành công `12/12` (`allAudioDecodedOk: true`).
  - Ảnh sản phẩm: cả 3 ảnh HTTP `200` (`412,606`, `419,163`, `126,045` bytes).

## 3. Kết quả Quality Gate A3 — Real Lifecycle Acceptance (`http://127.0.0.1:4098`)

| Hạng mục | Kết quả | Chi tiết kiểm chứng |
|---|---|---|
| **A3.1 — Duplicate Import** | `PASS` | `POST /products/batch` (`duplicateStrategy: 'skip'`) -> `created: 0, skipped: 3, queued: 0`, **0** Gemini calls (`attempts = 12`). |
| **A3.2 — Content Update** | `PASS` | `PATCH` mô tả `Chà bông tôm` (`prod-2b61d257-5`) -> `queued: 2` (`vi-north` + `vi-south`), hoàn tất tự động -> `attempts = 14/14`, `readyProducts: 3`, `overall: { pending: 0, processing: 0, ready: 9, failed: 0 }`. |
| **A3.3 — Image-Only Update** | `PASS` | `PATCH` ảnh `Khô Cá Lóc` (`prod-5a6ed299-e`) -> `queued: 1`, `ImageAssetWorker` tối ưu sang `/api/v28/product-images/7dc0fcf3ec9c35d2.webp`, **0** Gemini calls (`attempts = 12`). |
| **A3.4 — Reallocation** | `PASS` | Tạo Draft `ver-549dd815b4`, `auto-allocate` -> `assignedSlots: 3`, **0** Gemini calls. |
| **A3.5 — Restart Recovery** | `PASS` | Kill server và khởi động lại `--restart` -> `attempts = 14` bảo toàn, `pg_audio: 12`, `pg_image: 2`, **0** duplicate dispatches. |
| **A3.6 — Publish & Visitor Chrome** | `PASS` | Readiness `ready: true`, Publish `ver-549dd815b4` HTTP `200`. Chrome Desktop (`1280x800`) & Mobile (`390x844`): Booth #1 (`Nông Sản Việt Canary`, Zone A, 3/6 SP), ảnh HTTP `200`, chuyển giọng `Miền Bắc`/`Miền Nam` & audio toggle + Chat modal mượt, **0** live Gemini calls, **0** JS errors. Admin `/admin` hiển thị `Kho: 3 / 300`, `SP READY: 3`, `Ảnh WebP: 1 ready`, `Audio Miền Bắc: 4 ready`, `Audio Miền Nam: 4 ready`. |
| **Regression & Integrity** | `PASS` | `npm --prefix BE run typecheck` & `build` PASS; `v28WebsiteCrawlerPhase1.test.ts` (10/10), `v28PreflightOutboxRegression.test.ts` (1/1), `v28BatchImportPhase3.test.ts` (1/1) -> **12/12 PASS**; `verify_baseline.mjs` `match: true`. |
| **Gemini Dispatch Lock** | `LOCKED` | `canary_dispatch_counter`: `attempts = 14`, `maxAttempts = 14`, `halted = 1`, `halt_reason = "A3_COMPLETED_LOCKED"`. Tổng chi phí TTS thực tế ước tính: **~$0.04312** (`14` attempts). |

## 4. Bước hiện tại: A4 — Human Acceptance (`HUMAN_ACCEPTANCE_PENDING`)

Server canary đang chạy tại **`http://127.0.0.1:4098`** (sẵn sàng để bạn tự kiểm tra thực tế trên trình duyệt, không có cuộc gọi Gemini mới nào được phép chạy thêm).
- **Visitor**: `http://127.0.0.1:4098/` — Booth **#1 (`Nông Sản Việt Canary` — Zone A)** chứa 3 sản phẩm thật từ `http://nongsanviet.pro/`:
  1. `Chà bông tôm` (120.000₫)
  2. `Khô Cá Lóc` (350.000₫ — có ảnh WebP tối ưu từ A3.3)
  3. `Khô Tôm Bạc` (1.050.000₫)
- **Admin**: `http://127.0.0.1:4098/admin` (đăng nhập bằng demo credentials trên form Admin).
