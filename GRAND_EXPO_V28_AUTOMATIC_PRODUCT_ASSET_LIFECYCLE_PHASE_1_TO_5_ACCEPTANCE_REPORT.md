# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 1 TO PHASE 5 ACCEPTANCE REPORT

- **Kết luận nghiệm thu cuối cùng**: `PHASE_1_TO_5_PASS`
- **Ngày nghiệm thu**: 2026-12-03
- **Baseline gốc**: Commit `3f28573` (không chỉnh sửa `BE/data/expo_v28_dev.db`, không gọi Gemini thật, không crawl website thật, không ghi Neon Production, không commit/push/deploy, giữ `AUTO_ASSET_WORKER_ENABLED` mặc định `false`).

## 1. Tổng hợp Quality Gate theo từng Phase

| Phase | Hạng mục chính | Kết quả | Báo cáo |
|---|---|---|---|
| Phase 1 | `MAX_PRODUCTS_PER_COMPANY = 300`, `product_asset_jobs` outbox, `V28ProductAssetLifecycleService`, `PostgresAssetJobOutboxAdapter`, bỏ `autoPrepareAudio`/`audioBudgetConfirmed` | `PASS` (5/5 tests) | [Phase 1 Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_1_REPORT.md) |
| Phase 2 | `sharp` WebP (`quality: 85`, `max 1024x1024`, giữ alpha, `withoutEnlargement`), `limitInputPixels = 50M`, SSRF/redirect/magic-byte, `V28ImageAssetWorker` concurrency `<= 2`, readback verification | `PASS` (2/2 tests) | [Phase 2 Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_2_REPORT.md) |
| Phase 3 | `V28DualVoiceAudioWorker` (`vi-north` + `vi-south`, `concurrency = 1`, `requestPacingMs = 15000`), bảo toàn `RECORDED`, kiểm tra blob tồn tại trước `ready` | `PASS` (2/2 tests) | [Phase 3 Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_3_REPORT.md) |
| Phase 4 | `V28AssetLifecycleCoordinator`, atomic lease claim & expired lease reclamation, crash recovery, `ai_usage_logs` persistent accounting, kill switch, graceful shutdown, no busy-loop | `PASS` (2/2 tests) | [Phase 4 Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_4_REPORT.md) |
| Phase 5 | Stale `contentHash` guard cho ảnh & audio, `cancelJobsForProduct`/`cancelJobsForCompany`, bảo vệ `pruneStaleAudioCache` với job `pending`/`processing`, cô lập Published | `PASS` (2/2 tests) | [Phase 5 Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_5_REPORT.md) |

## 2. Kết quả kiểm thử hồi quy & build toàn hệ thống

- **BE Vitest**:
  - Chạy toàn bộ 55 file: 50/55 PASS ngay lượt đầu; 5 file còn lại bị timeout 5s/45s khi chạy song song với FE Vitest & build do tranh chấp CPU đã được chạy lại riêng (`--poolOptions.threads.maxThreads=1 --testTimeout=60000 --hookTimeout=30000`) và **PASS 5/5 (9/9 tests)** -> **55/55 file test BE PASS**.
- **FE Vitest**: **39/39 file PASS (183/183 tests PASS)**.
- **BE Typecheck & Build**: `npm --prefix BE run typecheck` và `npm --prefix BE run build` **PASS (0 errors)**.
- **FE Typecheck & Build**: `npm --prefix FE run typecheck` và `npm --prefix FE run build` **PASS (0 errors)**.
- **Baseline Integrity (`BE/data/expo_v28_dev.db`)**: Khớp 100% với `baseline_integrity_manifest.json` (`integrity_check: ok`, `fkCheck: []`, `companies: 7`, `products: 156`, `activeProducts: 156`, `audioAssets: 319`, `ver-d21dad3b03` giữ nguyên `published`).
- **`git diff --check`**: **PASS** (0 lỗi whitespace/conflict).

## 3. Sẵn sàng cho bước tiếp theo

Hệ thống đã đạt chuẩn `PHASE_1_TO_5_PASS` trên mã nguồn và sẵn sàng chờ phê duyệt của bạn để triển khai **Phase 6 – Phase 10** (Admin Progress UI, Publish Readiness, bật worker tự động, v.v.).
