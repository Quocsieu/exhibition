# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 2 REPORT — IMAGE DOWNLOAD, SHARP WEBP OPTIMIZATION & IMAGE WORKER

- **Trạng thái Quality Gate 2**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 2 (`sharp` WebP optimization, decompression bomb guard, SSRF/redirect/magic-byte validation, `V28ImageAssetWorker` concurrency `<= 2`, readback verification, SHA-256 deduplication, Published image protection).

## 1. Các thay đổi đã triển khai

1. **`BE/package.json`**: Cài đặt `sharp` (`0.35.6` / `webp 1.6.0`), xác minh chạy ổn định trên Windows + Node 22.
2. **`BE/src/services/v28ProductImageService.ts`**
   - Thêm `optimizeImageBufferToWebP(buf)`:
     - Bảo vệ decompression bomb qua `limitInputPixels = 50_000_000`.
     - Resize `fit: 'inside'`, `width <= 1024`, `height <= 1024`, `withoutEnlargement: true`, giữ nguyên tỷ lệ khung hình, tự động xoay theo EXIF (`.rotate()`), giữ kênh alpha/trong suốt (`alphaQuality: 100`), xuất WebP `quality: 85`.
     - Xác minh metadata WebP đầu ra trước khi trả kết quả.
   - Mở rộng `ingestImageUrl(..., opts?: { optimizeToWebp?: boolean })` với bước đọc lại (`this.store.get(filename)`) để xác minh blob tồn tại trước khi trả thành công.
3. **`BE/src/services/v28ImageAssetWorker.ts`**
   - Triển khai `V28ImageAssetWorker.processPendingBatch(...)` với giới hạn concurrency tối đa `2`, hỗ trợ `images[]` (ảnh chính + ảnh phụ), deduplication qua `<sha256-16>.webp`, retry exponential backoff tối đa `3` lần cho lỗi tạm thời (`TIMEOUT`, `NETWORK_ERROR`, `HTTP 5xx`), không retry cho lỗi vĩnh viễn (`SSRF_BLOCKED`, `UNSUPPORTED_CONTENT`, `HTTP_403`, `SIZE_LIMIT`, `DECOMPRESSION_BOMB`).
   - Thêm `isImageProtectedByPublishedVersion(filename)` để bảo vệ toàn bộ ảnh thuộc phiên bản `published`.
   - Không bulk-reconvert ảnh baseline cũ.

## 2. Kết quả kiểm thử Quality Gate 2

- `npx vitest run BE/src/__tests__/v28Phase2ImagePipeline.test.ts BE/src/__tests__/v28ProductImagesPhase2.test.ts BE/src/__tests__/v28PersistentImagesPhase5.test.ts --poolOptions.threads.maxThreads=2`: **7/7 PASS** (`G2.01–G2.06` + hồi quy ảnh).
- `npm --prefix BE run typecheck`: **PASS** (0 errors).
