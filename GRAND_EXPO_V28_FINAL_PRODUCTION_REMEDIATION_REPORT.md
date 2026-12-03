# GRAND EXPO V28 — FINAL PRODUCTION REMEDIATION & BASELINE CLOSURE REPORT

**Ngày thực hiện:** 2026-12-03  
**Baseline:** Commit `6f73ea9` (Windows Local + Neon Production)  
**Trạng thái hiện tại:** **`PENDING_RENDER_SECURITY_AND_APPROVAL`**  
*(Production audio đã khôi phục đủ `294/294` & `54/54`; Windows Local giữ nguyên `294/294` & `54/54` & `12/12` PASS. Còn 2 hạng mục cần bạn thực hiện/duyệt trước khi chốt `BASELINE_READY_FOR_AUTOMATION`: (1) tắt `ALLOW_PUBLIC_DEMO_LOGIN` trên Render & xác minh sau restart, (2) duyệt sửa `pruneStaleAudioCache` (Phase 4) và commit/deploy bản sửa logo (Phase 3)).*

---

## 1. PHASE 0 — NGUYÊN NHÂN MẤT 24 MP3 `vi-north` TRÊN NEON PRODUCTION

### Nguyên nhân trực tiếp (đã chứng minh bằng truy vấn đối chiếu 1-1)
1. Trong [audioCacheService.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts#L2260-L2290), hàm `pruneStaleAudioCache(maxAssets = 500)` dùng câu SQL:
   ```sql
   PARTITION BY entity_type, entity_id, slot_key
   ORDER BY updated_at DESC, created_at DESC, rowid DESC
   ```
   **Thiếu `logical_voice_id` trong `PARTITION BY`**. Với sản phẩm song ngữ (`vi-north` + `vi-south`), cả hai đều có `entity_type='product'`, `entity_id`, `slot_key='intro'`. Do đó `rn = 1` chỉ giữ lại bản mới hơn (`vi-south`) và đánh dấu bản `vi-north` là "stale".
2. Snapshot SQLite trên Neon (`expo_sqlite_snapshots` `v28`) có tổng cộng **`534` rows** trong `audio_assets` (vượt ngưỡng cứng `maxAssets = 500` là **`34` rows**).
3. Khi `publish` chạy `syncVersionAudioIncremental(version, 20)` → `pruneStaleAudioCache(500)` → xóa `34` rows đầu tiên qua `deleteAdminAudio()` → gọi `TieredAudioStorageAdapter.delete()` → `PostgresAudioStorageAdapter.delete()` xóa khỏi Neon `expo_v28_audio_blobs`.
4. Mô phỏng đúng câu SQL `pruneStaleAudioCache(500)` trên `neon_snapshot.db` chọn ra **chính xác `34` rows** (`24` `product:vi-north`, `4` `product:`, `6` `booth:`), và **cả `34/34` key đó khớp 100% với `34` key bị thiếu trong `expo_v28_audio_blobs`**!

### Nguyên nhân sâu xa / Rủi ro thiết kế đi kèm
- `pruneStaleAudioCache(500)` chỉ đếm `COUNT(*) > 500` và xóa thẳng cả blob trên Postgres mà **không bảo vệ** audio đang gắn với `published` version hoặc các giọng khác nhau (`logical_voice_id`).
- Ngoài ra, [TieredAudioStorageAdapter.exists()](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/tts/audioStorageAdapters.ts#L97-L100) kiểm tra `local.exists()` trước rồi trả `true` ngay mà không kiểm tra `durable.exists()`, nên nếu đĩa local đã có file từ trước, `importAudioPackage()` có thể bỏ qua bước đẩy lên Postgres.

---

## 2. PHASE 1 — KHÔI PHỤC 24 MP3 `vi-north` LÊN NEON PRODUCTION

- **Preflight**:
  - `expo_v28_audio_blobs` trước khi chèn: `305` rows (`270/294` target MP3).
  - Xác minh `24/24` file `vi-north` trên Windows (`BE/data/v28_audio/`) khớp `company-b646a2b5`, `content_hash`, `style_hash`, MP3 header hợp lệ.
- **Import có kiểm soát**:
  - Thực hiện trong PostgreSQL transaction (`BEGIN` ... `COMMIT`), `INSERT INTO expo_v28_audio_blobs ... ON CONFLICT (storage_key) DO NOTHING` cho **chỉ 24 key thiếu**. Không ghi đè 270 blob hiện có, không sửa snapshot SQLite, không gọi Gemini.
- **Verification & Checksum**:
  - Đọc lại trực tiếp **24/24** BYTEA blob từ Neon: **`24/24` khớp SHA-256 100%** với file gốc trên Windows (`neonPgTotalAfter: 329`, `targetRowsVerifiedInPg: 294/294`, `stillMissingCount: 0`).
  - Mẫu checksum đại diện (đã xác minh đủ 24/24):
    - `product_prod-2bd8218d-4_intro_vi-north_480f38912cc0ea788d57f015088412ea.mp3`: `68,157` bytes, `sha256: a162164c27d5244f8b9cd08f6b44c6cad3a50028a646cab101570bceb742cf0f` (`pgShaMatch: true`)
    - `product_prod-02ea1f76-e_intro_vi-north_9dc631491fb2087bbacadb25923dccc8.mp3`: `61,821` bytes, `sha256: d20cfe10995e51ba49eee020e07b3edd86f6d888bdc76b41376f90151c58e378` (`pgShaMatch: true`)
  - **Kiểm tra trực tiếp Production (`https://exhibition-xl20.onrender.com`) sau khôi phục**:
    - **`54 / 54` booth/voice READY** (`fails: []`), cả 7 gian từng thiếu (`b001`, `b007`, `b013`, `b019`, `b037`, `b043`, `b044`) đều trả `ready: true`, `reason: "consistent_ready"`.
    - **`294 / 294` HTTP audio streams** (`/api/v28/audio/:audioId/stream`) trả `HTTP 200`, `Content-Type: audio/mpeg`, MP3 header hợp lệ (`streamFails: []`).

---

## 3. PHASE 2 — BẢO MẬT ADMIN PRODUCTION

- **Nguyên nhân**: Trong [adminAuth.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/middleware/adminAuth.ts#L76-L83), `isDemoLoginEnabled()` tắt demo khi `NODE_ENV === 'production'`, **trừ khi** biến môi trường `ALLOW_PUBLIC_DEMO_LOGIN=true` được bật trên Render.
- **Trạng thái quyền truy cập**: Máy hiện tại không có `RENDER_API_KEY` hay `render` CLI (`hasRenderApiKey: false`, `hasRenderCli: false`).
- **Thao tác bạn cần thực hiện trên Render Dashboard** (service backend `exhibition-xl20`):
  1. Kiểm tra `NODE_ENV=production`, `ADMIN_USERNAME` và `ADMIN_PASSWORD` thật đã được cấu hình.
  2. Đặt **`ALLOW_PUBLIC_DEMO_LOGIN=false`** (và `ADMIN_DEMO_MODE=false` nếu có).
  3. **Manual Deploy / Restart** service trên Render.
  4. Báo lại để tôi xác minh: `/api/v28/auth/demo-config` trả `{ "demoEnabled": false }`, không đăng nhập được bằng tài khoản demo, Admin thật vẫn đăng nhập bình thường, API quản trị không token trả `401`, và **xác minh lại `294/294` blob + `54/54` booth/voice sau restart Render**.

---

## 4. PHASE 3 — XỬ LÝ LOGO LỖI (ĐÃ SỬA LOCAL, CHỜ DUYỆT COMMIT/DEPLOY)

- **Thay đổi tối thiểu**:
  - [v28Routes.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/routes/v28Routes.ts#L486-L633):
    - Thêm `boothLogoNegativeCache` (TTL **15 phút**, không cache vĩnh viễn) để không retry liên tục URL nguồn lỗi (`404`/`5xx`/timeout/non-image).
    - Khi nguồn lỗi hoặc thiếu file, trả fallback SVG trung tính (`200`, `image/svg+xml`, `X-Logo-Fallback: neutral-svg`) thay vì `502`.
    - Bổ sung kiểm tra `validateExternalUrlSafety(rawLogoUrl)` trước khi `fetch` để giữ nguyên bảo vệ SSRF (`403` cho IP nội bộ/loopback).
  - [AdminV28Page.tsx](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/FE/src/pages/AdminV28Page.tsx#L302-L307):
    - Chuyển hướng logo `http(s)://` của owner company qua `/api/v28/booths/:boothId/logo` để dùng chung cơ chế SSRF + negative cache + SVG fallback, loại bỏ lỗi `ERR_BLOCKED_BY_ORB` trên `/admin`.
- **Kiểm thử targeted**:
  - Test mới [v28BoothLogoFallback.test.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/__tests__/v28BoothLogoFallback.test.ts): **`1/1` PASS** (`765ms`).
  - `BE` & `FE` `npx tsc --noEmit`: **exit code `0`**.
  - Live `GET http://localhost:4000/api/v28/booths/v28-46a2b5-b024/logo`: **`HTTP 200`**, `image/svg+xml`, `X-Logo-Fallback: neutral-svg`.
- **Trạng thái Git**: Chưa commit, push hay deploy theo đúng ràng buộc.

---

## 5. PHASE 4 — ĐỀ XUẤT SỬA SOURCE NGĂN MẤT AUDIO TÁI DIỄN (CHỜ DUYỆT)

Đề xuất 2 điểm sửa tối thiểu (chưa sửa file audio storage, chờ bạn duyệt):
1. Trong `pruneStaleAudioCache` ([audioCacheService.ts](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/BE/src/services/v28/audioCacheService.ts#L2260-L2290)):
   - Thêm `logical_voice_id` vào `PARTITION BY (entity_type, entity_id, slot_key, logical_voice_id)`.
   - Loại trừ hoàn toàn các `audio_id` / `storage_key` đang `is_active = 1 AND status = 'ready'` của sản phẩm/công ty thuộc `published` version.
   - Bổ sung targeted regression test cho `pruneStaleAudioCache` với dual-voice (> 500 rows).
2. Trong `TieredAudioStorageAdapter.exists()` / `importAudioPackage()`:
   - Hỗ trợ kiểm tra đồng bộ `durable.exists()` khi import/sync lên Postgres để không bị local cache che khuất blob thiếu trên Postgres.

---

## 6. CÁC THAO TÁC CÒN CHỜ PHÊ DUYỆT & CHƯA XÁC MINH

- **Chờ bạn thực hiện / phê duyệt**:
  1. Đặt `ALLOW_PUBLIC_DEMO_LOGIN=false` trên Render và restart Render.
  2. Duyệt sửa `pruneStaleAudioCache` + `TieredAudioStorageAdapter` (Phase 4) để ngăn mất blob khi `publish`.
  3. Duyệt commit, push và deploy bản sửa logo (Phase 3) + bản sửa Phase 4 lên Production.
- **Chưa xác minh được trong phiên này**:
  - Trạng thái Production sau khi tắt `ALLOW_PUBLIC_DEMO_LOGIN` và sau restart Render (chờ bạn bật/restart trên Render).
  - Cảm quan chất lượng giọng đọc Bắc/Nam thực tế bằng tai người (chỉ bạn nghe thử trực tiếp).
