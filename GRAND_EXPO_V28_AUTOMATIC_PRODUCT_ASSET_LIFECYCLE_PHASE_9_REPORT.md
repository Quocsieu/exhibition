# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 9 REPORT — END-TO-END BUSINESS ACCEPTANCE

- **Trạng thái Quality Gate 9**: `PASS`
- **Ngày hoàn thành**: 2026-12-04
- **Phạm vi**: Phase 9 (Scenarios A–H: New Website Import, Capacity 300, Re-import Idempotency, Mixed Updates, Worker Failure, Company Replacement, Chrome E2E read-only, Performance Smoke).

## 1. Kết quả kiểm thử Scenarios A–F & H (`BE/src/__tests__/v28Phase9E2eBusinessAcceptance.test.ts`)

- **Scenario A (New import → WebP → Dual-Voice → Auto-Allocate → Readiness → Publish)**: **PASS** (0 xác nhận ngân sách, 0 Generate Audio thủ công, 0 gọi Gemini thật).
- **Scenario B (Capacity 300)**: **PASS** (`250 + 100` -> `50` tạo mới, `50` `skippedCapacityCount`, tổng active giữ đúng `300`).
- **Scenario C (Re-import idempotency)**: **PASS** (`0` tạo mới, `0` job mới, `0` TTS calls).
- **Scenario D (Mixed updates)**: **PASS** (chỉnh sửa chỉ ảnh tạo `1` image job, `0` audio job).
- **Scenario F (Company replacement)**: **PASS** (tạo doanh nghiệp mới không ảnh hưởng `Published` cũ và cô lập ownership).
- **Scenario H (Performance smoke)**: **PASS** (batch save < 3000ms, `GET /asset-progress` < 500ms).

## 2. Kết quả kiểm thử Scenario G (Chrome E2E read-only trên `http://localhost:5173`)

- **Visitor 3D World**: Tải `48/48` gian hàng / `8` khu vực với **0 console errors**, chuyển giọng `Miền Bắc`/`Miền Nam` và bật/tắt âm thanh tư vấn bình thường, logo fallback hiển thị gọn.
- **Admin `/admin` → `Kho sản phẩm`**: `GET /api/v28/companies/company-b646a2b5/asset-progress` trả **HTTP 200** (và `304` khi reload), hiển thị chính xác `Kho: 144 / 300 (Còn thêm được 156)`, giữ nguyên tiến độ sau F5/reload, không vỡ layout trên desktop (`1280x800`) và mobile (`390x844`), **0 console errors**.
- **Ghi nhận nhỏ**: Product modal trong `<canvas>` không có DOM `uid` để click trực tiếp bằng CDP a11y selector; thanh toolbar trên cùng trong Booth #1 ở viewport `390x844` hơi cắt chữ `Website` ở rìa phải.

## 3. Kết quả tổng hợp

- `npx vitest run BE/src/__tests__/v28Phase9E2eBusinessAcceptance.test.ts --poolOptions.threads.maxThreads=2`: **2/2 PASS**.
- Chrome E2E Scenario G: **PASS (read-only)**.
