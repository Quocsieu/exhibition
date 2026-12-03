# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE A5 REPORT — FINAL REGRESSION & RELEASE PREPARATION

- **Trạng thái**: **`A5_PASS`**
- **Pre-release Gate**: **`PASS`** (`P.01–P.07`)
- **Ngày thực hiện**: 2026-12-04

## 1. Pre-Release Asset Reconciliation (`P.01–P.07 PASS`)

### P1. Image Reconciliation (Canary `http://127.0.0.1:4098`, Company `company-c4f62174`)
| Product ID | Tên sản phẩm | Current `images_json` URL | Image Job Status | Storage Key / File | Disk / HTTP | Ghi chú kỹ thuật |
|---|---|---|---|---|---|---|
| `prod-2b61d257-5` | Chà bông tôm | `/api/v28/product-images/76f6d62d9a6e2d4e.jpg` | Không tạo job (đã local khi import A2 trước lúc build bản sửa `{ optimizeToWebp: true }`) | `76f6d62d9a6e2d4e.jpg` | HTTP `200`, `412,606` bytes | Bản sửa `BE/src/routes/v28Routes.ts` (`optimizeToWebp: true` trong `POST /products/batch`) đã được build vào `BE/dist` cho Production. |
| `prod-5a6ed299-e` | Khô Cá Lóc | `/api/v28/product-images/7dc0fcf3ec9c35d2.webp` | `paj-742f3dbc-034` (`ready`) | `7dc0fcf3ec9c35d2.webp` | HTTP `200`, `175,582` bytes | `ImageAssetWorker` tối ưu WebP qua `sharp` khi `PATCH` URL ngoài (A3.3). |
| `prod-b443657b-2` | Khô Tôm Bạc | `/api/v28/product-images/231b783b6738402e.jpg` | Không tạo job (đã local khi import A2) | `231b783b6738402e.jpg` | HTTP `200`, `126,045` bytes | Không có placeholder, hiển thị đầy đủ trên Visitor & Admin. |

- **Giải thích chênh lệch số đếm**: Admin hiển thị `Ảnh WebP: 1 ready` vì `getCompanyAssetProgress` đếm theo `product_asset_jobs` (`asset_type = 'image'`), và chỉ `Khô Cá Lóc` có job `image` trong canary A2–A3. Hai WebP blobs trong `canary_a2_a3.image_blobs` (`04fb2dfdee6aa5dc.webp`, `b9dba53405739bf9.webp`) thuộc dữ liệu nền khởi tạo trong `canary.db`.

### P2. Audio Reconciliation (`14` attempts vs `12` audio blobs vs `4 Bắc / 4 Nam` READY)
- **14 Gemini dispatch attempts**: 6 product audio ban đầu (A2) + 6 shared company audio (`welcome`, `company_intro`, `closing` × `vi-north`/`vi-south`, A2) + 2 product audio khi cập nhật nội dung `Chà bông tôm` (A3.2).
- **12 rows trong `audio_assets` & `canary_a2_a3.audio_blobs`**: 6 current product audio identities + 6 shared company audio identities (2 bản ghi của `Chà bông tôm` cập nhật đè theo identity/storage key).
- **4 Miền Bắc READY / 4 Miền Nam READY trên Admin**: `getCompanyAssetProgress` tổng hợp theo bảng `product_asset_jobs` (`3` sản phẩm × `2` giọng ban đầu + `2` job mới khi cập nhật `Chà bông tôm` = `4 audio_north` + `4 audio_south` + `1 image` = `9` jobs `ready`). Không có thiếu audio, không sai logical voice, không stale content, không orphan reference.

### P3. Canary Isolation
- `canary_dispatch_counter`: `attempts = 14`, `halted = 1`, `halt_reason = "A3_COMPLETED_LOCKED"`.
- `BE/data/expo_v28_dev.db`: `0` bản ghi canary (`canaryInBase.c === 0`).

## 2. Kết quả Full Regression (A5.1)

| Kiểm tra | Kết quả | Chi tiết |
|---|---|---|
| **Full BE Vitest** | `PASS` | **63/63 test files**, **179/179 tests PASS** (`0` failed, `0` skipped, `88.66s`, `--poolOptions.threads.maxThreads=2`). |
| **Full FE Vitest** | `PASS` | **40/40 test files**, **184/184 tests PASS** (`0` failed, `0` skipped, `17.37s`, `--poolOptions.threads.maxThreads=2`). |
| **BE Typecheck & Build** | `PASS` | `tsc --noEmit -p tsconfig.json` & `tsc -p tsconfig.json` exit `0`. |
| **FE Typecheck & Build** | `PASS` | `tsc --noEmit` & `vite build` exit `0` (`783 modules`, `25.48s`). |
| **Git Diff Check** | `PASS` | `git diff --check` exit `0`. |
| **Baseline Integrity** | `PASS` | `verify_baseline.mjs` `match: true` (`7` companies, `156` products, `319` audioAssets, `ver-d21dad3b03` published). |

## 3. Security Audit & Release Audit (A5.2–A5.4)
- **Security**: SSRF/DNS rebinding, redirect validation, decompression bomb protection, Admin Bearer auth, owner isolation, `MAX_PRODUCTS_PER_COMPANY = 300`, lease recovery, `restoreOutboxFromPostgres` (newer PG wins, terminal/superseded jobs protected), kill switch, published isolation, zero secrets in git tree — tất cả đã được kiểm chứng bằng unit/integration tests.
- **Release Scope**: Chỉ gồm source `BE/src/**`, `FE/src/**`, `BE/package.json`, `BE/package-lock.json`, và báo cáo `GRAND_EXPO_V28_*.md`. Không có `.env`, `*.db`, hay dữ liệu canary.
- **Tương thích ngược**: FE cũ trên Plesk tương thích hoàn toàn với BE mới trên Render trong thời gian triển khai tuần tự (`AUTO_ASSET_WORKER_ENABLED=false` ở A7).
