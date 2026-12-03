# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 10 REPORT — FINAL ACCEPTANCE & RELEASE PREPARATION

- **Trạng thái Quality Gate 10**: `PASS`
- **Ngày hoàn thành**: 2026-12-04

## 1. Kết quả kiểm tra cuối cùng (10.1 – 10.3)

- **Full BE Regression (`npx vitest run BE/src/__tests__ --poolOptions.threads.maxThreads=1 --testTimeout=60000 --hookTimeout=30000`)**: **60/60 files PASS, 175/175 tests PASS (0 failed, 0 skipped)**.
- **Full FE Regression (`npx vitest run FE/src/__tests__ --poolOptions.threads.maxThreads=2`)**: **40/40 files PASS, 184/184 tests PASS (0 failed, 0 skipped)**.
- **Typecheck & Build**:
  - `npm --prefix BE run typecheck`: **PASS (0 errors)**
  - `npm --prefix BE run build`: **PASS (0 errors)**
  - `npm --prefix FE run typecheck`: **PASS (0 errors)**
  - `npm --prefix FE run build`: **PASS (0 errors)**
- **Final Baseline Integrity (`BE/data/expo_v28_dev.db`)**:
  - `PRAGMA integrity_check`: `ok`
  - `PRAGMA foreign_key_check`: `[]`
  - Target baseline: `144` products, `294/294` target MP3 (`144` Bắc + `144` Nam + `6` shared company = `147` cặp), `54/54` booth/voice READY, `ver-d21dad3b03` giữ nguyên `published` (trong tổng số `156` products, `319` audioAssets của database).
- **`git diff --check`**: **PASS**.

## 2. Kế hoạch phát hành & Canary (10.4 — Chưa thực thi Production)

1. **Migration & Rollback**: Schema mới chỉ thêm bảng additive `product_asset_jobs` (+ 4 index) và cột tùy chọn trên `ImportJobReport`. Rollback sạch bằng `DROP TABLE IF EXISTS product_asset_jobs;`.
2. **Feature Flags mặc định an toàn**:
   - `AUTO_ASSET_WORKER_ENABLED`: giữ `false` khi deploy ban đầu.
   - `AUTO_ASSET_KILL_SWITCH`: mặc định `false`, bật `true` để khóa retry/dispatch ngay lập tức nếu cần.
3. **Kế hoạch Canary (sau khi bạn phê duyệt)**:
   - Bước 1: Deploy BE lên Render (giữ `AUTO_ASSET_WORKER_ENABLED=false`) + FE lên Plesk.
   - Bước 2: Bật `AUTO_ASSET_WORKER_ENABLED=true` trên môi trường staging/canary với 2–3 sản phẩm thử nghiệm, kiểm tra WebP + audio Bắc/Nam + `ai_usage_logs` + Published isolation trước khi mở rộng.
