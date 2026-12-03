# GRAND EXPO V28 — UBUNTU DATASET & AUDIO MIGRATION PREFLIGHT REPORT (PHASE U11)

- **Date**: `2026-12-03`
- **Status**: **`BLOCKED_BY_WINDOWS_PACKAGE`** (Ubuntu backup complete; Windows `phase6c_audio_migration_package` & Windows SQLite snapshot not yet transferred to Ubuntu)

## 1. Ubuntu WAL-Safe Backup Completed (U11.1)

- **SQLite Backup**: `scratch/ubuntu_cross_platform_acceptance/expo_v28_dev_u11_backup_20261203T015015Z.db` (`2,150,400 bytes`, `PRAGMA integrity_check = ok`).
- **Preserved**: `90` Ubuntu MP3s, `599` legacy WAV DB rows, `1,571` disk WAVs, `batch-8c3a49aaf14b` (`paused` at `83/280`, **not resumed**).

## 2. Migration Scope Distinction (U11.2)

- **Audio Migration Package (`v28AudioMigrationCli.ts`)**: Migrates ONLY `audio_assets` + `.mp3` blobs (`288` product MP3s, `17.62 MB`, `schemaVersion: v28-audio-migration/v1`) where `company_id` and `product_id` already exist in target DB.
- **Business Dataset (`company-b646a2b5`, Draft `ver-d21dad3b03`, 48 booths, 144 products)**: `v28AudioMigrationCli` does **not** migrate `companies`, `booths`, `products`, or `exhibition_versions`. Those require exporting/transferring the Windows SQLite snapshot (`expo_v28_dev.db`) or a dedicated JSON/SQL dataset export.

## 3. Windows Export & Transfer Instructions (U11.3 — `BLOCKED_BY_WINDOWS_PACKAGE`)

Run on **Windows** (`E:\Lập trình\MatBaoWS\exhibition-github`):
1. Create WAL-safe SQLite snapshot:
   `node -e "const {DatabaseSync}=require('node:sqlite'); new DatabaseSync('BE/data/expo_v28_dev.db').exec(\"VACUUM INTO 'win_expo_v28_snapshot.db'\")"`
2. Verify existing `phase6c_audio_migration_package` (`~17.62 MB`, `288` MP3 + `manifest.json`) & `sha256sum`:
   `Get-FileHash win_expo_v28_snapshot.db, phase6c_audio_migration_package\manifest.json -Algorithm SHA256`
3. Transfer securely via LAN (`scp` / SFTP / USB — **never** commit `.db` or `.mp3` to GitHub).
4. On **Ubuntu** (after transfer & approval): run `v28AudioMigrationCli.ts dry-run` then `import --confirm` (`$0` Gemini cost).
