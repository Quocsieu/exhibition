# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE A6 REPORT — PRODUCTION BACKUP & MIGRATION

- **Trạng thái**: **`A6_PASS`** (`A6.01–A6.10` đều **PASS**)
- **Ngày thực hiện**: 2026-12-04

## 1. A6.1 — Production Audit

- `https://exhibition-xl20.onrender.com/api/health` -> `HTTP 200`
- `https://exhibition-xl20.onrender.com/api/v28/health` -> `HTTP 200`, `integrityCheckOk: true`, `foreignKeyCheckOk: true`, `counts: { companies: 8, booths: 168, products: 312, boothSlotAssignments: 300, importJobs: 0 }`
- `https://exhibition-xl20.onrender.com/api/v28/auth/demo-config` -> `HTTP 200`, `{"demoEnabled": false}`
- `https://exhibition-xl20.onrender.com/api/v28/products` -> `company-b646a2b5`: **144 active** (dưới ngưỡng `MAX_PRODUCTS_PER_COMPANY = 300`), `company-e963e052`: `144 active + 12 inactive = 156`, `6` demo companies: `12 active`.
- **Targeted Image Pipeline trên `BE/dist`**: `POST /products/batch` -> WebP (`/api/v28/product-images/7dc0fcf3ec9c35d2.webp`, `201`), `V28ImageAssetWorker` -> `{ claimed: 1, succeeded: 1, failed: 0 }`, PostgreSQL `expo_v28_product_images` (`175,582` bytes, `pgShaMatch: true`), HTTP `200`, `progressImage.ready: 1`, **0 Gemini calls**.

## 2. A6.2 — Production Backup & Restore Verification (Read-Only Neon)

- **Thư mục backup**: `C:\Users\QUOC SIEU\grand_expo_v28_backups\a6_prod_2026-12-04` (nằm ngoài Git, **0** credentials trong manifest).
- **Dữ liệu đã backup (Read-Only Transaction)**:
  - `expo_sqlite_snapshots`: **2** bản ghi (`v28.db` + snapshot phụ), `integrity_check = ok`.
  - `expo_v28_audio_blobs`: **329** blobs.
  - `expo_v28_product_images`: **120** blobs.
  - Tổng số file trong `backup_manifest.json`: **456** files.
- **Xác minh danh tính Production trong `v28.db`**:
  - `companies: 8`, `productsTotal: 312`, `productsActiveB646: 144`, `published: ver-d21dad3b03`, `drafts: ver-ccaf32227c`, `audioAssets (is_active=1, status='ready'): 531`.
- **Kiểm tra checksum & Restore cô lập (`grand-expo-pg-test` `127.0.0.1:55432`)**:
  - `manifestFilesChecked`: **456**, `checksumFails`: **0**.
  - `restoredDbShaMatch`: **`true`**.
  - `audioRestored`: **329 / 329** khớp SHA-256 **100%**.
  - `imgRestored`: **120 / 120** khớp SHA-256 **100%**.

## 3. A6.3 — Migration Dry-Run & Idempotency

- Chạy `V28CatalogDatabase` 2 lần liên tiếp và `syncOutboxToPostgres` 2 lần liên tiếp trên bản sao phục hồi của `v28.db` + schema PostgreSQL cô lập:
  - Tạo bảng cộng thêm `product_asset_jobs` (SQLite) và `expo_v28_product_asset_jobs` (PostgreSQL) với `0` rows (không tự động backfill).
  - Bảo toàn nguyên vẹn `8` companies, `312` products, `144` active `company-b646a2b5`, `ver-d21dad3b03` published, `531` ready audio assets.
  - `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = []`.
- **Trình tự thực thi A7**: `V28CatalogDatabase` và `PostgresAssetJobOutboxAdapter` sẽ thực thi migration cộng thêm tự động và idempotent khi Render backend khởi động ở **A7** với **`AUTO_ASSET_WORKER_ENABLED=false`**.
