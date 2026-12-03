# GRAND EXPO V28 — AUTOMATIC PRODUCT ASSET LIFECYCLE
# PHASE 8 REPORT — STORAGE, DURABILITY & PORTABILITY

- **Trạng thái Quality Gate 8**: `PASS` (kèm ghi nhận trung thực về môi trường Linux container)
- **Ngày hoàn thành**: 2026-12-04
- **Phạm vi**: Phase 8 (PostgreSQL cô lập bằng `PGlite` 16 lưu đĩa, Audio & Image `BYTEA` checksum, ephemeral filesystem loss simulation, migration trên bản sao baseline + rollback, audit path/secret, feature flags mặc định an toàn).

## 1. Bằng chứng kiểm thử

1. **`BE/src/__tests__/v28Phase8PostgresDurability.test.ts`** (2/2 PASS):
   - `G8.03–G8.14`: Xác minh `sharp` WebP, lưu trữ & đọc lại `BYTEA` cho ảnh WebP và audio với SHA-256 checksum khớp 100%, WAL checkpoint + snapshot SQLite + `PostgresAssetJobOutboxAdapter` phục hồi đầy đủ sau xóa sạch filesystem cục bộ (`expo.db` + thư mục local), giữ nguyên `ai_usage_logs`, và chặn `STORAGE_QUOTA_EXCEEDED` không tạo `READY` giả.
   - `G8.15–G8.16`: Migration additive trên bản sao `expo_v28_dev.db` giữ nguyên 144 sản phẩm baseline (`PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = []`) và rollback sạch khi `DROP TABLE IF EXISTS product_asset_jobs`.
2. **Audit Portability & Security (`G8.17–G8.19`)**:
   - Không có đường dẫn cứng `C:\` hoặc `/var/` và không có secret trong toàn bộ các service mới.
   - `isAutoAssetWorkerEnabled()` mặc định `false` (`AUTO_ASSET_WORKER_ENABLED !== 'true'`).
3. **Lưu ý môi trường Linux (`G8.02`)**:
   - Máy hiện tại chạy Windows 11, dịch vụ `com.docker.service` đang dừng và không có WSL Ubuntu distro nên chưa chạy container Linux trực tiếp trên máy này. Mã nguồn sử dụng `path.join`/`os.tmpdir()`, `sharp` đa nền tảng và build TypeScript sạch (`npm --prefix BE run build` PASS).

## 2. Kết quả kiểm thử

- `npx vitest run BE/src/__tests__/v28Phase8PostgresDurability.test.ts --poolOptions.threads.maxThreads=2 --hookTimeout=30000 --testTimeout=30000`: **2/2 PASS**.
