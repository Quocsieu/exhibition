# GRAND EXPO V28 — PHASE 8A FULL REAL AUDIO MIGRATION REPORT

- **Date:** `2026-12-03 01:32 +07:00`
- **Workspace:** `E:\Lập trình\MatBaoWS\exhibition-github` (`main` @ `2bc78d3` + local fixes)
- **PostgreSQL Instance:** Docker `grand-expo-pg-test` — `PostgreSQL 16.16 on x86_64-pc-linux-musl` (`127.0.0.1:55432/expo_v28_test`)
- **Target Company:** `company-b646a2b5` (`Triển lãm số Con đường nông sản`, `288` real Dual Voice MP3s)

---

## 1. EXPORT, DRY-RUN & REAL POSTGRESQL IMPORT

| Bước kiểm thử | Kết quả thực tế |
|---|---|
| **Export (`exportGeminiDualVoicePackage`)** | `290` items (`288` `company-b646a2b5` + `2` demo), `schemaVersion: v28-audio-migration/v1`, `0` skipped |
| **Dry-run (`dryRunImportAudioPackage`)** | `schemaValid: true`, `IMPORTABLE: 288`, `OWNER_MISMATCH: 2`, `CHECKSUM_FAILED: 0`, `INVALID_AUDIO: 0` |
| **Owner Isolation Check** | Target `company-991e1dbd` → `IMPORTABLE: 0`, `OWNER_MISMATCH: 290` |
| **Confirmed Import (`confirmImport: true`)** | **`288 / 288`** imported |
| **PostgreSQL `expo_v28_audio_blobs`** | **`288` BYTEA rows**, **`288 / 288` valid BYTEA**, **`288 / 288` SHA256 match (100%)** |
| **SQLite Metadata (`audio_assets`)** | **`288 / 288`** `READY` |
| **Idempotency (Re-import)** | `reimportedCount: 0`, `pgCountAfter: 288`, `dbCountAfter: 288` (không trùng blob/metadata) |

---

## 2. PERSISTENCE, RESTART & TIERED STORAGE SELF-HEALING

- **Thao tác kiểm thử cô lập:** Xóa toàn bộ `dstCacheDir` cô lập (`diskCacheClearedBeforeRestart: true`), chạy `docker restart grand-expo-pg-test` (`pgRestarted: true`), khởi động lại Backend `V28CatalogDatabase` + `TieredAudioStorageAdapter` + `V28AudioCacheService` (`backendRestarted: true`).
- **Kết quả HTTP Streaming & Self-Healing (4/4 mẫu North/South):**
  - `aud-88b06728f58d` (`vi-north`): `HTTP 200`, `audio/mpeg`, `61,821 bytes`, `HTTP 304`, `sha256MatchesManifest: true`, `selfHealedToDiskCache: true`
  - `aud-7d042cb7c4f7` (`vi-south`): `HTTP 200`, `audio/mpeg`, `63,405 bytes`, `HTTP 304`, `sha256MatchesManifest: true`, `selfHealedToDiskCache: true`
  - `aud-410a87f380af` (`vi-north`): `HTTP 200`, `audio/mpeg`, `61,533 bytes`, `HTTP 304`, `sha256MatchesManifest: true`, `selfHealedToDiskCache: true`
  - `aud-087b82a5f525` (`vi-south`): `HTTP 200`, `audio/mpeg`, `65,133 bytes`, `HTTP 304`, `sha256MatchesManifest: true`, `selfHealedToDiskCache: true`
- **Gemini Calls:** **`0`** (không phát sinh chi phí hay gọi API ngoài).
- **Neon Production:** Không kết nối, không thay đổi.
