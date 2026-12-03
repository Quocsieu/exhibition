# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 6 REPORT — ADMIN PROGRESS TRACKING & UX

- **Trạng thái Quality Gate 6**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 6 (Asset Progress API có auth & owner isolation, Retry failed API tôn trọng kill switch, bỏ xác nhận ngân sách `audioBudgetConfirmed` tại Admin UI, `AssetLifecycleProgressCard` với bounded polling/backoff/unmount cleanup).

## 1. Các thay đổi đã triển khai

1. **`BE/src/services/v28ProductAssetLifecycleService.ts` & `BE/src/routes/v28Routes.ts`**
   - Thêm `GET /api/v28/companies/:companyId/asset-progress` (yêu cầu `requireAdminAuth`, trả 404 nếu không tìm thấy doanh nghiệp): trả `activeProducts / 300`, `remainingQuota`, `unallocatedOverflowCount`, `overall` (`pending`, `processing`, `retryWait`, `ready`, `failed`, `paused`, `cancelled`, `superseded`), `byAssetType` (`image`, `audio_north`, `audio_south`), `productCounts`, và `errors` (không lộ secret/credentials).
   - Thêm `POST /api/v28/companies/:companyId/asset-progress/retry` (`requireAdminAuth`): chỉ thử lại các job `failed` (không đụng `ready`/`paused`), chặn với HTTP 409 khi `AUTO_ASSET_KILL_SWITCH=true`.
2. **`FE/src/services/v28Api.ts`, `WebsiteProductPreviewPanel.tsx`, `ProductCatalog.tsx`, `AssetLifecycleProgressCard.tsx`**
   - Gỡ bỏ checkbox `audioBudgetConfirmed` khỏi `WebsiteProductPreviewPanel.tsx` và `ProductCatalog.tsx`.
   - Tạo `AssetLifecycleProgressCard.tsx` hiển thị `Kho: X / 300`, cảnh báo khi đầy 300/300, tiến độ Ảnh / Bắc / Nam, số SP overflow, danh sách lỗi và nút **Thử lại tài nguyên lỗi**; polling có giới hạn dừng ngay khi không còn job đang chạy hoặc khi unmount, có backoff khi lỗi.

## 2. Kết quả kiểm thử Quality Gate 6

- `BE/src/__tests__/v28Phase6AssetProgressApi.test.ts`: **PASS**.
- `FE/src/__tests__/v28Phase6AdminProgressUi.test.tsx`: **PASS**.
- `BE` & `FE` typecheck: **PASS**.
