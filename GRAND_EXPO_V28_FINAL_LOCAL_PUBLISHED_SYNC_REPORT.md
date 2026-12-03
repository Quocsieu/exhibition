# GRAND EXPO V28 — FINAL LOCAL PUBLISHED SYNCHRONIZATION REPORT (S0–S6)

- **Timestamp (UTC)**: `2026-12-03T04:24:30Z`
- **Gate Result**: **PASS** (Local Development Published Synchronized; Production deploy/Publish still **PENDING** user approval & Windows/Staging gates)
- **Gemini Requests / Cost**: `0` / `$0.00`

## 1. Root Cause (Phase S0)
- `http://localhost:5173` previously rendered the older 20-booth, 2-zone (`A/B`) exhibition because `exh-8873faa6` (`Grand Expo World V28`) still had `active_version_id = 'ver-9e7fbcfaca'` (`status = 'published'`), while the new 48-booth, 8-zone (`A–H`), 144-product `company-b646a2b5` dataset resided in `ver-d21dad3b03` (`status = 'draft'`).
- Admin Audio Management displayed `290` product MP3s because the database contains **288** target `company-b646a2b5` product MP3s (`144 × 2`) plus **2** preserved demo MP3s for `prod-aether-hub-x1` (`company-booth-aether-tech`, `vi-north` + `vi-south`), alongside **6** shared company MP3s (`company-b646a2b5`).

## 2. Published Version Transition (Phase S1)
- **WAL-Safe Pre-Publish Backup**: `expo_v28_synced_pre_s1_publish.db` (SHA-256 `ea82abc786da45e3db3a39c14fb2be04be3e217329df246dc1a7fe14fe4fa29e`)
- **Published Before**: `ver-9e7fbcfaca` (v1, preserved as `archived`)
- **Published After**: `ver-d21dad3b03` (v4, published via official `POST /api/v28/exhibitions/exh-8873faa6/versions/ver-d21dad3b03/publish` → `HTTP 200` at `2026-12-03 04:19:05`)
- **Database Integrity**: `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`; original Ubuntu DB (`BE/data/expo_v28_dev.db`, `90` MP3) untouched.

## 3. Source & Configuration Changes
- Local dev profile `BE/data/v28_synced_dev/` (gitignored) wired via `BE/.env` (rollbackable via `BE/.env.pre-v28-sync.bak`).
- Shared company audio architecture (`entity_type = 'company'`), session-once `company_intro`, Admin `sharedCompanyReadyCount`, and portability guards verified in Phases I1–I3 & DEV0–DEV6.

## 4. Audio & Image Inventory
- **Target Product MP3 (`company-b646a2b5`)**: `288 / 288` (`144` North + `144` South)
- **Preserved Demo Product MP3 (`prod-aether-hub-x1`)**: `2` (`1` North + `1` South, not deleted)
- **Shared Company MP3 (`company-b646a2b5`)**: `6 / 6` (`welcome`, `company_intro`, `closing` × North/South)
- **Total Target MP3**: **`294`** (`147` complete pairs)
- **Local Product Images**: **`96 / 96`** `.webp`

## 5. Browser & Restart Acceptance (Phases S2, S3, S4)
- **Public (`http://localhost:5173`, unauthenticated, NO `previewVersionId`)**:
  - `ver-d21dad3b03` active (`8` zones `A–H`, `48` booths: `27` occupied / `21` empty, `144` products).
  - `294 / 294` public target audio streams `HTTP 200` (`audio/mpeg`), `96 / 96` public product images `HTTP 200`.
  - Unauthenticated Draft (`ver-7222295af9`) blocked (`HTTP 401`).
  - Chrome: live `vi-north ↔ vi-south` voice switch (`3` `[V28 NPC TTS]` events), mobile `390×844` canvas visible, `0` page errors, `0` unexpected API errors.
- **Admin (`http://localhost:5173/admin`)**:
  - Displays `Gian hàng có sản phẩm: 27 / 48 ô`, `Sản phẩm trưng bày: 144`, `Audio giọng thật sẵn sàng: 307 (Nhân viên: 11 · Dùng chung: 6 · Sản phẩm: 290)`, `0` page errors.
- **Restart Persistence (`npm run dev -w BE`)**:
  - After BE restart, `http://localhost:5173` & `http://localhost:5173/admin` immediately serve `ver-d21dad3b03` (`48` booths, `144` products, `294` target MP3s) without manual steps or `:4175`; original Ubuntu DB intact (`ok`, `90` MP3).

## 6. Updated Windows Transfer Package (Phase S5)
- **Path**: `/home/binhphan/Downloads/GRAND_EXPO_V28_FINAL_WINDOWS_SYNC.zip`
- **Size / Files**: `23M` / `394` entries in `SHA256SUMS.txt` (`unzip -tq` PASS)
- **New SHA-256**: `68b1a9ebe518f3022acf9e0130ef68c22d6fd1843c8accbe74f6b89ca562c783`
- Includes `local_published_metadata.json`, updated `expo_v28_final_snapshot.db`, `final_source.patch`, `audio_migration_package/` (`294` MP3s), and `product_images/` (`96` `.webp`s).

## 7. Remaining Production Blockers
1. **Windows Sync & Acceptance (Phases K2–K3)** using the updated `GRAND_EXPO_V28_FINAL_WINDOWS_SYNC.zip`.
2. **Live Staging PostgreSQL `BYTEA` Migration & Readback** (`294` MP3s + `96` images) against a Neon staging branch (no local PG daemon on Ubuntu).
3. **Human Voice Acceptance** on the 54-sample review page.
4. **Explicit User Approval** before GitHub commit/push, Render/Plesk deploy, and Production Publish (Phase 8B).
