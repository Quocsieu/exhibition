# GRAND EXPO V28 — DEV0–DEV6 LOCAL SYNC, PORTABILITY & DURABLE STORAGE AUDIT

- **Timestamp (UTC)**: `2026-12-03T04:12:30Z`
- **Gate Result**: **PASS** (with live test-PostgreSQL server note below)
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Local Development Synchronization (`localhost:5173` / `localhost:4000`)

- **Safe Synced Dev Profile**: `BE/data/v28_synced_dev/` (excluded from git via `.gitignore`)
  - `expo_v28_synced.db` (`PRAGMA wal_checkpoint(TRUNCATE)` from isolated DB)
  - `expo_v27_synced.db`
  - `v28_audio/` (`294` MP3 files: `288` target product MP3s + `6` shared company MP3s + legacy assets)
  - `product-images/` (`96` local `.webp` images)
- **Rollbackable `BE/.env`**: Backed up original to `BE/.env.pre-v28-sync.bak`; original Ubuntu DB `BE/data/expo_v28_dev.db` (`90` MP3, `599` WAV) untouched.
- **Chrome Verification (`http://localhost:5173`)**:
  - `/admin` Audio Management: `Audio giọng thật sẵn sàng: 307 (Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)`
  - Draft Preview (`?world=dynamic&previewVersionId=ver-d21dad3b03`): Booth 1 playback `HTTP 200`, live `vi-north ↔ vi-south` switch (`3` `[V28 NPC TTS]` events), `0` page errors, `0` unexpected API errors.

## 2. Production Portability Audit

- `BE/src`: **0** hardcoded `localhost:4000/4100/5173/4175`, **0** absolute `/home/binhphan` or `C:\` paths.
- `FE/src/services/api.ts` (`L293`, `L390`): `http://localhost:4000` fallback strictly gated behind `Boolean(import.meta.env.DEV)`.
- `BE/src/middleware/adminAuth.ts` (`L72–81`) & `FE/src/pages/AdminV28Page.tsx`: Demo login & `Điền nhanh` disabled by default when `NODE_ENV=production` and `ADMIN_DEMO_MODE=false`.
- Secrets excluded from git via `.gitignore` (`.env`, `.env.*`, `BE/.env`, `FE/.env`, `BE/data/*.db`, `BE/data/v28_synced_dev/`).

## 3. Durable Audio & Production Image Storage Audit

- **Audio (`294` target MP3s = `288` product + `6` shared company)**:
  - `TieredAudioStorageAdapter` (`BE/src/services/v28/audioCacheService.ts` + `BE/src/services/v28/tts/audioStorageAdapters.ts`) persists MP3 binaries into PostgreSQL `BYTEA` (`PostgresAudioStorageAdapter`) whenever `DATABASE_URL` / `CLOUD_DB_URL` is configured, with automatic local-disk self-healing on cache miss.
- **Images (`96` local `.webp` product images)**:
  - `TieredProductImageStore` (`BE/src/services/v28ProductImageStorage.ts` `L403–413`) persists image binaries into PostgreSQL `BYTEA` (`PostgresProductImageStore`) whenever `DATABASE_URL` / `CLOUD_DB_URL` is configured — zero 3rd-party storage cost required.
  - Known external `/logo` URL (`conduongnongsan.vn`) returns `502` when external origin is unreachable; handled gracefully without blocking booth/audio rendering.
- **Test PostgreSQL Note**: No local PostgreSQL daemon (`pg_isready`: not running) on this Ubuntu host; `cloudDbSync.test.ts` (`2/2`) and `v28PhaseI1SharedCompanyAudio.test.ts` (`1/1`) verify adapter/migration contracts, while live PostgreSQL `BYTEA` migration dry-run/readback must be executed against a Neon staging branch (never Neon Production in preflight).
