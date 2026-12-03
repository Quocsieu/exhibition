# GRAND EXPO V28 — PHASE 8A REAL POSTGRESQL TECHNICAL ACCEPTANCE REPORT

- **Date:** `2026-12-02 17:16 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + 3 local files modified, chưa commit)
- **Docker / PostgreSQL Instance:** Docker Desktop `4.65.0` (`Engine 29.2.1`, `linux/amd64`), WSL `docker-desktop` (`Running 2`), container cô lập `grand-expo-pg-test` (`postgres:16-alpine`) tại `127.0.0.1:55432` (đã bảo toàn `mysql9.6` và mọi volume hiện có).

---

## 1. ENVIRONMENT AUDIT

- **`docker version` / `docker info`:** Engine `29.2.1`, OS `linux`, context `desktop-linux`.
- **Container cô lập:** `grand-expo-pg-test` (`postgres:16-alpine`), không kết nối Neon Production, không sử dụng `postgres-mock`.

---

## 2. REAL POSTGRESQL ACCEPTANCE (`PostgresAudioStorageAdapter` + `TieredAudioStorageAdapter`)

| Hạng mục kiểm thử trên PostgreSQL 16 thật | Kết quả thực tế | Status |
|---|---|---|
| **1. Schema & Adapter (`expo_v28_audio_blobs`)** | `PostgresAudioStorageAdapter` tự tạo `expo_v28_audio_blobs(storage_key TEXT PRIMARY KEY, bytes INTEGER, data BYTEA, updated_at TIMESTAMPTZ)` | **PASS** |
| **2. Export audio Gemini demo (`expo_v28_dev.db`)** | `exportedCount: 1` (`v28-audio-migration/v1`, khớp content hash hiện hành của `prod-aether-hub-x1`) | **PASS** |
| **3. Dry-run migration** | `dryRunImportable: 1`, `0` ghi DB | **PASS** |
| **4. Import vào PostgreSQL thật** | `importedCount: 1`, `failedDuringWrite: 0`, `pgBlobRows: 1` | **PASS** |
| **5. Binary SHA-256 trong PostgreSQL** | `allSha256MatchInPg: true` (đọc trực tiếp `BYTEA` từ `expo_v28_audio_blobs` khớp SHA-256 file MP3) | **PASS** |
| **6. Metadata & Identity** | `content_hash`, `style_hash`, `logical_voice_id` lưu đúng trong SQLite cô lập | **PASS** |
| **7. Re-import Idempotency** | `reimportImported: 0`, `reimportSkipped: 1` | **PASS** |
| **8–10. Backend + PostgreSQL Restart & Persistence** | `docker restart grand-expo-pg-test` (`postgresRestarted: true`) + mở lại `V28CatalogDatabase` & `PostgresAudioStorageAdapter` | **PASS** |
| **11–12. Disk Cache Miss & PostgreSQL Self-Heal** | Xóa sạch `dst_audio` (`diskFilesAfterWipe: 0`) → `TieredAudioStorageAdapter` tự phục hồi file từ PostgreSQL (`selfHealedToDisk: true`) | **PASS** |
| **13. HTTP 200/304 Streaming** | `HTTP 200` (`audio/mpeg`, `ETag`, `Cache-Control: public, max-age=31536000, immutable`), `HTTP 304` (`If-None-Match`), `streamSha256MatchesPg: true` | **PASS** |
| **14. Transaction / Write Rollback** | Drop bảng `audio_assets` trên `rb.db` cô lập → lỗi bị bắt (`dbFailureCaught: true`), `pgBlobsAfterRollback: 0` | **PASS** |
| **15. Owner Isolation** | Import với `otherComp.id` bị từ chối (`ownerMismatchRejected: 1`) | **PASS** |
| **16. Scale Test 288 Audio Fixtures (Real PostgreSQL 16)** | Export `288/288` → Dry-run `288` → Import **`288/288` (`5,765 ms`)** → Re-import **`288` skipped** → `pgBlobRows288: 288` → Disk wipe self-heal **`true`** + SHA-256 khớp **100%** | **PASS** |
| **17. Gemini Requests** | **`0` requests** | **PASS** |

*(Lưu ý phân biệt rõ: bộ `288` trên là audio fixtures dùng để kiểm thử quy mô trên PostgreSQL 16 thật, tách biệt với `288` Gemini audio thật của `trienlamso.vn` thuộc Phase 6.)*

---

## 3. FINAL REGRESSION & DATA INTEGRITY

- **`npm run typecheck`, `npm run build -w BE`, `npm run build -w FE`:** **PASS** (`0` lỗi).
- **`npx vitest run --maxWorkers=2`:** **`80/80` test files PASS, `321/321` tests PASS** (`0` failed, `0` skipped, `85.35s`).
- **`git diff --check`:** **PASS** (chỉ 3 file sửa đã bảo toàn: `v28Phase4AudioMigration.test.ts`, `productAdapter.ts`, `v28WebsiteImport.test.ts`).
- **SQLite (`BE/data/expo_v28_dev.db`):** `PRAGMA integrity_check: ok`, `PRAGMA foreign_key_check: []` (`12` demo products, `20` booths, `13` Gemini MP3, `12` Legacy WAV nguyên vẹn).

---

## 4. KẾT LUẬN PHASE 8A

- **Phase 8A Real PostgreSQL Technical Acceptance:** **`PASS`** (đã đóng toàn bộ hạng mục kỹ thuật PostgreSQL thật bằng `postgres:16-alpine` cô lập, `0` lỗi implementation).
- **Phase 8A Full Real Audio Migration (288 MP3 thật từ `trienlamso.vn`):** Chờ hoàn tất Phase 6 (do `trienlamso.vn` WAF PoW + ngân sách Windows mới).
