# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 5 REPORT — DEDUP, STALE JOB GUARD & PUBLISHED ISOLATION

- **Trạng thái Quality Gate 5**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 5 (Stale `contentHash` guard cho ảnh & audio khi chỉnh sửa đồng thời, `cancelJobsForProduct`/`cancelJobsForCompany`, bảo vệ `pruneStaleAudioCache` cho các job `pending`/`processing`, cô lập phiên bản `published`).

## 1. Các thay đổi đã triển khai

1. **`BE/src/services/v28ImageAssetWorker.ts`**: Kiểm tra `computeProductImageHash(latest.images) !== job.contentHash` trong transaction trước khi ghi đè `product.images`, hủy job cũ với mã `STALE_CONTENT_HASH` nếu Admin đã cập nhật ảnh mới hơn.
2. **`BE/src/services/v28DualVoiceAudioWorker.ts`**: Kiểm tra `computeProductAudioHash(latestProd) !== job.contentHash` trước khi đánh dấu `ready`, hủy job cũ với mã `STALE_CONTENT_HASH` nếu nội dung đọc đã thay đổi trong lúc tổng hợp.
3. **`BE/src/services/v28ProductAssetLifecycleService.ts`**: Thêm `cancelJobsForProduct(productId)` và `cancelJobsForCompany(companyId)`.
4. **`BE/src/services/v28/audioCacheService.ts`**: Bổ sung điều kiện bảo vệ `product_asset_jobs` (`status IN ('pending', 'processing')`) trong `pruneStaleAudioCache` để không bao giờ xóa nhầm audio đang được xử lý.

## 2. Kết quả kiểm thử Quality Gate 5

- `npx vitest run BE/src/__tests__/v28Phase5DedupAndIsolation.test.ts --poolOptions.threads.maxThreads=2`: **2/2 PASS**.
- `npx vitest run BE/src/__tests__/v28Phase4AudioPruneIntegrity.test.ts --poolOptions.threads.maxThreads=2`: **2/2 PASS**.
- `npm --prefix BE run typecheck`: **PASS** (0 errors).
