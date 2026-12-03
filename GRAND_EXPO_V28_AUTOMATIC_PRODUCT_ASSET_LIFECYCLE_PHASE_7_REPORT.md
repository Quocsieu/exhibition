# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 7 REPORT — PUBLISH READINESS & VISITOR SAFETY

- **Trạng thái Quality Gate 7**: `PASS`
- **Ngày hoàn thành**: 2026-12-03
- **Phạm vi**: Phase 7 (`V28PublishReadinessService`, loại bỏ giới hạn cứng 20 gian hàng, kiểm tra toàn bộ Draft/blob/owner/contentHash, ảnh FAILED cảnh báo không chặn Publish, cô lập Published, Visitor an toàn 0 live Gemini).

## 1. Các thay đổi đã triển khai

1. **`BE/src/services/v28PublishReadinessService.ts`**:
   - Triển khai `evaluateDraftReadiness(exhibitionId, versionId)` quét toàn bộ gian hàng & slot được gán trong Draft (không giới hạn 20 gian).
   - Kiểm tra: `ownerCompanyId` hợp lệ, shared company audio (`welcome`, `company_intro`, `closing` × `vi-north`/`vi-south`), product audio (`vi-north` + `vi-south`), `needs_update = 0`, `content_hash` khớp, blob tồn tại (`verifyAssetBlobExists`), và không có job audio `pending`/`processing`.
   - Slot trống không yêu cầu audio; sản phẩm overflow ngoài Draft không chặn Publish; ảnh `failed` phát cảnh báo `IMAGE_FAILED_PLACEHOLDER` nhưng vẫn cho phép Publish.
2. **`BE/src/services/v28/audioCacheService.ts` & `BE/src/routes/v28Routes.ts`**:
   - Bỏ giới hạn cứng `20` ở `syncVersionAudioIncremental(version, limitBooths = 10_000)`.
   - Thêm `GET /exhibitions/:id/versions/:versionId/readiness` (`requireAdminAuth`) và tích hợp kiểm tra readiness lại ngay khi `POST .../publish` và `POST .../save-and-publish` (chặn HTTP 409 `PUBLISH_NOT_READY` và giữ nguyên Published cũ nếu chưa đạt).

## 2. Kết quả kiểm thử Quality Gate 7

- `BE/src/__tests__/v28Phase7PublishReadiness.test.ts`: **2/2 PASS** (`G7.01–G7.16`, bao gồm fixture 50 gian hàng / 250 slot được gán + overflow, 0 cuộc gọi Gemini).
- `BE` & `FE` typecheck: **PASS** (0 errors).
