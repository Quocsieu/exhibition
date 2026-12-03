# GRAND EXPO V28 — PHASE K1: FINAL WINDOWS TRANSFER REPORT

- **Timestamp (UTC)**: `2026-12-03T04:14:43Z`
- **Gate Result**: **PASS**
- **Next Gate**: **HANDOFF_REQUIRED** (Transfer ZIP to Windows for Phases **K2 → K3 → L → 8B**; never simulated on Ubuntu)

## Package Baseline

- **Archive Path**: `/home/binhphan/Downloads/GRAND_EXPO_V28_FINAL_WINDOWS_SYNC.zip`
- **Archive Size**: `23M` (`unzip -tq` PASS, 0 errors)
- **Archive SHA-256**: `68b1a9ebe518f3022acf9e0130ef68c22d6fd1843c8accbe74f6b89ca562c783`
- **Total Files in `SHA256SUMS.txt`**: `394` (includes `local_published_metadata.json` from Phase S5)

## Package Contents

1. `final_source.patch` (`51,442` bytes, verified via `git apply --check` against `37e417f95274f413a0c08088513dcc11898be5b2`)
2. `audio_migration_package/` (`manifest.json` + `294` Gemini Dual-Voice MP3s: `288` product + `6` shared company `welcome`/`company_intro`/`closing` × `vi-north`/`vi-south`)
3. `expo_v28_final_snapshot.db` (WAL-checkpointed SQLite snapshot of `expo_v28_isolated.db`, `PRAGMA integrity_check = ok`, `FK = 0`)
4. `product_images/` (`96` local `.webp` product images)
5. `SHA256SUMS.txt` (`393` checksum entries)
