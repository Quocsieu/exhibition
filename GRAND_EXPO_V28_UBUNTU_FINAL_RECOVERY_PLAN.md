# GRAND EXPO V28 — UBUNTU FINAL RECOVERY PLAN (PHASE U14–U15)

- **Date**: `2026-12-03`
- **Status**: **`AWAITING_WINDOWS_PACKAGE_AND_IMPORT_APPROVAL`**
- **Additional Gemini Cost for Recovery & Fix**: **`$0.00`**

## 1. Current Summary

- **Fixed on Ubuntu**: Live voice switching (`useNpcConsultationSession.ts`) is **FIXED & VERIFIED** in real Chrome (`82/82` files, `327/327` tests PASS, `typecheck` 0 errors).
- **Remaining Blocker**: Windows `win_expo_v28_snapshot.db` (`ver-d21dad3b03` / `ver-9e7fbcfaca`, `company-b646a2b5`, `144` products) + `phase6c_audio_migration_package` (`288` MP3s, `17.62 MB`) have not yet been transferred from Windows to Ubuntu (`BLOCKED_BY_WINDOWS_PACKAGE`).

## 2. Steps for User on Windows

1. Copy `phase6c_audio_migration_package` (`17.62 MB`, `288` MP3 + `manifest.json`) and a WAL-safe `VACUUM INTO` snapshot of Windows `BE/data/expo_v28_dev.db` to Ubuntu (via LAN/USB, **never** via GitHub).
2. Approve restoring the Windows dataset snapshot (preserving Ubuntu backup `expo_v28_dev_u11_backup_20261203T015015Z.db`) and running `v28AudioMigrationCli.ts dry-run` → `import --confirm`.

## 3. Phase U14 Acceptance Plan (After Sync)

Once synced on Ubuntu:
1. Build production `npm run build -w BE && npm run build -w FE`.
2. Run Chrome Hardware GPU (`Intel UHD 730`) acceptance on `FE/dist` across Visitor, Draft Preview (`ver-d21dad3b03`), Admin, 144 products / 288 MP3s, live voice switching, RAM/IndexedDB cache, mobile responsive, and `0` Gemini calls.
3. Run full regression (`typecheck`, BE/FE build, `327/327` Vitest, `git diff --check`).
- **Estimated Recovery Time after Transfer**: `~15–20 minutes`.
- **Estimated Additional Gemini Cost**: **`$0`** (unless user separately approves `~$0.50–$0.55 USD` for booth `welcome/company_intro/closing` clips).
