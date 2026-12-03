# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# FINAL ACCEPTANCE REPORT (PHASE 1 – PHASE 10)

- **Kết luận cuối cùng**: **`PHASE_1_TO_10_LOCAL_ACCEPTANCE_PASS`**
- **Lưu ý quan trọng**: Không kết luận `PRODUCTION_READY` từ bài test mock provider; chưa bật Gemini thật, chưa deploy Production.

## 1. Phân loại mức độ kiểm chứng thực tế

1. **Đã triển khai đầy đủ trong mã nguồn (Phase 1–10)**:
   - Quota `MAX_PRODUCTS_PER_COMPANY = 300` nguyên tử, `product_asset_jobs` outbox, `V28ProductAssetLifecycleService`, `PostgresAssetJobOutboxAdapter`.
   - `sharp` WebP optimization + decompression bomb guard + `V28ImageAssetWorker` (concurrency `<= 2`).
   - `V28DualVoiceAudioWorker` (`vi-north` + `vi-south`, `concurrency = 1`, `requestPacingMs = 15000`, bảo toàn `RECORDED`).
   - `V28AssetLifecycleCoordinator` (lease reclamation, startup crash recovery, `ai_usage_logs`, kill switch, graceful shutdown).
   - Stale `contentHash` guard, `pruneStaleAudioCache` protection, Published isolation.
   - Admin Progress & Retry API (`/companies/:companyId/asset-progress`, `/retry`), `AssetLifecycleProgressCard`, gỡ bỏ `audioBudgetConfirmed`.
   - `V28PublishReadinessService` (quét toàn bộ Draft không giới hạn 20 gian hàng, kiểm tra blob & contentHash, ảnh lỗi chỉ cảnh báo).
2. **Đã test bằng Mock Provider / Crawler Fixture**:
   - Toàn bộ luồng tổng hợp audio Bắc/Nam, pacing 15s, retry 429/503, quota exhaustion pause, crawl/import/publish end-to-end Scenarios A–F & H (0 cuộc gọi Gemini thật, 0 crawl website thật).
3. **Đã test bằng Runtime thật (Windows 11 + Node 22 + Vite + Chrome DevTools)**:
   - `sharp` 0.35.6 nén WebP thực tế trên Windows.
   - `BE` (60/60 files, 175/175 tests) & `FE` (40/40 files, 184/184 tests) Vitest, `tsc --noEmit`, `vite build`.
   - Chrome E2E read-only trên `http://localhost:5173` & `/admin`: `GET /asset-progress` HTTP 200/304, hiển thị `Kho: 144 / 300 (Còn thêm được 156)`, refresh giữ nguyên tiến độ, 0 console errors.
4. **Đã test bằng PostgreSQL cô lập (`PGlite` 16 WASM lưu đĩa)**:
   - `v28PreGatePostgresDurability.test.ts` & `v28Phase8PostgresDurability.test.ts`: kiểm chứng SQLite commit, `PostgresAssetJobOutboxAdapter`, `BYTEA` audio & image SHA-256 readback, WAL checkpoint + snapshot restore sau mất filesystem cục bộ, 0 mất/orphan/duplicate job.
5. **Chưa test Gemini thật & Chưa deploy Production**:
   - Chưa chạy tổng hợp audio Gemini API thật; chưa deploy Render/Neon/Plesk; `AUTO_ASSET_WORKER_ENABLED` mặc định `false`.

## 2. Remaining Risks & Điều kiện trước khi bật Automatic Worker thật

- **Linux live container**: Chưa chạy kiểm thử trực tiếp trong Linux container trên máy này do dịch vụ `com.docker.service` đang dừng (cần quyền Admin) và không có WSL Ubuntu distro; cần xác minh build/start trên Render staging trước khi bật worker thật.
- **Chrome E2E ghi thật trên staging**: Kiểm thử Chrome đợt này là read-only để bảo vệ `expo_v28_dev.db`; cần chạy canary 2–3 sản phẩm có ghi DB & Gemini thật trên môi trường được phê duyệt.
- **UI minor notes**: Thanh toolbar trong Booth #1 ở `390x844` hơi cắt chữ `Website` ở rìa phải; Product Modal trong `<canvas>` cần click tọa độ 3D thay vì DOM selector.

## 3. Liên kết báo cáo các Phase

- [Master Progress Report](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_MASTER_PROGRESS_REPORT.md)
- [Phase 1](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_1_REPORT.md) · [Phase 2](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_2_REPORT.md) · [Phase 3](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_3_REPORT.md) · [Phase 4](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_4_REPORT.md) · [Phase 5](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_5_REPORT.md)
- [Phase 6](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_6_REPORT.md) · [Phase 7](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_7_REPORT.md) · [Phase 8](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_8_REPORT.md) · [Phase 9](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_9_REPORT.md) · [Phase 10](file:///e:/L%E1%BA%ADp%20tr%C3%ACnh/MatBaoWS/exhibition-github/GRAND_EXPO_V28_AUTOMATIC_PRODUCT_ASSET_LIFECYCLE_PHASE_10_REPORT.md)
