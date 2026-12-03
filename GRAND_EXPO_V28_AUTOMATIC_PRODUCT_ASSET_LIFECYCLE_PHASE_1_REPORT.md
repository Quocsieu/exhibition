# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 1 REPORT — QUOTA 300, OUTBOX FOUNDATION & DURABILITY

- **Trạng thái Quality Gate 1**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 1 (Giới hạn `MAX_PRODUCTS_PER_COMPANY = 300`, Outbox bền vững `product_asset_jobs`, `V28ProductAssetLifecycleService`, `PostgresAssetJobOutboxAdapter`, bỏ phụ thuộc `autoPrepareAudio`/`audioBudgetConfirmed`).

## 1. Các thay đổi đã triển khai

1. **`BE/src/database/v28Database.ts`**
   - Export hằng số `MAX_PRODUCTS_PER_COMPANY = 300`.
   - Thêm bảng outbox `product_asset_jobs` cùng 4 index (`idx_product_asset_jobs_claim`, `idx_product_asset_jobs_product`, `idx_product_asset_jobs_company`, `idx_product_asset_jobs_lease`).
   - Thêm `countActiveProductsByCompany`, `getRemainingProductQuota`, `assertProductQuotaAvailable` và thực thi nguyên tử trong `createProduct` và `updateProduct` (khi kích hoạt lại từ `inactive` sang `active`).
2. **`BE/src/services/v28ProductAssetLifecycleService.ts`**
   - Triển khai `V28ProductAssetLifecycleService.enqueueIntentsForProductChange(...)` chạy đồng bộ bên trong transaction SQLite cùng mutation sản phẩm.
   - Tự động sinh intent `image`, `audio_north`, `audio_south` không cần `audioBudgetConfirmed`.
   - Chỉnh sửa chỉ ảnh (`images`) chỉ sinh intent `image`; chỉnh sửa chỉ slot (`boothId`) sinh `0` intent.
   - Triển khai `PostgresAssetJobOutboxAdapter`, `syncOutboxToPostgres`, `restoreOutboxFromPostgres` để đảm bảo khả năng khôi phục khi ephemeral disk khởi động lại.
   - Giữ `isAutoAssetWorkerEnabled()` mặc định `false` (`AUTO_ASSET_WORKER_ENABLED === 'true'`) trên Production cho đến khi hoàn tất Phase 6–10.
3. **`BE/src/services/v28ExcelImportService.ts` & `BE/src/routes/v28Routes.ts`**
   - Áp dụng giới hạn 300 sản phẩm đang hoạt động trên toàn bộ điểm ghi (`POST /products`, `PATCH /products/:id`, `POST /products/batch`, `POST /imports/excel/commit`, `POST /imports/url`, `POST /imports/website` quota cap).
   - Xử lý `replaceCompanyCatalog: true` bằng cách vô hiệu hóa các sản phẩm cũ không nằm trong batch mới trước khi tạo mới trong cùng transaction.
   - Preview (`POST /imports/excel/preview`) tạo `0` sản phẩm và `0` intent.
   - Cập nhật `BE/src/schemas/v28Schemas.ts` bổ sung `skippedCapacityCount?: number` trong `ImportJobReport`.

## 2. Kết quả kiểm thử Quality Gate 1

- `npx vitest run BE/src/__tests__/v28Phase1LifecycleFoundation.test.ts --poolOptions.threads.maxThreads=2`: **5/5 PASS** (G1.01–G1.15).
- `npx vitest run BE/src/__tests__/v28BatchImportPhase3.test.ts BE/src/__tests__/v28Phase1CatalogAndExcel.test.ts BE/src/__tests__/v28WebsiteImport.test.ts BE/src/__tests__/v28ScalePaginationAndInventory.test.ts --poolOptions.threads.maxThreads=2`: **PASS** (18/18 tests).
- `npm --prefix BE run typecheck`: **PASS** (0 errors).
