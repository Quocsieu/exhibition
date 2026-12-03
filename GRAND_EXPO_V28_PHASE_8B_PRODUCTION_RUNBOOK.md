# GRAND EXPO V28 — PHASE 8B PRODUCTION DEPLOYMENT RUNBOOK

> **WARNING**: Do NOT execute any step below without explicit user approval and passing Windows (K2–K3) + Staging PostgreSQL gates.

## 1. GitHub (Source Repository)
- **Branch**: `release/v28-dual-voice-audio`
- **Verify exclusions**: Ensure `.gitignore` excludes `.env`, `.env.*`, `BE/data/*.db`, `BE/data/v28_audio/`, `BE/data/product-images/`, `BE/data/v28_synced_dev/` (`git status --short` must contain zero secrets or binaries).
- **Commands**:
  ```bash
  npm run typecheck && npx vitest run --maxWorkers=2 && git diff --check
  git add BE/ FE/ .gitignore
  git commit -m "feat(v28): shared company dual-voice audio, draft preview security, and portability"
  git push origin release/v28-dual-voice-audio
  ```

## 2. Neon PostgreSQL (Database & Durable `BYTEA` Storage)
- **Pre-step**: Create a Neon point-in-time branch/backup of Production BEFORE any write.
- **Controlled Migration** (do NOT overwrite Production blindly via raw SQLite snapshot):
  1. Run `dryRunImportAudioPackage` against Neon Staging branch first for `audio_migration_package/` (`294` MP3s: `288` product + `6` shared company).
  2. Run `importAudioPackage(..., { confirmImport: true })` with `DATABASE_URL` set so `TieredAudioStorageAdapter` populates `BYTEA` in PostgreSQL.
  3. Restore `96` `.webp` images via `TieredProductImageStore.restoreAll()` into PostgreSQL `BYTEA`.
  4. Verify `144` products, `48` booths, `8` zones, `294` MP3s, `96` images, and verify existing Published version (`ver-9e7fbcfaca`) remains intact until Draft (`ver-d21dad3b03`) is accepted.
- **Rollback**: Restore Neon branch from pre-migration snapshot/PITR timestamp.

## 3. Render (Backend)
- **Build Command**: `npm install && npm run build -w BE`
- **Start Command**: `node BE/dist/server.js`
- **Required Env Vars**:
  - `NODE_ENV=production`
  - `ADMIN_DEMO_MODE=false` (disables `Điền nhanh` & demo login)
  - `DATABASE_URL=<neon-production-url>`
  - `TTS_STORAGE_DRIVER=local_fs` (with `DATABASE_URL`, auto-upgrades to `TieredAudioStorageAdapter` + `TieredProductImageStore`)
  - `V28_ENABLE_LIVE_AI=false` (Audio-First pre-generated MP3s; zero unexpected Gemini cost)
  - `CORS_ORIGIN=https://3dtrienlamso.mbws.vn`
- **Health Check**: `GET /api/health` + `GET /api/v28/exhibitions/active` (`200 OK`).

## 4. Plesk (Frontend — `https://3dtrienlamso.mbws.vn/`)
- **Backup**: Archive current `httpdocs/` before uploading.
- **Build**:
  ```bash
  VITE_API_URL=https://exhibition-xl20.onrender.com \
  VITE_SOCKET_URL=https://exhibition-xl20.onrender.com \
  npm run build -w FE
  ```
- **Deploy**: Upload `FE/dist/*` to Plesk `httpdocs/`, ensure SPA fallback (`try_files $uri /index.html;`), purge CDN/browser cache for `index.html`.
- **Rollback**: Restore archived `httpdocs/` backup.

## 5. Production Acceptance & Publish
- Log in to `https://3dtrienlamso.mbws.vn/admin` with production admin credentials (confirm `Điền nhanh` is absent).
- Open Draft Preview (`ver-d21dad3b03`), verify `144` products, `48` booths, `294` MP3s (`288` product + `6` shared), `96` local images, live `vi-north ↔ vi-south` switch, NPC session-once `company_intro`, mobile layout, and `0` unexpected API errors.
- **Publish** `ver-d21dad3b03` ONLY after user explicitly approves.
