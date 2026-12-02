# GRAND EXPO V28 — AUDIO MIGRATION GUIDE (GENERATE ONCE, REUSE EVERYWHERE)

Hướng dẫn chuyển toàn bộ audio Gemini Dual Voice MP3 (`vi-north` V2 / `vi-south` V1) đã tạo tại Local sang môi trường đích (Staging / Production Render + Neon PostgreSQL) **không phát sinh thêm chi phí Gemini**.

---

## 1. Export Audio Package từ Local

```bash
npx tsx BE/src/cli/v28AudioMigrationCli.ts export \
  --out /tmp/v28-audio-package \
  --db BE/data/expo_v28_dev.db \
  --audio-dir BE/data/v28_audio
```

- Chỉ export các file MP3 Gemini `READY` (`vi-north` / `vi-south`), tự động bỏ qua `local-fallback` WAV, không export `.env` hay API key.
- Sinh cấu trúc:
  - `/tmp/v28-audio-package/manifest.json` (`schemaVersion: "v28-audio-migration/v1"`, SHA-256 checksum, `contentHash`, `styleHash`, `sourceUrl`, `sku`)
  - `/tmp/v28-audio-package/audio/*.mp3`

> **Lưu ý Git**: Không copy thư mục export vào repo Git.

---

## 2. Kiểm tra Package & Chạy Dry-Run (Bắt buộc trước Import)

### Kiểm tra trên Local (chứng minh idempotent — mong đợi `ALREADY_EXISTS`):
```bash
npx tsx BE/src/cli/v28AudioMigrationCli.ts dry-run \
  --package /tmp/v28-audio-package \
  --db BE/data/expo_v28_dev.db \
  --audio-dir BE/data/v28_audio
```

### Dry-run trên môi trường đích (khi `DATABASE_URL` trỏ vào PostgreSQL đích):
```bash
npx tsx BE/src/cli/v28AudioMigrationCli.ts dry-run \
  --package /tmp/v28-audio-package \
  --db /path/to/target/expo_v28.db \
  --company <targetCompanyId>
```

Các trạng thái phân loại:
- `IMPORTABLE`: Hợp lệ, sẵn sàng ghi vào storage + `audio_assets`.
- `ALREADY_EXISTS`: Môi trường đích đã có audio Gemini `READY` hợp lệ → sẽ bỏ qua.
- `PRODUCT_NOT_FOUND` / `OWNER_MISMATCH` / `CONTENT_MISMATCH` / `STYLE_MISMATCH` / `CHECKSUM_FAILED` / `IDENTITY_CONFLICT` / `INVALID_AUDIO`: Không hợp lệ hoặc xung đột → bị từ chối an toàn, không ghi DB.

---

## 3. Import vào Môi trường Đích (0 Gemini API Calls)

Chỉ chạy sau khi `dry-run` đạt kỳ vọng. Phải truyền `--confirm` (mặc định CLI không ghi nếu thiếu `--confirm`):

```bash
npx tsx BE/src/cli/v28AudioMigrationCli.ts import \
  --package /tmp/v28-audio-package \
  --db /path/to/target/expo_v28.db \
  --company <targetCompanyId> \
  --confirm
```

- Khi `DATABASE_URL` / `CLOUD_DB_URL` được cấu hình (`TTS_STORAGE_DRIVER=auto` hoặc `postgres`), binary MP3 được ghi thẳng vào bảng **`expo_v28_audio_blobs`** trên PostgreSQL (kèm cache đĩa nếu `auto`), bảo đảm không mất khi Render redeploy.

---

## 4. Xác minh READY & Không phát sinh phí Gemini

1. Chạy lại `dry-run` → `IMPORTABLE` phải bằng `0`, toàn bộ chuyển sang `ALREADY_EXISTS`.
2. Gọi `POST /api/v28/imports/website/audio-estimate` hoặc `POST /api/v28/admin/audio/batch/estimate` → `northReady` / `southReady` tăng đúng số lượng đã import, `totalTargets = 0` cho các sản phẩm đã đủ cặp giọng.
3. Nghe thử `GET /api/v28/audio/<audioId>/stream` → `HTTP 200`, `Content-Type: audio/mpeg`, `ETag`, `Cache-Control: immutable`.

---

## 5. Xử lý Conflict & Rollback

- **Conflict (`CONTENT_MISMATCH` / `OWNER_MISMATCH` / `IDENTITY_CONFLICT`)**: Không ép hash giả; kiểm tra lại giá/mô tả sản phẩm hoặc `companyId` trên môi trường đích.
- **Rollback khi lỗi ghi**: `importAudioPackage` tự động xóa blob mới ghi nếu bước ghi metadata SQLite thất bại (`rolledBack: true`). Trước khi chạy import Production, luôn backup SQLite (`VACUUM INTO`) và snapshot PostgreSQL.
