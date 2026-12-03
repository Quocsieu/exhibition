# V28 PRODUCTION AUDIO MIGRATION RUNBOOK (RENDER + PLESK + NEON POSTGRESQL)

> [!IMPORTANT]
> Runbook này mô tả quy trình chuẩn bị và vận hành migration `288` Dual Voice audio lên môi trường Production (Backend trên Render, Frontend trên Plesk, PostgreSQL trên Neon). **Chưa thực thi lên Production** trong phiên hiện tại.

---

## 1. ENVIRONMENT VARIABLES & STORAGE CONFIGURATION

### Backend (Render)
- `DATABASE_URL` / `AUDIO_POSTGRES_URL`: Connection string Neon PostgreSQL (`sslmode=require`).
- `AUDIO_STORAGE_MODE=tiered` (Local disk cache + `PostgresAudioStorageAdapter` ghi vào bảng `expo_v28_audio_blobs`).
- `AUDIO_DIR`: Đường dẫn local cache trên Render (ví dụ `/var/data/v28_audio` hoặc ephemeral `/tmp/v28_audio` — `TieredAudioStorageAdapter` tự phục hồi từ PostgreSQL khi cache miss).
- `GEMINI_API_KEY`: Chỉ dùng trong Admin batch khi được phép; visitor runtime **không** gọi Gemini.
- `ADMIN_TOKEN_SECRET`: Bí mật ký JWT/HMAC Admin (`>= 32` ký tự), **bắt buộc** khác local dev.
- `ADMIN_DEMO_MODE=false` và `NODE_ENV=production` (tắt demo login công khai).
- `FFMPEG_PATH`: Tùy chọn; mặc định dùng `ffmpeg-static` đóng gói trong `BE/package.json`.

### Frontend (Plesk)
- `VITE_API_BASE_URL`: URL Backend Render (`https://<render-service>.onrender.com`).
- Build static `npm run build -w FE` và deploy thư mục `FE/dist` lên Plesk.

---

## 2. PRE-MIGRATION BACKUP (NEON & SQLITE)

1. **Neon PostgreSQL:** Tạo branch/snapshot trên Neon Console trước khi chạy import.
2. **SQLite (nếu đồng bộ DB nghiệp vụ):** Backup WAL-safe (`VACUUM INTO`) trước mọi thao tác ghi.
3. **Verify Audio Package:** Kiểm tra `manifest.json` (`schemaVersion: v28-audio-migration/v1`, `288` items cho `company-b646a2b5`, không chứa `.env` hay credentials).

---

## 3. AUDIO PACKAGE TRANSFER & MIGRATION EXECUTION

1. **Transfer Package:** Chuyển thư mục `phase6c_audio_migration_package` (không chứa `.env`/secrets) tới môi trường thực thi có quyền truy cập target DB & Neon PostgreSQL.
2. **Dry-Run (Bắt buộc):**
   ```bash
   npx tsx BE/src/cli/v28AudioMigrationCli.ts dry-run \
     --db <target_sqlite_db> \
     --package <packageDir> \
     --company company-b646a2b5
   ```
   Xác minh: `schemaValid: true`, `CHECKSUM_FAILED: 0`, `INVALID_AUDIO: 0`, `OWNER_MISMATCH` chỉ xuất hiện nếu package chứa demo audio của company khác.
3. **Import Confirmation:**
   ```bash
   npx tsx BE/src/cli/v28AudioMigrationCli.ts import \
     --db <target_sqlite_db> \
     --package <packageDir> \
     --company company-b646a2b5 \
     --confirm
   ```
   (Idempotent: chạy lại không tạo trùng blob trong `expo_v28_audio_blobs` hoặc metadata trong `audio_assets`).

---

## 4. POST-MIGRATION VERIFICATION

1. Kiểm tra PostgreSQL: `SELECT COUNT(*), SUM(octet_length(data)) FROM expo_v28_audio_blobs;` → đủ `288` rows.
2. Kiểm tra HTTP serving: `GET /api/v28/audio/<audioId>/stream` → `HTTP 200`, `Content-Type: audio/mpeg`, `ETag`, `Cache-Control: public, max-age=31536000, immutable`, và `If-None-Match` → `HTTP 304`.
3. Kiểm tra visitor runtime không phát sinh request tới `generativelanguage.googleapis.com`.

---

## 5. DEPLOYMENT ORDER, AUTO-DEPLOY RISKS & ROLLBACK

- **Thứ tự deploy an toàn:**
  1. Neon snapshot + Migration audio (`dry-run` → `import --confirm`) → verify `288` blobs.
  2. Deploy Backend lên Render (nếu bật Render auto-deploy trên `main`, chỉ merge/push sau khi migration & env vars đã sẵn sàng).
  3. Deploy Frontend (`FE/dist`) lên Plesk.
  4. Admin kiểm tra Draft preview, nghe kiểm tra chất lượng giọng đọc, sau đó mới quyết định Publish.
- **Rủi ro Auto-Deploy:** Nếu push lên nhánh đang gắn Render auto-deploy trước khi cấu hình `AUDIO_STORAGE_MODE=tiered` và `DATABASE_URL`, service mới có thể khởi động với local ephemeral disk trống. Giải pháp: dùng nhánh `release/v28-dual-voice-audio` để review trước khi merge `main`.
- **Rollback:**
  1. Render: Rollback về deploy commit trước đó trên Render Dashboard.
  2. Neon: Khôi phục snapshot/branch trước migration.
  3. Exhibition: Giữ nguyên Published `ver-9e7fbcfaca` (không publish Draft mới khi chưa nghiệm thu).
